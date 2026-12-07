# comecuenta

Restaurantes en Perú con descuento para tu **cuenta sueldo BCP o Scotiabank**. Muestra por defecto las
promos que valen hoy y se puede filtrar por banco, ciudad, nivel QORE y descuento mínimo.

## Fuentes

| Fuente | Qué trae | Cómo |
|---|---|---|
| BCP · QORE (Mundo Cuenta Sueldo) | ~240 restaurantes, descuento según nivel QORE | `beneficios-qore.json` de viabcp.com + ficha de cada promo para las condiciones |
| BCP · Tarjetas | Promos de tarjeta que **aceptan débito BCP** | `beneficios-tarjeta.json`, filtrado por tarjetas `debito-*` |
| Scotiabank · Promociones | Promos públicas de scotiabank.com.pe (hoy casi todas exigen crédito) | `data-promotions.json` del CDN de Scotiabank |
| Scotiabank · Beneficios (manual) | Descuentos de cuenta sueldo de la app Scotiabank Beneficios | `apps/scraper/manual.json`, a mano |

### Cómo se obtiene QORE

1. `https://www.viabcp.com/wcm/connect/resources/data/beneficios-tc/beneficios-qore.json?rendermode=json`
   es el feed público (sin login) que alimenta Mundo Cuenta Sueldo. Cada item trae `nombre`, `categoria`,
   `nivel` (QORE), `ubicacion` (ciudades), `porcentaje`, `vigenciafecha`, `imagenbox` y `enlacebox`.
2. Nos quedamos con las categorías que calzan con `restaurant|bar|caf`.
3. Por cada una se abre su ficha (`enlacebox`, 4 en paralelo) para sacar las condiciones; si la ficha
   falla se usa `vigenciadescripcion` del feed. Días, tope y niveles se deducen en `packages/core/src/parseo.ts`.
4. Todo con `curl`: el WAF del BCP responde 403 a la huella TLS de Node.

Cada tarjeta enlaza a Google Maps con una búsqueda `nombre, ciudad, Perú` (sin API key), que muestra
todos los locales de esa ciudad; las cadenas en varias ciudades usan la ciudad del filtro o todo el Perú.

Scotiabank no publica en su web los descuentos de cuenta sueldo: solo están en la app (con login). Para
agregarlos, edita `apps/scraper/manual.json` con objetos como este y corre `npm run scrape`:

```json
[
  {
    "nombre": "Restaurante X",
    "descuento": "40% de dscto.",
    "ciudades": ["Lima"],
    "condiciones": "Válido de lunes a jueves. Tope máximo de descuento S/100.",
    "vigenteHasta": "2026-12-31"
  }
]
```

Días, tope y porcentaje se deducen del texto si no los pones.

## Estructura

Monorepo con npm workspaces:

| Workspace | Qué hace |
|---|---|
| `packages/core` (`@comecuenta/core`) | Tipos, parseo de textos, filtros y acceso a SQLite. Lo usan los otros tres. |
| `apps/scraper` | Baja las promos de los bancos y las guarda en `data/promos.db`. |
| `apps/api` | API Hono: REST en `/api` y MCP en `/mcp`. Lee `data/promos.db`. |
| `apps/web` | Next.js. Monta la API en `/api` y `/mcp`, le pide las promos en cada visita y las filtra en el navegador. |

`data/promos.db` vive en la raíz porque lo comparten el scraper (escribe) y la API (lee).

### API

| Ruta | Respuesta |
|---|---|
| `GET /api/salud` | `{ "ok": true }` |
| `GET /api/promos` | `{ generado, promos }`, todas las promos vigentes |
| `GET /api/promos/:id` | Una promo, o 404 |
| `POST /mcp` | MCP por Streamable HTTP, sin sesión |

### MCP

Herramientas de solo lectura: `buscar_promos` (texto, banco, día u "hoy", ciudad, nivel QORE, descuento
mínimo), `ver_promo` (condiciones completas) y `listar_ciudades`. Dos formas de conectarse:

```bash
# Por HTTP, contra produccion o con `npm run dev` corriendo (http://localhost:3000/mcp)
claude mcp add --transport http comecuenta https://<dominio-de-produccion>/mcp
# Por stdio, sin levantar la API (el -s evita que npm ensucie stdout)
claude mcp add comecuenta -- npm run -s --prefix /ruta/a/comecuenta mcp
```

## Flujo de datos

1. `.github/workflows/scrape.yml` corre todos los días a las 06:00 (Lima) y ejecuta `npm run scrape`.
2. Guarda las promos en `data/promos.db` (SQLite, esquema en `packages/core/src/db.ts`) y, si cambió, lo
   commitea en `main`.
3. Ese push a `main` redespliega en Vercel con la base nueva dentro. La API lee la base en cada pedido y la
   web la consulta en cada visita, en el mismo proceso.

Para usar Turso en vez del archivo local basta con definir `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`.
Para mirar los datos: `sqlite3 data/promos.db "SELECT nombre, descuento FROM promos LIMIT 10"`.

## Desarrollo

```bash
npm install
npm run scrape   # refresca data/promos.db (~2 min, 4 pedidos en paralelo)
npm run dev      # web, /api y /mcp en :3000 (npm run dev:api levanta la API sola en :8787)
npm run typecheck && npm run test && npm run lint
```

## Deploy

Vercel, un solo proyecto conectado a este repo con **Root Directory `apps/web`** (preset Next.js, el resto
por defecto). Decisiones en [`docs/adr/`](docs/adr/).

- **Producción**: cada push a `main` (un merge o el commit diario del scrape) despliega solo.
- **Previews**: cada PR recibe su URL de preview.
- **Datos**: `data/promos.db` viaja dentro de las funciones que la leen (`outputFileTracingIncludes` en
  `apps/web/next.config.ts`) y se abre en solo lectura. No hay base de datos ni variables de entorno en Vercel.
- **Scrape en GitHub**: `scrape.yml` necesita el secreto del repo `SCOTIA_DNI` (`gh secret set SCOTIA_DNI`).
  Para refrescar a mano: `gh workflow run scrape.yml`.
