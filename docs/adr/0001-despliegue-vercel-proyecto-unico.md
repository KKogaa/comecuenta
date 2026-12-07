# 0001. Despliegue en Vercel como proyecto unico con Route Handlers de Next.js

- **Status:** accepted
- **Date:** 2026-12-07
- **Deciders:** KKogaa, tech-lead

## Context

`comecuenta` es un monorepo con npm workspaces (`packages/core`, `apps/scraper`, `apps/api`, `apps/web`).
El scraper diario (`.github/workflows/scrape.yml`) genera `data/promos.db` (~330 KB, SQLite) y hace commit + push a `main`.
Se decidió mantener SQLite empaquetado en solo lectura dentro del despliegue de Vercel (sin base de datos administrada ni Supabase), refrescando producción con cada push a `main`.

Necesitamos desplegar tanto la web (`/`) como la API REST (`/api/*`) y el servidor MCP por Streamable HTTP (`/mcp`) en Vercel (plan Hobby, cuenta `andreskoga-8849s-projects`), manteniendo `apps/api` funcional para desarrollo local, pruebas y MCP por stdio (`npm run mcp`).

## Options

1. **Un solo proyecto Vercel (`apps/web`) montando `@comecuenta/api` en Route Handlers de Next.js**: montar `crearApp` (Hono) en `apps/web/src/app/api/[[...route]]/route.ts` y `apps/web/src/app/mcp/route.ts`, incluir `data/promos.db` vía `outputFileTracingIncludes` y externalizar `@libsql/client` en servidor. En producción, la web llama a la app Hono en proceso si `API_URL` no está definida.
   - **Pros:** Un solo proyecto, un solo dominio y origen para `/`, `/api/*` y `/mcp`, cero variables de entorno obligatorias en Vercel, sin salto HTTP extra en SSR ni problemas con Deployment Protection en previews, maduro y gratis en Hobby ($0).
   - **Cons:** `apps/web` depende de `@comecuenta/api` en servidor; web y API se despliegan juntos.
2. **Dos proyectos Vercel separados (`apps/web` + `apps/api`)**: cada workspace desplegado en su propio proyecto, conectados vía `API_URL`.
   - **Pros:** Separación estricta de despliegue y runtime; `apps/web` nunca importa `@comecuenta/api`.
   - **Cons:** Dos proyectos, dos dominios, el doble de builds en cada scrape diario, configuración adicional para previews y Deployment Protection, salto HTTP extra por visita y trazado más frágil de `../../data/promos.db` fuera del Root Directory de `apps/api`.
3. **Un solo proyecto Vercel con Vercel Services (`services` en `vercel.json`)**: definir `web` (Next.js) y `api` (Hono) en el mismo proyecto.
   - **Pros:** Mantiene separación de código bajo un solo dominio y despliegue.
   - **Cons:** Funcionalidad aún en Beta (migrada recientemente de `experimentalServices` a `services`), mayor complejidad de ruteo para `/api` y `/mcp`, salto HTTP interno entre servicios y mayor fricción al resolver `VERCEL_URL` / Deployment Protection y trazado del archivo SQLite.

## Decision

Elegimos la **Opción 1**: un único proyecto Vercel apuntando a `apps/web` que monta la app Hono de `@comecuenta/api` mediante Route Handlers de Next.js (`/api/[[...route]]` y `/mcp`), empaquetando `data/promos.db` en solo lectura.

Es la opción más simple y robusta para un proyecto personal en plan Hobby: conserva exactamente los endpoints `/api/*` y `/mcp` bajo el mismo dominio que la web, mantiene `apps/api` intacto para pruebas y MCP por stdio, y elimina la latencia y fragilidad de llamadas cross-project en SSR.

Además, `@comecuenta/core/db` se ajusta para que las lecturas (`leerDatos`) sean estrictamente de solo lectura (sin `CREATE TABLE` en modo escritura), compatible con el sistema de archivos de solo lectura de las funciones serverless de Vercel.

## Consequences

- **Más fácil:** Un push a `main` (manual o del scraper diario) actualiza web, REST y MCP atómicamente en un solo build y un solo dominio, sin secretos ni variables en Vercel.
- **Más acoplado:** `apps/web` depende de `@comecuenta/api` (solo en el servidor; `apps/web` sigue sin importar `@comecuenta/core/db` directamente).
- **Cuándo revisar:** Si la base SQLite crece por encima de unos pocos MB o empieza a requerir escrituras desde usuarios (cuentas, favoritos, alertas), migrar a Turso definiendo `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN` (soportado ya por `@libsql/client`), y evaluar separar `apps/api` solo si necesita escalado o ciclo de despliegue independiente.
