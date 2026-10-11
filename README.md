# comecuenta

Restaurantes en Perú con descuento para tu **cuenta sueldo BCP o Scotiabank**. Muestra por defecto las
promos que valen hoy y se puede filtrar por banco, ciudad, nivel QORE y descuento mínimo.

## Fuentes

| Fuente | Qué trae | Cómo |
|---|---|---|
| BCP · QORE (Mundo Cuenta Sueldo) | ~240 restaurantes, descuento según nivel QORE | `beneficios-qore.json` de viabcp.com + ficha de cada promo para las condiciones |
| BCP · Tarjetas | Promos de tarjeta que **aceptan débito BCP** | `beneficios-tarjeta.json`, filtrado por tarjetas `debito-*` |
| Scotiabank · Promociones | Promos públicas de scotiabank.com.pe (hoy casi todas exigen crédito) | `data-promotions.json` del CDN de Scotiabank |
| Scotiabank · Beneficios (manual) | Descuentos de cuenta sueldo de la app Scotiabank Beneficios | `data/manual.json`, a mano |

### Cómo se obtiene QORE

1. `https://www.viabcp.com/wcm/connect/resources/data/beneficios-tc/beneficios-qore.json?rendermode=json`
   es el feed público (sin login) que alimenta Mundo Cuenta Sueldo. Cada item trae `nombre`, `categoria`,
   `nivel` (QORE), `ubicacion` (ciudades), `porcentaje`, `vigenciafecha`, `imagenbox` y `enlacebox`.
2. Nos quedamos con las categorías que calzan con `restaurant|bar|caf`.
3. Por cada una se abre su ficha (`enlacebox`, 4 en paralelo) para sacar las condiciones; si la ficha
   falla se usa `vigenciadescripcion` del feed. Días, tope y niveles se deducen en `src/lib/parseo.ts`.
4. Todo con `curl`: el WAF del BCP responde 403 a la huella TLS de Node.

Cada tarjeta enlaza a Google Maps con una búsqueda `nombre, ciudad, Perú` (sin API key), que muestra
todos los locales de esa ciudad; las cadenas en varias ciudades usan la ciudad del filtro o todo el Perú.

Scotiabank no publica en su web los descuentos de cuenta sueldo: solo están en la app (con login). Para
agregarlos, edita `data/manual.json` con objetos como este y corre `npm run scrape`:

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

## Flujo de datos

1. `.github/workflows/scrape.yml` corre todos los días a las 06:00 (Lima) y ejecuta `npm run scrape`.
2. Guarda las promos en `data/promos.db` (SQLite, esquema en `src/lib/db.ts`) y, si cambió, lo commitea en `main`.
3. Vercel despliega cada push a `main`; la página es estática y lee la base en el build.

Para usar Turso en vez del archivo local basta con definir `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`.
Para mirar los datos: `sqlite3 data/promos.db "SELECT nombre, descuento FROM promos LIMIT 10"`.

## Desarrollo

```bash
npm install
npm run scrape   # refresca data/promos.db (~2 min, 4 pedidos en paralelo)
npm run dev
npm run typecheck && npm run test && npm run lint
```
