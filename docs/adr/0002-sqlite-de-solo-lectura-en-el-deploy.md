# 0002. SQLite de solo lectura dentro del deploy, refrescada por el scrape diario

- **Status:** accepted
- **Date:** 2026-12-07
- **Deciders:** KKogaa

## Context

Las promos son unos cientos de filas (`data/promos.db`, ~300 KB) que cambian como mucho una vez al dia, y
solo las escribe el scraper. En Vercel el disco de las funciones es de solo lectura.

## Options

1. **El archivo SQLite dentro del deploy**: el scrape diario commitea `data/promos.db` en `main` y ese push
   redespliega. Pros: sin servicios ni secretos en runtime, gratis, cada deploy trae sus datos y un
   rollback tambien revierte los datos. Contras: datos nuevos cuestan un deploy (~1 min) y el historial de
   git crece con cada corrida que cambia algo.
2. **Turso** (libSQL gestionado): Pros: datos al instante, sin redeploy. Contras: otra cuenta y secretos
   en Vercel.
3. **Postgres gestionado (Supabase, Neon)**: Contras: reescribir el acceso a datos para algo que no lo
   necesita.

## Decision

Opcion 1. La base viaja en cada funcion que la lee (`outputFileTracingIncludes` en
`apps/web/next.config.ts`) y se abre en solo lectura. Pasar a Turso sigue a una variable de distancia:
`abrir()` usa `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN` si existen.

## Consequences

- `leerDatos` no puede escribir: `CREATE TABLE IF NOT EXISTS` sobre tablas que ya existen no escribe, y
  una prueba en `packages/core/src/__tests__/db.test.ts` lee la base desde una carpeta de solo lectura.
- `.github/workflows/scrape.yml` hace push directo a `main` con `GITHUB_TOKEN`. Ese push no dispara otros
  workflows (CI), pero si el deploy de Vercel. Si algun dia se protege `main` exigiendo checks, hay que
  dejar pasar al bot de Actions o el scrape dejara de publicar.
- Si los commits de datos pesan demasiado en el repo, o se quiere refrescar mas de una vez al dia, se
  revisa esta decision y se pasa a Turso.
