# Datos y administración de Radaz PC

## Dos fuentes independientes

- Precios públicos: `PRICES_SHEET_ID` y `PRICES_SHEET_GID` identifican la pestaña `PRECIOS_RADAZPC`. Se lee directamente su CSV exportado, sin crear una pestaña WEB ni editar precios en el código. `PRICES_CSV_URL` permite usar un CSV publicado alternativo y tiene prioridad.
- Indicadores privados: `INDICATORS_SHEET_ID` identifica el registro de pagos. El servidor descubre las pestañas existentes `RP-MM-AA` o `RP-M-AA`, desde agosto de 2024 hasta el mes actual. `Trabajos` queda excluida. `INDICATORS_SHEET_TABS` permite limitar la selección explícitamente.

La configuración real está en `.env.local`, excluida de Git. En el hosting hay que cargar las mismas variables en su configuración privada y volver a desplegar. Nunca usar prefijos `NEXT_PUBLIC_` para estos valores.

## Actualización de precios

Editar la descripción en A o el precio en B de la planilla habitual. Se admiten importes, rangos, `Desde`, USD y filas para consultar. Un precio vacío se muestra como consulta; no se reemplaza con el valor antiguo. Windows 7 y Windows 8 permanecen separados.

Google `gviz` descarta algunos valores de las columnas con tipos mezclados. Por eso se usa `export?format=csv&gid=...`, que preserva rangos y USD. No sustituir esa exportación por gviz.

Next renueva los precios en segundo plano con las visitas después de 10 minutos; puede servirse la versión anterior mientras termina la renovación. Una página ya abierta debe recargarse para ver los datos nuevos. No hay un evento en tiempo real enviado por Google.

Si Google falla o el formato no es válido, el sitio usa `src/lib/services.fallback.ts`. Ese catálogo de contingencia es estático y puede estar desactualizado; la actualización automática depende de poder leer la planilla.

## Indicadores mensuales

Entrar por `/admin/login` (también accesible desde `/admin`). Tras autenticarse se abre `/indicadores` con el último mes registrado seleccionado. Se pueden cambiar el mes y la sucursal, consultar ingresos de trabajos completados, cantidad de trabajos, ticket promedio y distribución por servicio, dispositivo, pago y persona que atendió.

Los períodos se asignan por **fecha de inicio**, no por fecha de cobro. Los importes incluyen solo estado `Completada`. No se calculan gastos ni ganancia neta porque la fuente actual registra trabajos/pagos. Los meses sin filas aparecen como `Sin registros`.

La lectura se renueva en segundo plano con las visitas después de 15 minutos. Si alguna pestaña existente no puede descargarse, no se presenta una suma parcial como completa. Los datos brutos se procesan en el servidor; el navegador recibe solo agregados. La identidad del cliente se utiliza únicamente como huella para evitar duplicados entre pestañas, conservando trabajos distintos con la misma fecha e importe.

No se deduce la sucursal por quién atendió. Para separar Aguaray y Zona Norte hay que completar una columna `Sucursal` o `Zona`; las filas antiguas sin dato quedan en `Sin asignar`.

La protección del panel no cambia los permisos de Google: las planillas compartidas por enlace conservan ese acceso. Para restringir el registro de clientes en Google será necesario agregar autenticación de servicio del servidor antes de quitarle el acceso por enlace.

## Administrador sin base de datos

La versión actual tiene una cuenta administradora compartida, configurada por servidor:

- `ADMIN_USERNAME`: usuario.
- `ADMIN_PASSWORD_HASH`: huella scrypt con sal aleatoria, sin contraseña en texto plano.
- `ADMIN_SESSION_SECRET`: secreto aleatorio para firmar sesiones.

`npm run admin:setup` crea la cuenta local con una contraseña aleatoria, muestra la contraseña una sola vez y guarda únicamente la huella y el secreto en `.env.local`. Se niega a sobrescribir una cuenta existente. Para cambiarla, usar `npm run admin:setup -- --reset`, guardar la nueva contraseña y reiniciar el servidor. Cambiar usuario, huella o secreto invalida las sesiones anteriores. La configuración de producción se cambia por separado en el hosting.

