# RAD-4 — Pendientes y notas

## Correcciones en curso (rama `RAD-4-Correcciones-Artefacto`)

Cambios locales sin commitear al momento de crear este archivo:

- `src/lib/branches.ts`: sucursal "Aguaray" pasa a **"Sucursal Zona Sur"**
  - `id`: `aguaray` → `zs`
  - `street`: `Aguaray 26` → `Barrio Pablo Saravia`
  - `address`: `Aguaray 26, entre Mar Rojo y Mar Arabigo Salta` (revisar tilde: "Arábigo")
  - `maps`: nuevo link `https://maps.app.goo.gl/KpkHbgqHUiJkvsgG8`
  - Segunda sucursal: `id` `norte` → `zn`, nuevo link de Maps `https://maps.app.goo.gl/ABKnF51QQJ6NS5zS8`
- `src/components/Faq.tsx`: nuevas/ajustadas respuestas sobre pastas térmicas
  (MX-4/MX-6, Thermal Grizzly TG Putty, tiempo de mantenimiento 1-3 días hábiles).

Pendiente de confirmar con el cliente:

- Teléfono/WhatsApp de Zona Sur (`0387 565-9971` / `5493875659971`) — ¿sigue igual?
- Datos de Google (rating, opiniones, horario) de la ficha nueva de Zona Sur.
- El texto del FAQ línea ~47 sigue diciendo "En Aguaray 26 y en Barrio Universidad
  Católica" — revisar si hay que actualizarlo a "Zona Sur".
- `src/lib/indicators.types.ts` usa la etiqueta "Zona Sur · Aguaray" y
  `indicators.parse.ts` mapea la palabra "aguaray" → `sur`. Evaluar si la planilla
  de indicadores sigue usando esa columna o si hay que renombrar la etiqueta.

## Plan: valoraciones de Google en vivo (opción A — Places API)

Objetivo: que "5,0 en Google · N opiniones" (Hero, Sucursales, FAQ, Footer) se
actualice solo, sin hardcodear `rating`/`reviewCount` en `branches.ts`.

### Lo que hace falta (Google Cloud, una sola vez)

1. Proyecto en https://console.cloud.google.com (nombre sugerido `radazpc-web`).
2. Habilitar **Places API (New)** en "APIs y servicios → Biblioteca".
3. Asociar facturación (tarjeta). El volumen entra en el tier gratis
   (~5.000 req/mes Pro; estimado real ~240/mes). No debería haber costo.
4. Crear API key en "Credenciales" y restringirla a Places API (New).
5. Guardar como `GOOGLE_PLACES_API_KEY` en `.env.local` (nunca commitear).

### Place IDs

- Conseguir el Place ID de cada sucursal: Google Maps → ficha → Compartir →
  copiar enlace, o buscar por nombre con la API. Guardar en `branches.ts` o env.
- Ojo: la ficha de Zona Sur cambió (antes "Aguaray"); hay que resolver el ID nuevo.

### Implementación propuesta

- Nuevo `src/lib/ratings.ts` con `getRatings()`: llama a Place Details con field
  mask `rating,userRatingCount`, `cacheLife({ revalidate: 21600 })` (6 hs),
  fallback a los valores estáticos de `branches.ts` si falla (mismo patrón que
  `getPrices()` en `src/lib/prices.ts`).
- Consumir desde componentes server (Hero, Branches, Faq, Footer). Los client
  (Quote, Contact) solo usan nombre/dirección/WhatsApp, no se tocan.
- Mantener la leyenda "al [fecha]" — Google pide fechar las valoraciones.
- No es "en vivo" por request: cache de 6 hs es lo recomendado (costo y ToS).

### Alternativa descartada por ahora

Opción B: leer rating/opiniones desde la planilla de Google Sheets existente
(sigue siendo carga manual). Opción C (scraping de Maps): contra ToS, descartada.
