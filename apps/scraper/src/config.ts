// Configuracion de la geocodificacion, leida del entorno con valores por defecto.
function numero(nombre: string, porDefecto: number): number {
  const n = Number(process.env[nombre]);
  return Number.isFinite(n) && n > 0 ? n : porDefecto;
}
const texto = (nombre: string, porDefecto: string): string => process.env[nombre] || porDefecto;

export interface ConfigGeo {
  /** Tiempo total de la geocodificacion por corrida. */
  presupuestoMs: number;
  /** Dias que se salta una promo que respondio sin calce (cache de fallos). */
  diasSalto: number;
  /** Pausa entre consultas Overpass. */
  pausaMs: number;
  /** Nombres de promos por consulta Overpass. */
  lote: number;
  /** Tope de cada pedido por si un servicio acepta la conexion y nunca responde. */
  timeoutPedidoMs: number;
  /** Maximo de elementos que trae Overpass: si llega al tope, la respuesta esta truncada. */
  limiteOverpass: number;
  overpassUrls: string[];
  nominatimUrl: string;
  /** User-Agent que identifica la app y su repo (politica de uso de OSM). */
  ua: string;
}

export const configGeo: ConfigGeo = {
  presupuestoMs: numero("GEO_PRESUPUESTO_MS", 10 * 60_000),
  diasSalto: numero("GEO_DIAS_SALTO", 30),
  pausaMs: numero("GEO_PAUSA_MS", 2000),
  lote: numero("GEO_LOTE", 15),
  timeoutPedidoMs: numero("GEO_TIMEOUT_PEDIDO_MS", 90_000),
  limiteOverpass: numero("GEO_LIMITE_OVERPASS", 600),
  // Mirrors con datos globales, probados en orden, uno cada uno (sin reintentos), porque se caen con
  // frecuencia. No listar mirrors regionales (ej. overpass.osm.ch, solo Suiza): responden OK pero vacios.
  overpassUrls: texto(
    "GEO_OVERPASS_URLS",
    "https://overpass-api.de/api/interpreter,https://maps.mail.ru/osm/tools/overpass/api/interpreter,https://overpass.kumi.systems/api/interpreter",
  )
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean),
  nominatimUrl: texto("GEO_NOMINATIM_URL", "https://nominatim.openstreetmap.org/search"),
  ua: texto("GEO_UA", "comecuenta/0.1 (https://github.com/KKogaa/comecuenta)"),
};
