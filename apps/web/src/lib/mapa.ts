// Configuracion del mapa (MapLibre GL con teselas de OpenFreeMap, sin llaves).
const texto = (nombre: string, porDefecto: string): string => process.env[nombre] || porDefecto;
function numero(nombre: string, porDefecto: number): number {
  const n = Number(process.env[nombre]);
  return Number.isFinite(n) && n > 0 ? n : porDefecto;
}

export const MAPA = {
  estilo: texto("NEXT_PUBLIC_MAPA_ESTILO", "https://tiles.openfreemap.org/styles/liberty"),
  /** Centro y zoom iniciales cuando no hay ubicacion del usuario: Peru. */
  centroInicial: { lat: -9.5, lng: -75.2 },
  zoomInicial: 4.5,
  /** Radio en pantalla de los grupos de pines. */
  radioGrupoPx: 40,
  /** Worker de MapLibre servido desde public/ (copiado de node_modules/maplibre-gl/dist). */
  workerUrl: texto("NEXT_PUBLIC_MAPA_WORKER_URL", "/maplibre/maplibre-gl-worker.mjs"),
  colorPin: "#c2410c",
  colorSobrePin: "#ffffff",
  /** Tiempo maximo (ms) esperando la posicion del navegador. */
  timeoutUbicacionMs: numero("NEXT_PUBLIC_MAPA_TIMEOUT_UBICACION_MS", 10_000),
  /** Antiguedad maxima de una posicion en cache que acepta el navegador. */
  edadUbicacionMs: numero("NEXT_PUBLIC_MAPA_EDAD_UBICACION_MS", 300_000),
};

export const RADIOS_KM = [1, 3, 5, 10];
