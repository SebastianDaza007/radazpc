# Datos y administración de Radaz PC

## Dos fuentes independientes

- Precios públicos: `PRICES_SHEET_ID` y `PRICES_SHEET_GID` identifican la pestaña `PRECIOS_RADAZPC`. Se lee directamente su CSV exportado, sin crear una pestaña WEB ni editar precios en el código.
- Indicadores privados: `INDICATORS_SHEET_ID` identifica el registro de pagos. El servidor descubre las pestañas existentes `RP-MM-AA` o `RP-M-AA`, desde agosto de 2024 hasta el mes actual. `Trabajos` queda excluida.

La configuración real está en `.env.local`, excluida de Git. `.env.example` lista las variables de referencia para desarrollo local (13 obligatorias + 2 opcionales recomendadas de Service Account para cerrar la planilla de indicadores). En el hosting se cargan solo las variables de runtime (`PRICES_*`, `INDICATORS_*`, `ADMIN_*` y, si están configuradas, `GOOGLE_SERVICE_ACCOUNT_*`). Nunca usar prefijos `NEXT_PUBLIC_` para estos valores.

## Actualización de precios

Editar la descripción en A o el precio en B de la planilla habitual. Se admiten importes, rangos, `Desde`, USD y filas para consultar. Un precio vacío se muestra como consulta; no se reemplaza con el valor antiguo. Windows 7 y Windows 8 permanecen separados.

Google `gviz` descarta algunos valores de las columnas con tipos mezclados. Por eso se usa `export?format=csv&gid=...`, que preserva rangos y USD. No sustituir esa exportación por gviz.

Next renueva los precios en segundo plano con las visitas después de 10 minutos; puede servirse la versión anterior mientras termina la renovación. Una página ya abierta debe recargarse para ver los datos nuevos. No hay un evento en tiempo real enviado por Google.

Si Google falla o el formato no es válido, el sitio usa `src/lib/services.fallback.ts`. Ese catálogo de contingencia es estático y puede estar desactualizado; la actualización automática depende de poder leer la planilla.

## Indicadores mensuales

Entrar por `/acceso/<ADMIN_PATH>` (la ruta `/admin` no existe y devuelve 404; `/indicadores` sin sesión también devuelve 404 sin delatar el acceso, y `robots.txt` no lista rutas privadas). Tras autenticarse se abre `/indicadores` con el último mes registrado seleccionado. Se pueden cambiar el mes y la sucursal, consultar ingresos de trabajos completados, cantidad de trabajos, ticket promedio y distribución por servicio, dispositivo, pago y persona que atendió.

Los períodos se asignan por **fecha de inicio**, no por fecha de cobro. Los importes incluyen solo estado `Completada`. No se calculan gastos ni ganancia neta porque la fuente actual registra trabajos/pagos. Los meses sin filas aparecen como `Sin registros`. También se calculan monto en curso/pendiente, tiempo promedio de entrega (`Fecha de inicio` → `Fecha de entrega` entre 0 y 90 días), medio de pago `Mixto` (`Transferencia/Efectivo`), variación porcentual vs. mes anterior y tasa anónima de clientes recurrentes.

La lectura se renueva en segundo plano con las visitas después de 15 minutos. Si alguna pestaña existente no puede descargarse, no se presenta una suma parcial como completa. Los datos brutos se procesan en el servidor; el navegador recibe solo agregados. La identidad del cliente se utiliza únicamente como huella anónima en el servidor (para evitar duplicados entre pestañas y calcular recurrencia); ni nombres, ni teléfonos, ni huellas llegan al navegador.

Los nombres de `Atendido Por` se normalizan (`Tomy`, `Seba`). Si una fila tiene columna `Sucursal` o `Zona` se respeta ese valor; si no está cargada, se deriva automáticamente desde `Atendido Por` (`Tomy` → Zona Norte, `Seba` → Zona Sur). Las filas históricas sin sucursal ni técnico quedan en `Sin asignar`.

