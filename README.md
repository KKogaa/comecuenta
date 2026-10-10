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
2. Si `data/promos.json` cambió, lo commitea en `main`.
3. Vercel despliega cada push a `main`; la página es estática y lee el JSON en el build.

## Desarrollo

```bash
npm install
npm run scrape   # refresca data/promos.json (~2 min, 4 pedidos en paralelo)
npm run dev
npm run typecheck && npm run test && npm run lint
```
