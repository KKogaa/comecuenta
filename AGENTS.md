<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# comecuenta

Buscador de restaurantes con descuento para cuenta sueldo BCP (QORE) y Scotiabank. Next.js 16 estatico;
los datos viven en SQLite (`data/promos.db`, via `src/lib/db.ts` con `@libsql/client`, listo para Turso)
y la pagina los lee en el build. Lee el README para fuentes y flujo de datos.

## Convenciones

- **UI, codigo y comentarios en espanol** (es-PE), sin tildes en identificadores. Igual que inquilink.
- **El scraper es la unica fuente de `data/promos.db`.** No lo edites a mano: las promos manuales van
  en `data/manual.json` y el scraper las mezcla.
- **Parseo de textos libres en `src/lib/parseo.ts`, filtros en `src/lib/filtros.ts`**, ambos puros y con
  pruebas. Cada caso real que se lea mal se agrega como prueba antes de tocar la regex.
- **El scraper usa curl, no fetch**: el WAF del BCP responde 403 a la huella TLS de Node.
- Si una fuente falla, el scraper conserva las promos de esa fuente de la corrida anterior.
- Antes de dar por terminado un cambio: `npm run typecheck && npm run test && npm run lint`.
