<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# comecuenta

Buscador de restaurantes con descuento para cuenta sueldo BCP (QORE) y Scotiabank. Monorepo con npm
workspaces: `packages/core` (tipos, parseo, filtros, SQLite), `apps/scraper` (escribe `data/promos.db`),
`apps/api` (Hono: REST en `/api` y MCP en `/mcp` y por stdio) y `apps/web` (Next.js 16, monta la API en sus
route handlers y la llama en cada visita). Se despliega en Vercel. La base usa `@libsql/client`, lista para
Turso. Lee el README para fuentes, rutas y flujo de datos, y `docs/adr/` para las decisiones.

## Comandos

| Para | Comando |
|---|---|
| Instalar | `npm ci` (Node 22) |
| Desarrollo | `npm run dev` (Next en :3000 con web, `/api` y `/mcp`); `npm run dev:api` (API sola en :8787) |
| Lint | `npm run lint` |
| Tipos | `npm run typecheck` |
| Pruebas | `npm run test` |
| Build | `npm run build` |
| Datos | `npm run scrape` (necesita `SCOTIA_DNI` en el entorno; pega a los bancos, no lo corras en bucle) |
| Deploy | Merge (o push) a `main`: Vercel despliega produccion solo. Cada PR recibe un preview. |

## Arquitectura y deploy

- Un proyecto de Vercel, Root Directory `apps/web` ([ADR 0001](docs/adr/0001-api-dentro-de-next-en-vercel.md)).
  `apps/web/src/app/api/[...ruta]/route.ts` y `apps/web/src/app/mcp/route.ts` montan `crearApp` de
  `@comecuenta/api/app`; la pagina la llama en el mismo proceso con `obtenerDatos()` (`src/lib/api.ts`).
- `data/promos.db` viaja dentro de cada funcion y se abre en solo lectura
  ([ADR 0002](docs/adr/0002-sqlite-de-solo-lectura-en-el-deploy.md)). Si agregas una ruta que lee la base,
  sumala a `rutasConBase` en `apps/web/next.config.ts`.
- `.github/workflows/scrape.yml` corre a las 06:00 (Lima), commitea la base si cambio y ese push a `main`
  redespliega. Usa el secreto `SCOTIA_DNI` del repo.
- `.github/workflows/ci.yml` (job `ci`): lint, tipos, pruebas y build en cada PR y push a `main`.

## Convenciones

- **UI, codigo y comentarios en espanol** (es-PE), sin tildes en identificadores. Igual que inquilink.
- **El scraper es la unica fuente de `data/promos.db`.** No lo edites a mano: las promos manuales van
  en `apps/scraper/manual.json` y el scraper las mezcla.
- **Codigo compartido en `packages/core`**, importado por subruta (`@comecuenta/core/filtros`, etc.).
  En `apps/web` solo `src/lib/api.ts` abre la base (`@comecuenta/core/db`); la UI pide los datos a la API.
- **Parseo de textos libres en `packages/core/src/parseo.ts`, filtros en `packages/core/src/filtros.ts`**,
  ambos puros y con pruebas. El MCP filtra con las mismas funciones que la web. Cada caso real que se lea mal se agrega como prueba antes de tocar la regex.
- **El scraper usa curl, no fetch**: el WAF del BCP responde 403 a la huella TLS de Node.
- Si una fuente falla, el scraper conserva las promos de esa fuente de la corrida anterior.
- **Nada de secretos en el repo**: `.env` (con `SCOTIA_DNI`) y `scotia-re/` estan en `.gitignore`.
- Ramas `feat/...`, `fix/...`, `chore/...`; commits Conventional Commits; un cambio por PR, squash merge.
- Antes de dar por terminado un cambio: `npm run typecheck && npm run test && npm run lint`, y CI en verde.
