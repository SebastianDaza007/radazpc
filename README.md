# Radaz PC

Landing y catálogo de servicios de **Radaz PC** (Salta Capital, Argentina), con precios leídos desde Google Sheets, publicaciones de Instagram sincronizadas con Cloudflare R2 y panel interno de indicadores (`/acceso/<ADMIN_PATH>` → `/indicadores`).

## Stack

- Next.js 16 (App Router en `app/`), React 19, Tailwind CSS 4 y TypeScript.
- Sin base de datos: Google Sheets (solo servidor) + autenticación de administrador con `PBKDF2-SHA256` (`WebCrypto`) y cookie firmada.
- Despliegue en Cloudflare Workers con OpenNext (`@opennextjs/cloudflare`), caché incremental en R2 y medios públicos en `media.radazpc.com`.

## Desarrollo local

```sh
npm install
cp .env.example .env.local   # completar con las variables reales (no se versiona)
npm run dev
```

Si faltan las variables de Sheets o R2 en local, el sitio usa los precios de respaldo (`src/lib/services.fallback.ts`) y el sync de Instagram guarda las copias WebP en `public/instagram/` (ignorado por Git). Para habilitar `/indicadores` en local, correr `npm run admin:setup`.

## Comandos principales

```sh
# Verificación
npm run lint
npx tsc --noEmit
npm run build
npm run verify:prices
npm run verify:indicators
npm run verify:auth
npm run verify:instagram
npm run verify:sheets        # requiere .env.local

# Instagram y despliegue
npm run sync:instagram       # sincroniza las últimas 3 publicaciones de Instagram
npm run cf:preview           # build + preview local en workerd
npm run cf:deploy            # build + caché incremental R2 + deploy a Cloudflare
```

Configuración detallada de planillas, credenciales, Instagram, R2 y Cloudflare en [docs/OPERACION.md](docs/OPERACION.md).