La protección del panel no cambia por sí sola los permisos de Google. Para pasar la planilla del registro de clientes a **Restringido** en Google Drive, cargar `GOOGLE_SERVICE_ACCOUNT_EMAIL` y `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (con saltos `\n` escapados en una línea): el servidor firma un JWT RS256 con WebCrypto (`src/lib/google-auth.ts`) y lee las pestañas directamente por **Google Sheets API v4** (`batchGet`, solo lectura), sin depender del enlace público ni del HTML de `/edit`. Mientras esas dos variables no estén definidas, mantiene el respaldo por enlace compartido.

## Administrador sin base de datos

La versión actual tiene una cuenta administradora compartida, configurada por servidor:

- `ADMIN_USERNAME`: usuario.
- `ADMIN_PASSWORD_HASH`: huella `PBKDF2-SHA256` (`WebCrypto`, compatible con el límite de CPU de Cloudflare Workers Free) con sal aleatoria, sin contraseña en texto plano.
- `ADMIN_SESSION_SECRET`: secreto aleatorio para firmar sesiones.
- `ADMIN_PATH`: segmento secreto de la URL de acceso (`/acceso/<ADMIN_PATH>`, entre 8 y 64 caracteres `[A-Za-z0-9_-]`).

`npm run admin:setup` crea la cuenta local con una contraseña aleatoria y un `ADMIN_PATH` (o conserva el `ADMIN_PATH` existente), muestra los datos una sola vez y guarda únicamente la huella, el secreto y el `ADMIN_PATH` en `.env.local`. Se niega a sobrescribir una cuenta existente. Para cambiarla, usar `npm run admin:setup -- --reset`, guardar la nueva contraseña y reiniciar el servidor. Cambiar usuario, huella o secreto invalida las sesiones anteriores.

Las sesiones vencen a las 8 horas y usan cookies `HttpOnly`, `SameSite=Strict` y `Secure` en producción. Las acciones de login se ejecutan en el servidor y conservan la protección de origen de Next. Hay demoras crecientes tras intentos fallidos usando `CF-Connecting-IP` (y una cookie por navegador). Este límite vive en memoria acotada por instancia del Worker (se reinicia en cold start): para una protección más estricta, sumar una regla de rate limiting de Cloudflare WAF sobre `/acceso/*`.

## Publicaciones de Instagram

El sitio copia las últimas 3 publicaciones públicas de `@radazpc` en Instagram para mostrarlas sin cuenta desde la portada, `/publicaciones` y `/publicaciones/[slug]`.

- **API**: Instagram API with Unified Login (`https://graph.facebook.com/v27.0`, permiso `instagram_basic`, token SUAT en `IG_ACCESS_TOKEN` que no caduca).
- **Script**: `scripts/sync-instagram.mts` resuelve el ID de la cuenta con `GET /me/assigned_instagram_accounts` y lee `GET /<IG_ID>/media` con los hijos de cada carrusel; descarga imágenes y guarda los videos con su póster (`thumbnail_url`) convertidos a WebP pre-redimensionado con `sharp`.
- **Feed versionado**: `data/instagram/posts.json` y `data/instagram/state.json`. `src/lib/social-feed.ts` importa el JSON en el build: el navegador nunca consulta el CDN de Instagram y el token no se expone. Las copias WebP propias se sirven desde Cloudflare R2 (`media.radazpc.com`); no se versionan en Git.
- **Deduplicación y tope**: por ID de media, con máximo de 3 publicaciones (`FEED_MAX_POSTS` en `src/lib/social.ts`). `state.json` recuerda también los IDs que salieron del tope para no reprocesarlos.
- **Errores**: si un ítem de carrusel no tiene URL copiable (por ejemplo audio licenciado) se omite ese ítem conservando `totalItems`; si una publicación no tiene portada copiable se omite sin frenar a las demás.
- **Imágenes**: `images.unoptimized: true` en `next.config.ts` para evitar el binding facturable de Cloudflare Images.

### Configurar token y sincronizar

Las credenciales van solo en `.env.local` (ignorado por Git). Nunca pegarlas en chats, issues ni commits.

1. En <https://developers.facebook.com/apps>, crear o usar una app tipo **Negocios** con el producto **Instagram** (**API setup with Unified login**).
2. En **Roles de la app > Roles**, agregar `@radazpc` como **Evaluador de Instagram** y aceptar la invitación. La cuenta debe ser pública.
3. En **Generar tokens de acceso**, generar el token SUAT y pegarlo en `.env.local` como `IG_ACCESS_TOKEN=...`.
4. Sincronizar:

```sh
# Prueba sin descargar ni escribir:
DRY_RUN=1 node --env-file=.env.local scripts/sync-instagram.mts

# Sincronización real:
npm run sync:instagram
```

5. **Cloudflare R2** (copias WebP):
   - Bucket privado de caché de OpenNext: `npx wrangler r2 bucket create radazpc-cache`.
   - Bucket público de medios: `npx wrangler r2 bucket create radazpc-media` con dominio propio `media.radazpc.com`.
   - Token de API de R2 con permiso Object Read & Write sobre `radazpc-media`. Cargar `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` y `R2_PUBLIC_BASE_URL` (sin barra final) en `.env.local`.
   - Sin R2 en local, las copias van a `public/instagram/` (ignorado por Git). En CI la falta de R2 es un error.
6. **Publicar cambios**: como el feed se importa en el build, después de sincronizar hay que commitear `data/instagram/posts.json` y `data/instagram/state.json` y volver a desplegar con `npm run cf:deploy`.

La automatización programada se quitó en el commit `b2e39e4`; por ahora la sincronización se corre a mano con `npm run sync:instagram`.

## Despliegue en Cloudflare Workers

El sitio corre en un Worker de Cloudflare con el adaptador OpenNext (`@opennextjs/cloudflare`, fijado en `1.20.20` porque las versiones más nuevas exigen Next `>=16.5.2` y el proyecto usa `16.4.6`; actualizar ambos juntos).

- `open-next.config.ts`: caché incremental en R2 (`radazpc-cache`, binding `NEXT_INC_CACHE_R2_BUCKET`) y cola en Durable Objects (`DOQueueHandler`) para revalidar `"use cache"`/`cacheLife`.
- `wrangler.jsonc`: Worker `radazpc`, binding de assets, bucket de caché, `workers_dev: false`, `preview_urls: false` y Custom Domains `radazpc.com` y `www.radazpc.com`.
- `public/_headers`: `/_next/static/*` con caché inmutable de un año.
- `next.config.ts`: `images.unoptimized: true`, `poweredByHeader: false` y cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS y CSP acotada: `default-src 'self'`, `script-src 'self' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' https://media.radazpc.com data:`, `font-src 'self'`, `connect-src 'self'` en producción, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'` y `upgrade-insecure-requests` en producción).

Comandos:

```sh
npx wrangler login                 # una vez por máquina (o CLOUDFLARE_API_TOKEN)
npx wrangler r2 bucket create radazpc-cache
npx wrangler r2 bucket create radazpc-media
npm run cf:preview                 # build + preview local en workerd
npm run cf:deploy                  # build + caché R2 + deploy al Worker
```

`npm run cf:deploy` (`scripts/cf-deploy.mts`) compila con OpenNext, sube las entradas de `.open-next/cache` (incluyendo `__fetch`) a `radazpc-cache` mediante `wrangler r2 object put` (evita el poblado remoto con workerd que en Windows puede colgarse) y despliega el Worker con `wrangler deploy`. Carga como secrets de runtime únicamente `PRICES_*`, `INDICATORS_*`, `ADMIN_*` y, si están configuradas, `GOOGLE_SERVICE_ACCOUNT_*` desde `.env.local` (mediante un archivo temporal que se elimina al finalizar); `IG_ACCESS_TOKEN` y las claves de R2 quedan solo en local.

Dominio: los Custom Domains requieren que `radazpc.com` esté como zona en Cloudflare. Se recomienda además configurar en Cloudflare una Redirect Rule (`www.radazpc.com` → `radazpc.com`, 301) y una regla de WAF Rate Limiting sobre `/acceso/*`.

### Despliegue automático desde `dev` (GitHub Actions)

El workflow `.github/workflows/deploy-dev.yml` se ejecuta automáticamente en cada `push` (o merge de PR) a `dev`, y también puede dispararse manualmente con `workflow_dispatch`. Nunca corre en `pull_request`. Antes de desplegar ejecuta `npm run lint`, `npx next typegen`, `npx tsc --noEmit` y las verificaciones unitarias (`verify:prices`, `verify:indicators`, `verify:auth`, `verify:instagram`); si algún paso falla, aborta sin modificar producción.

Después corre `npm run cf:deploy`: en CI no existe `.env.local`, por lo que `scripts/cf-deploy.mts` omite `--secrets-file` y **preserva** los secrets de runtime ya cargados en el Worker (`ADMIN_*`, `GOOGLE_SERVICE_ACCOUNT_*`, `INDICATORS_*`, `PRICES_*`), que permanecen únicamente en Cloudflare y no se suben a GitHub.

Secrets a configurar en GitHub (`Settings > Secrets and variables > Actions`):

- Obligatorios: `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`.
- Opcionales (solo para el build inicial de precios; si se omiten, el build usa el respaldo y el Worker renueva con sus secrets de runtime): `PRICES_SHEET_ID` y `PRICES_SHEET_GID`.

Permisos mínimos para el Custom API Token en Cloudflare (alcance acotado a la cuenta y a la zona `radazpc.com`):

- `Account` → `Workers Scripts` → `Edit`
- `Account` → `Workers R2 Storage` → `Edit`
- `Account` → `Account Settings` → `Read`
- `Zone` → `Workers Routes` → `Edit`
- `Zone` → `Zone` → `Read`
- `Zone` → `DNS` → `Edit`
- `User` → `User Details` → `Read`

## Verificación

```sh
npm run lint
npx tsc --noEmit
npm run build
npm run verify:prices
npm run verify:indicators
npm run verify:auth
npm run verify:instagram
npm run verify:sheets
```

`verify:sheets` consulta ambas planillas con `.env.local`; no guarda clientes, CSV ni copias en el repositorio. Las demás pruebas usan datos inventados.
