<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# comecuenta

Buscador de restaurantes con descuento para cuenta sueldo BCP (QORE) y Scotiabank. Monorepo con npm
workspaces: `packages/core` (tipos, parseo, filtros, SQLite), `apps/scraper` (escribe `data/promos.db`),
`apps/api` (Hono: REST en `/api` y MCP en `/mcp` y por stdio) y `apps/web` (Next.js 16, pide los datos a la
API en cada visita). La base usa `@libsql/client`, lista para Turso. Lee el README para fuentes, rutas y
flujo de datos.

## Convenciones

- **UI, codigo y comentarios en espanol** (es-PE), sin tildes en identificadores. Igual que inquilink.
- **El scraper es la unica fuente de `data/promos.db`.** No lo edites a mano: las promos manuales van
  en `apps/scraper/manual.json` y el scraper las mezcla.
- **Codigo compartido en `packages/core`**, importado por subruta (`@comecuenta/core/filtros`, etc.).
  `apps/web` no importa `@comecuenta/core/db`: la web solo habla con la API.
- **Parseo de textos libres en `packages/core/src/parseo.ts`, filtros en `packages/core/src/filtros.ts`**,
  ambos puros y con pruebas. El MCP filtra con las mismas funciones que la web. Cada caso real que se lea mal se agrega como prueba antes de tocar la regex.
- **El scraper usa curl, no fetch**: el WAF del BCP responde 403 a la huella TLS de Node.
- Si una fuente falla, el scraper conserva las promos de esa fuente de la corrida anterior.
- Antes de dar por terminado un cambio: `npm run typecheck && npm run test && npm run lint`.