Las sesiones vencen a las 8 horas y usan cookies HttpOnly, SameSite Strict y Secure en producción. Las acciones de login se ejecutan en el servidor y conservan la protección de origen de Next. Hay demoras crecientes tras intentos fallidos. Este límite usa memoria del proceso y una cookie por navegador: en hosting con varias instancias no sustituye un limitador compartido. La cuenta no tiene registro público ni recuperación por correo. Para cuentas personales, roles o revocación individual hará falta almacenamiento persistente o un proveedor de identidad.

## Publicaciones de Instagram

Cada publicación que se sube a Instagram (`@radazpc`, cuenta profesional) se copia automáticamente al sitio, sin panel ni clics. La fuente es la Instagram API with Instagram Login (`https://graph.instagram.com/v27.0`, permiso `instagram_business_basic`). El script `scripts/sync-instagram.mts` lee `GET /me/media` con los hijos de cada carrusel (hasta 20 ítems), descarga las imágenes, las convierte a WebP (ancho máximo 1280 px) y las sube a Cloudflare R2.

- El feed versionado es `data/instagram/posts.json` y `data/instagram/state.json` guarda la auditoría de la última corrida. `src/lib/instagram-feed.ts` importa el JSON en el build: el navegador nunca consulta el CDN de Instagram y el token no se expone. Las copias WebP propias se sirven desde R2; no se versionan en git.
- Deduplicación por ID de media: solo se procesan publicaciones que no estén en el feed (`IG_MAX_POSTS`, 24 por defecto). `state.json` recuerda también los IDs que salieron del tope del feed, así no se vuelven a procesar. Repetir una corrida no duplica nada.
- Si un ítem de un carrusel no tiene URL copiable (por ejemplo un video con audio licenciado o copyright), se omite ese ítem y se conserva `totalItems`. En videos se guarda el póster (`thumbnail_url`) como WebP y la ficha enlaza al video original en Instagram; si tampoco hay póster, se omite la publicación sin frenar a las demás.
- El título y el resumen se derivan del caption sin hashtags; el caption completo se conserva y se muestra en `/publicaciones/[slug]`. Las imágenes usan `images.unoptimized` en Next para no depender de Cloudflare Images (que puede facturar): el script ya entrega WebP pre-redimensionado.
- El sitio muestra "Últimas publicaciones de Instagram" en la portada (6 más recientes), el listado completo en `/publicaciones` y una ficha por publicación en `/publicaciones/[slug]`. Se quitó Linktree de `src/lib/site.ts` (y del pie de página); las redes quedan en `site.social`.
- Si Instagram falla, el script termina con error, el workflow falla y se mantiene el último feed publicado. Si todavía no hay publicaciones sincronizadas, la portada y `/publicaciones` muestran un estado vacío con enlace a Instagram.

### Configuración de la sincronización

1. **Meta / Instagram**: crear una app en Meta for Developers con el producto de Instagram (Instagram API with Instagram Login), agregar la cuenta `@radazpc` como tester y aceptar la invitación. Generar un token de usuario de Instagram de larga duración con `instagram_business_basic`. El token vence a los 60 días; renovarlo con el endpoint de refresco o regenerarlo y actualizar el secret `IG_ACCESS_TOKEN`. No pegar tokens en el chat, en issues ni en el repositorio.
2. **Cloudflare R2** (las copias de imágenes):
   - Bucket de caché de OpenNext: `npx wrangler r2 bucket create radazpc-cache` (privado).
   - Bucket público de medios: `npx wrangler r2 bucket create radazpc-media`. Habilitar acceso público (`r2.dev` sirve para probar; para producción se recomienda un dominio propio, por ejemplo `media.radazpc.com`, que requiere que la zona esté en Cloudflare).
   - Crear un token de API de R2 con permiso Object Read & Write sobre `radazpc-media`. Cargar `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` como secrets y `R2_BUCKET=radazpc-media`, `R2_PUBLIC_BASE_URL` (URL pública sin barra final) como variables.
