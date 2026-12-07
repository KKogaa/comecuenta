# Fleet config for comecuenta

Read this before working. It replaces the conversation history you don't have.

## Layout

Single repo `KKogaa/comecuenta` (personal profile), default branch `main`, npm workspaces. See `AGENTS.md`
for commands and conventions (code, UI and comments in Spanish) and `docs/adr/` for decisions.

| Workspace | What it does |
|---|---|
| `packages/core` | Types, text parsing, filters, SQLite access (`src/db.ts`) |
| `apps/scraper` | `npm run scrape` writes `data/promos.db` (needs `SCOTIA_DNI`) |
| `apps/api` | Hono app: REST `/api`, MCP `/mcp`; exported as `@comecuenta/api/app` |
| `apps/web` | Next.js 16; route handlers mount the Hono app; the page calls it in-process |

## Verification

- `npm run typecheck && npm run test && npm run lint && npm run build`.
- Local smoke test: `npm run build && npm run start -w @comecuenta/web`, then `/`, `/api/promos`, `/mcp`.
- Don't run `npm run scrape` in loops: it hits the banks' public endpoints.

## Review checklist

- A new route that reads the DB must be added to `rutasConBase` in `apps/web/next.config.ts`, or the
  `.db` won't ship in its Vercel function.
- Nothing may write to the DB at request time: the deployed filesystem is read-only.
- The UI must not import `@comecuenta/core/db`; only `apps/web/src/lib/api.ts` opens the DB.
- Never commit `.env`, `scotia-re/` or the value of `SCOTIA_DNI`.

## Deployment

Vercel project `comecuenta` (team `andreskoga-8849s-projects`), connected to the GitHub repo, Root
Directory `apps/web`. **A push to `main` deploys production** (a merged PR, or the daily
`chore(data)` commit from `.github/workflows/scrape.yml`). Every PR gets a preview deployment.
Production URL: <https://comecuenta.vercel.app>. Never push to `main` directly except the scrape bot.

## E2E

Run against the PR's Vercel preview URL (from the Vercel bot comment or `vercel ls`); previews sit behind
Vercel Authentication, so use `vercel curl <url>` (see the `access-protected-vercel-deployment` skill).
After merge, check production: `/` lists promos, `GET /api/promos` returns `{ generado, promos }`, and
`POST /mcp` answers `tools/list` with `buscar_promos`, `ver_promo` and `listar_ciudades`.
