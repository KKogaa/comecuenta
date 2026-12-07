// Configuracion del mapa (MapLibre GL con teselas de OpenFreeMap, sin llaves).
const texto = (nombre: string, porDefecto: string): string => process.env[nombre] || porDefecto;

export const MAPA = {
  estilo: texto("NEXT_PUBLIC_MAPA_ESTILO", "https://tiles.openfreemap.org/styles/liberty"),
  /** Centro y zoom iniciales cuando no hay ubicacion del usuario: Peru. */
  centroInicial: { lat: -9.5, lng: -75.2 },
  zoomInicial: 4.5,
  /** Radio en pantalla de los grupos de pines. */
  radioGrupoPx: 40,
  /** Worker de MapLibre servido desde public/ (copiado de node_modules/maplibre-gl/dist). */
  workerUrl: "/maplibre/maplibre-gl-worker.mjs",
  colorPin: "#c2410c",
  colorSobrePin: "#ffffff",
  /** Tiempo maximo (ms) esperando la posicion del navegador. */
  timeoutUbicacionMs: 10_000,
};

export const RADIOS_KM = [1, 3, 5, 10];