3. **GitHub Actions** (`.github/workflows/sync-instagram.yml`): corre cada 3 horas (`17 */3 * * *`) y también a mano con `workflow_dispatch` (`dry_run` lista lo nuevo sin descargar ni publicar).
   - Secrets: `IG_ACCESS_TOKEN`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
   - Variables: `R2_BUCKET`, `R2_PUBLIC_BASE_URL`; opcional `IG_MAX_POSTS`.
   - El workflow tiene `contents: write`: cuando hay publicaciones nuevas hace commit de `data/instagram/posts.json` y `state.json`, los empuja al branch por defecto, compila con OpenNext y despliega en Cloudflare. Si hay protección de rama, habilitar que GitHub Actions pueda empujar al branch por defecto; de lo contrario el job falla antes de desplegar.
4. **Local**: `npm run sync:instagram` lee `.env.local`. Sin R2 configurado guarda las copias en `public/instagram/` (ignorado por git) y devuelve rutas `/instagram/...` solo para desarrollo. En CI la falta de R2 es un error. `DRY_RUN=1 node --env-file=.env.local scripts/sync-instagram.mts` solo consulta la API.

## Despliegue en Cloudflare Workers

El sitio corre en un Worker de Cloudflare con el adaptador OpenNext (`@opennextjs/cloudflare`, fijado en `1.20.20` porque las versiones más nuevas exigen Next `>=16.5.2` y el proyecto usa `16.4.6`; actualizar ambos juntos). Configuración:

- `open-next.config.ts`: caché incremental en R2 (`radazpc-cache`, binding `NEXT_INC_CACHE_R2_BUCKET`) y cola en Durable Objects para revalidar `"use cache"`/`cacheLife`.
- `wrangler.jsonc`: Worker `radazpc`, binding de assets, bucket de caché y migración `DOQueueHandler`. No hay rutas de dominio en el archivo.
- `public/_headers`: `/_next/static/*` con caché inmutable de un año.
- `next.config.ts`: `images.unoptimized: true` para evitar el binding facturable de Cloudflare Images.

El adaptador todavía avisa "Cache Components are not fully supported on Cloudflare yet" (seguimiento en el PR #1318 de OpenNext). Las páginas estáticas y el feed funcionan en workerd; validar en producción la renovación de precios, indicadores y sesiones.

Comandos:

```sh
npx wrangler login                 # una vez por máquina (o CLOUDFLARE_API_TOKEN)
npx wrangler r2 bucket create radazpc-cache
npx wrangler r2 bucket create radazpc-media
npm run cf:preview                 # build + preview local en workerd
npm run cf:deploy                  # build + deploy al Worker
```

Variables de entorno del Worker: cargar las mismas variables de `.env.local` (`PRICES_SHEET_ID`, `PRICES_CSV_URL`, `ADMIN_*`, `INDICATORS_*`, etc.) en Cloudflare, como secrets/variables del Worker (`npx wrangler secret put NOMBRE` o panel de Cloudflare) antes de usar el sitio en producción. Nunca usar prefijos `NEXT_PUBLIC_` ni guardar valores en el repo.

Dominio: los Custom Domains de Workers requieren que `radazpc.com` sea una zona de Cloudflare (plan gratuito). Si el DNS sigue en Hostinger, primero mover los nameservers a Cloudflare y recrear los registros de correo de Hostinger (MX, SPF, DKIM) para no perder el mail; mientras tanto el Worker se puede probar en su URL `*.workers.dev`. El DNS de `media.radazpc.com` para R2 se crea dentro de la misma zona.

## Verificación

```sh
npm run lint
npx tsc --noEmit
npm run build
npm run verify:prices
npm run verify:indicators
npm run verify:auth
npm run verify:sheets
npm run verify:instagram
```

La última prueba consulta ambas planillas con `.env.local`; no guarda clientes, CSV ni copias de las planillas en el repositorio. Las demás pruebas usan datos inventados. Para comprobar propagación sin tocar la planilla real, la prueba de precios modifica un CSV ficticio y comprueba que cambie el presupuesto.
