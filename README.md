# comecuenta

Restaurantes en Perú con descuento para tu **cuenta sueldo BCP o Scotiabank**. Muestra por defecto las
promos que valen hoy y se puede filtrar por banco, ciudad, nivel QORE y descuento mínimo.

## Fuentes

| Fuente | Qué trae | Cómo |
|---|---|---|
| BCP · QORE (Mundo Cuenta Sueldo) | ~240 restaurantes, descuento según nivel QORE | `beneficios-qore.json` de viabcp.com + ficha de cada promo para las condiciones |
| BCP · Tarjetas | Promos de tarjeta que **aceptan débito BCP** | `beneficios-tarjeta.json`, filtrado por tarjetas `debito-*` |
| Scotiabank · Promociones | Promos públicas de scotiabank.com.pe (hoy casi todas exigen crédito) | `data-promotions.json` del CDN de Scotiabank |
| Scotiabank · Beneficios (manual + API) | Descuentos de cuenta sueldo de la app Scotiabank Beneficios, incluidos los cupones por ticket (60%/80%) | API del app (login con `SCOTIA_DNI`) + `apps/scraper/manual.json` |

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
| `apps/web` | Next.js. Pide las promos a la API en cada visita y las filtra en el navegador. |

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
# Por HTTP, con la API corriendo
claude mcp add --transport http comecuenta http://localhost:8787/mcp
# Por stdio, sin levantar la API (el -s evita que npm ensucie stdout)
claude mcp add comecuenta -- npm run -s --prefix /ruta/a/comecuenta mcp
```

## Flujo de datos y despliegue

1. `.github/workflows/scrape.yml` corre todos los días a las 06:00 (Lima) y ejecuta `npm run scrape` con el
   secreto `SCOTIA_DNI` de GitHub Actions.
2. Guarda las promos en `data/promos.db` (SQLite, esquema en `packages/core/src/db.ts`) y, si cambió, hace
   commit y push en `main`.
3. Vercel (proyecto único apuntando a `apps/web`, ver [ADR-0001](docs/adr/0001-despliegue-vercel-proyecto-unico.md))
   despliega automáticamente cada push a `main`. Las funciones serverless de Next.js montan la app Hono de
   `@comecuenta/api` en `/api/*` y `/mcp` y empaquetan `data/promos.db` en modo solo lectura mediante
   `outputFileTracingIncludes`.
4. En cada visita la web consulta la API en proceso (o por HTTP si `API_URL` está definida).

Para configurar el secreto en GitHub Actions: `gh secret set SCOTIA_DNI` (sin pegarlo en archivos ni logs).
Para usar Turso en vez del archivo local basta con definir `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`.
Para mirar los datos: `sqlite3 data/promos.db "SELECT nombre, descuento FROM promos LIMIT 10"`.

### Locales y geocodificación (OpenStreetMap)

Cada local (sucursal) de cada promo se geocodifica gratis con OpenStreetMap y se guarda en la tabla
`locales` (lat, lng, dirección, id OSM): Overpass API busca todas las sucursales en Perú cuyo nombre o
marca calza con la promo (restaurant/fast_food/cafe/bar) y Nominatim es el respaldo para lugares
puntuales (máximo 1 pedido/segundo, sin reintentos). Ambos servicios son keyless y se usan con el
User-Agent `comecuenta/0.1 (https://github.com/KKogaa/comecuenta)` respetando sus políticas de uso.

El cache es por promo: una promo ya geocodificada no se vuelve a buscar, así que la corrida diaria solo
consulta las promos nuevas. No todas las promos calzan (algunos nombres de banco no
existen en OSM): el scrape registra la cobertura (% de promos con al menos un local). Si Overpass o
Nominatim no responden, la corrida conserva los locales del día anterior: la geocodificación tiene un
presupuesto de 10 minutos y lo que no alcanzó a intentar se reintenta al día siguiente.

Los valores de la geocodificación se ajustan con variables de entorno (opcionales, con su valor por
defecto en `apps/scraper/src/config.ts`): `GEO_PRESUPUESTO_MS`, `GEO_DIAS_SALTO`, `GEO_PAUSA_MS`,
`GEO_LOTE`, `GEO_TIMEOUT_PEDIDO_MS`, `GEO_LIMITE_OVERPASS`, `GEO_OVERPASS_URLS`, `GEO_NOMINATIM_URL`,
`GEO_UA`. La web tiene un boton **Cerca de mí**: pide la ubicacion del navegador solo al pulsarlo, ordena las promos por la distancia a su sucursal mas cercana (radio de 1, 3, 5 o 10 km) y, si se deniega o no esta disponible, sigue funcionando con el filtro de ciudad. La vista **Mapa** usa MapLibre GL con teselas de OpenFreeMap (sin llaves), con un pin por sucursal, agrupacion al alejarse, un popup con nombre, descuento, dias y enlace a Google Maps, y la ubicacion del usuario cuando se conocio. El script del mapa solo se carga al abrir esa vista. El worker de MapLibre se copia de `node_modules/maplibre-gl/dist/` a `apps/web/public/maplibre/` porque el bundler no resuelve la URL que la libreria deduce: al subir maplibre-gl, volver a copiarlo.

La API y el MCP exponen los locales: `/api/promos` los trae en `locales`, `/api/promos/:id`
y la herramienta `ver_promo` incluyen los de la promo, y `buscar_promos` devuelve `cantidadLocales`.

## Desarrollo

```bash
npm ci
npm run scrape   # refresca data/promos.db (~2 min, 4 pedidos en paralelo)
npm run dev      # API en :8787 y web en :3000
npm run typecheck && npm run test && npm run lint && npm run build
```
