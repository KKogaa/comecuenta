# 0001. La API Hono corre dentro de Next.js en un solo proyecto de Vercel

- **Status:** accepted
- **Date:** 2026-12-07
- **Deciders:** KKogaa

## Context

comecuenta es un monorepo con npm workspaces: `apps/web` (Next.js 16), `apps/api` (Hono: REST en `/api` y
MCP en `/mcp`), `apps/scraper` y `packages/core`. Hasta ahora la web pedia las promos a la API por HTTP
(`API_URL`, por defecto `http://localhost:8787`), asi que en produccion harian falta dos servidores.

Queremos desplegar en Vercel con el menor numero de piezas, sin perder `/api` ni `/mcp`, y con la base
SQLite dentro del deploy (ver [0002](0002-sqlite-de-solo-lectura-en-el-deploy.md)).

## Options

1. **Hono dentro de Next**: un proyecto de Vercel con Root Directory `apps/web`. Los route handlers
   `app/api/[...ruta]` y `app/mcp` montan la app Hono de `apps/api`, y la pagina la llama en el mismo
   proceso. Pros: un deploy, un dominio, sin `API_URL` ni salto de red, sin CORS. Contras: la web depende
   de `@comecuenta/api` y la API escala junto con la web.
2. **Dos proyectos de Vercel** (web y API, Hono sin configuracion): Pros: se despliegan y revierten por
   separado. Contras: dos builds por push, `API_URL` apuntando al dominio de la API, MCP en otro dominio y
   posibles desfases entre web y API.
3. **Vercel Services**: un proyecto con `services` en `vercel.json` y rewrites de `/api` y `/mcp`. Pros:
   builds separados en un mismo deploy atomico. Contras: esta en Beta, y Vercel mismo recomienda un
   proyecto normal cuando un framework (Next con route handlers) puede servir toda la app.

## Decision

Opcion 1. Es lo mas simple que mantiene `/api` y `/mcp` en el mismo dominio y la web y la API siempre en
la misma version. `apps/api` sigue siendo la duena de la API: exporta `crearApp` en `@comecuenta/api/app`,
y conserva su servidor propio (`npm run dev:api`) y el MCP por stdio (`npm run mcp`) para uso local.

## Consequences

- `apps/web/src/lib/api.ts` es el unico lugar de la web que abre la base; la UI sigue sin importar
  `@comecuenta/core/db` y pide los datos a la app Hono.
- `npm run dev` levanta solo Next (sirve web, `/api` y `/mcp`); ya no hace falta `API_URL`.
- Si algun dia la API necesita escalar o desplegarse aparte, se pasa a la opcion 2 o 3 sin tocar
  `apps/api`: solo cambian los route handlers de la web.
- Fuentes: <https://vercel.com/docs/services>, documentacion de `outputFileTracingIncludes` en
  `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/output.md`.
