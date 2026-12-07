# Fleet config: comecuenta

## Project

- Repo: `KKogaa/comecuenta` (personal profile, private)
- Stack: Next.js 16 + Hono + SQLite (`@libsql/client`) npm workspaces monorepo (`packages/core`, `apps/scraper`, `apps/api`, `apps/web`)
- Architecture: [docs/adr/0001-despliegue-vercel-proyecto-unico.md](../docs/adr/0001-despliegue-vercel-proyecto-unico.md)

## Verification

- Typecheck: `npm run typecheck`
- Tests: `npm run test`
- Lint: `npm run lint`
- Build: `npm run build`
- Full local gate: `npm run typecheck && npm run test && npm run lint && npm run build`

## Deployment

- **Production:** push to `main` deploys automatically to Vercel (project `comecuenta`, account `andreskoga-8849s-projects`, Hobby plan, Root Directory `apps/web`).
- **Data refresh:** `.github/workflows/scrape.yml` runs daily at 06:00 Lima (or via `workflow_dispatch`), updates `data/promos.db`, commits and pushes to `main`, which triggers a Vercel production redeploy.
- **Secrets:** `SCOTIA_DNI` is stored only in GitHub Actions secrets (and local gitignored `.env`). No runtime secrets are required in Vercel for bundled read-only SQLite mode.
- **Endpoints on production:** `/` (web), `/api/salud`, `/api/promos`, `/api/promos/:id`, `/mcp` (Streamable HTTP MCP).
