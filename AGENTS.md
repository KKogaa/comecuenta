<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# comecuenta

Buscador de restaurantes con descuento para cuenta sueldo BCP (QORE) y Scotiabank. Monorepo con npm
workspaces: `packages/core` (tipos, parseo, filtros, SQLite), `apps/scraper` (escribe `data/promos.db`),
`apps/api` (Hono: REST en `/api` y MCP en `/mcp` y por stdio) y `apps/web` (Next.js 16, monta la API en
Route Handlers en Vercel y consulta en cada visita). Ver `README.md` y
`docs/adr/0001-despliegue-vercel-proyecto-unico.md`.

## Comandos

| Acción | Comando |
|---|---|
| Instalar | `npm ci` |
| Desarrollo | `npm run dev` (API en `:8787`, web en `:3000`; `apps/web` también funciona solo) |
| Scraper | `npm run scrape` (requiere `SCOTIA_DNI` en `.env` para la fuente de la app Scotiabank) |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Pruebas | `npm run test` |
| Build | `npm run build` |
| Despliegue | Push a `main` despliega automáticamente a producción en Vercel |

## Estructura

- `packages/core`: tipos, parseo de textos, filtros y acceso SQLite (`@libsql/client`).
- `apps/scraper`: extrae promos de bancos y genera `data/promos.db`.
- `apps/api`: app Hono (`/api/*`, `/mcp`) y servidor MCP por stdio (`npm run mcp`).
- `apps/web`: Next.js 16 (UI y Route Handlers que montan `@comecuenta/api/web` para Vercel).
- `data/promos.db`: base SQLite (~330 KB) compartida en la raíz; empaquetada en solo lectura en Vercel.
- `docs/adr/`: decisiones de arquitectura (ADRs).

## Convenciones

- **UI, codigo y comentarios en espanol** (es-PE), sin tildes en identificadores. Igual que inquilink.
- **El scraper es la unica fuente de `data/promos.db`.** No lo edites a mano: las promos manuales van
  en `apps/scraper/manual.json` y el scraper las mezcla.
- **Codigo compartido en `packages/core`**, importado por subruta (`@comecuenta/core/filtros`, etc.).
  `apps/web` no importa `@comecuenta/core/db`: la web solo habla con `@comecuenta/api`.
- **Lecturas SQLite en solo lectura**: `leerDatos()` en `packages/core/src/db.ts` no debe escribir ni
  crear tablas; en Vercel el filesystem de las funciones es de solo lectura.
- **Parseo de textos libres en `packages/core/src/parseo.ts`, filtros en `packages/core/src/filtros.ts`**,
  ambos puros y con pruebas. El MCP filtra con las mismas funciones que la web. Cada caso real que se
  lea mal se agrega como prueba antes de tocar la regex.
- **El scraper usa curl, no fetch**: el WAF del BCP responde 403 a la huella TLS de Node.
- Si una fuente falla, el scraper conserva las promos de esa fuente de la corrida anterior.
- **Secretos**: `.env` (con `SCOTIA_DNI`) y `scotia-re/` están en `.gitignore`; nunca commitearlos ni
  imprimir secretos. En GitHub Actions, `SCOTIA_DNI` vive como secreto del repositorio.
- **Commits y PRs**: Conventional Commits, PRs hacia `main`, squash-merge.
- Antes de dar por terminado un cambio: `npm run typecheck && npm run test && npm run lint && npm run build`.
