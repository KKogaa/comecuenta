// Geocodificacion de locales con OpenStreetMap, sin llaves ni costos:
// - Overpass API busca todas las sucursales en Peru cuyo nombre o marca calza con la promo
//   (amenity restaurant|fast_food|cafe|bar).
// - Nominatim (max 1 pedido/segundo, sin reintentos) como respaldo para lugares puntuales.
// `geocodificar` orquesta con cache por promo; lo demas es puro y esta probado con fetch simulado.
import type { Local, Promo } from "@comecuenta/core/tipos";
import { configGeo, type ConfigGeo } from "./config";

const AMENITIES = "restaurant|fast_food|cafe|bar";

/** Fetch inyectable para poder probar sin red: cuerpo POST o nada, con headers dados. */
export type Pedir = (
  url: string,
  opciones: {
    metodo?: "GET" | "POST";
    cuerpo?: string;
    headers?: Record<string, string>;
    /** Cancela el pedido cuando vence el presupuesto de la corrida. */
    senal?: AbortSignal;
  },
) => Promise<{ ok: boolean; status: number; cuerpo: string }>;

// --- Overpass ------------------------------------------------------------------------------

/** Escapa un nombre para usarlo dentro de la regex de Overpass. */
export function escaparRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/** Consulta Overpass que trae los locales de comida en Peru cuyo nombre o marca calza con alguno de los
 * nombres dados (una consulta por lote, para no saturar el servicio). */
export function consultaOverpass(nombres: string[], limite: number = configGeo.limiteOverpass): string {
  const filtros = nombres
    .map((nombre) => {
      const patron = escaparRegex(nombre);
      return [
        `  nwr["name"~"${patron}",i]["amenity"~"^(${AMENITIES})$"](area.pe);`,
        `  nwr["brand"~"${patron}",i]["amenity"~"^(${AMENITIES})$"](area.pe);`,
      ].join("\n");
    })
    .join("\n");
  return `[out:json][timeout:60];\narea["ISO3166-1"="PE"]->.pe;\n(\n${filtros}\n);\nout center tags ${limite};\n`;
}

export interface ElementoOsm {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lng?: number };
  tags?: Record<string, string>;
}

/** Direccion legible de los tags de OSM, si los hay. */
export function direccionDeTags(tags: Record<string, string> | undefined): string {
  if (!tags) return "";
  const partes = [
    [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(" "),
    tags["addr:district"] ?? tags["addr:suburb"] ?? null,
    tags["addr:city"] ?? null,
  ].filter((p): p is string => Boolean(p && p.trim()));
  return partes.join(", ");
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** True si el lugar calza con el nombre de la promo (por token y umbral). */
export function calzaNombre(nombrePromo: string, nombreLugar: string): boolean {
  const significantes = (s: string) =>
    new Set(
      sinTildes(s)
        .split(/[^a-z0-9ñ]+/)
        .filter((t) => t.length > 2 && !["sac", "srl", "sa", "eirl", "the"].includes(t)),
    );
  const quiere = significantes(nombrePromo);
  if (quiere.size === 0) return false;
  let aciertos = 0;
  for (const t of significantes(nombreLugar)) if (quiere.has(t)) aciertos++;
  return aciertos / quiere.size >= 0.4;
}

/** Elementos Overpass -> locales de la promo, descartando los que no calzan o no tienen coordenadas. */
export function elementosALocales(promoId: string, nombrePromo: string, elementos: ElementoOsm[]): Local[] {
  return elementos
    .map((e) => elementoALocal(promoId, nombrePromo, e))
    .filter((l): l is Local => l !== null)
    .filter((l) => calzaNombre(nombrePromo, l.nombre));
}

// --- Nominatim -----------------------------------------------------------------------------

export interface ResultadoNominatim {
  lat: string;
  lon: string;
  display_name: string;
  osm_type?: string;
  osm_id?: number;
  name?: string;
}

/** Consulta de Nominatim para una promo y su ciudad (si tiene una sola). */
export function consultaNominatim(nombre: string, ciudad: string): string {
  const q = [nombre, ciudad, "Perú"].filter(Boolean).join(", ");
  return `${configGeo.nominatimUrl}?q=${encodeURIComponent(q)}&format=jsonv2&limit=1&addressdetails=0`;
}

/** Resultado de Nominatim -> local de la promo, si calza. */
export function resultadoALocal(promoId: string, nombrePromo: string, r: ResultadoNominatim): Local | null {
  const nombre = r.name ?? r.display_name.split(",")[0];
  if (!calzaNombre(nombrePromo, `${nombre} ${r.display_name}`)) return null;
  return {
    promoId,
    nombre,
    direccion: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
    placeId: r.osm_type && r.osm_id !== undefined ? `${r.osm_type}/${r.osm_id}` : `nominatim/${r.lat},${r.lon}`,
  };
}

// --- Orquestacion --------------------------------------------------------------------------

export interface OpcionesGeocod {
  pedir?: Pedir;
  /** Nombres de promos por consulta Overpass (lote). */
  lote?: number;
  /** Pausa entre consultas Overpass (ms). */
  pausaMs?: number;
  /** Ids de promos con intento reciente y sin locales: no se rebuscan (cache de fallos). */
  saltar?: Set<string>;
  /** Valores leidos del entorno; inyectar otro en pruebas. */
  config?: ConfigGeo;
}

async function pedirJson<T>(
  url: string,
  opciones: { metodo?: "GET" | "POST"; cuerpo?: string; headers?: Record<string, string>; senal?: AbortSignal },
  pedir: Pedir,
): Promise<T> {
  const res = await pedir(url, opciones);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return JSON.parse(res.cuerpo) as T;
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Un lote de promos -> elementos OSM. Prueba cada mirror una sola vez; si todos fallan, lanza. */
/** Un lote de promos -> elementos OSM. Prueba cada mirror una sola vez; si todos fallan, lanza.
 * Una respuesta que llega al maximo de elementos esta truncada: cuenta como fallo. */
async function buscarEnOverpass(grupo: Promo[], pedir: Pedir, senal: AbortSignal, config: ConfigGeo): Promise<ElementoOsm[]> {
  const cuerpo = `data=${encodeURIComponent(consultaOverpass(grupo.map((p) => p.nombre), config.limiteOverpass))}`;
  let ultimoError: unknown = new Error("sin mirrors");
  for (const url of config.overpassUrls) {
    try {
      const { elements } = await pedirJson<{ elements?: unknown }>(url, { metodo: "POST", cuerpo, senal, headers: { "User-Agent": config.ua } }, pedir);
      if (!Array.isArray(elements)) throw new Error("respuesta sin elements");
      if (elements.length >= config.limiteOverpass) throw new Error(`respuesta truncada en ${config.limiteOverpass} elementos`);
      return elements as ElementoOsm[];
    } catch (e) {
      ultimoError = new Error(`${url}: ${mensajeDe(e)}`);
    }
  }
  throw ultimoError;
}

const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Busca los locales de cada promo con Overpass (varias promos por consulta) y, si no hay calce, un
 * lugar puntual con Nominatim (max 1 pedido/segundo). Reusa los locales ya conocidos (cache entre
 * corridas). Una consulta que falla deja a esas promos sin locales hasta la proxima corrida; nunca
 * se reintenta.
 */
export async function geocodificar(
  promos: Promo[],
  locales: Local[],
  opciones: OpcionesGeocod = {},
): Promise<{
  locales: Local[];
  pedidosOverpass: number;
  pedidosNominatim: number;
  promosSinLocal: number;
  /** Promos intentadas de verdad (servicios respondieron) y sin locales: se marcan como fallo. */
  fallaron: string[];
  /** True si el presupuesto se agoto y quedaron promos sin intentar: se reintentan manana. */
  agotado: boolean;
  /** Por que se descarto cada pedido fallido, para el log de la corrida. */
  errores: string[];
}> {
  const config = opciones.config ?? configGeo;
  const pedir = opciones.pedir ?? pedirHttp;
  const lote = opciones.lote ?? config.lote;
  const fin = Date.now() + config.presupuestoMs;
  const sinTiempo = () => Date.now() >= fin;
  // Cada pedido vence con lo que quede del presupuesto, a lo sumo el tope propio.
  const senal = () => AbortSignal.timeout(Math.max(1, Math.min(config.timeoutPedidoMs, fin - Date.now())));
  const porPromo = new Map<string, Local[]>();
  for (const l of locales) {
    const lista = porPromo.get(l.promoId) ?? [];
    lista.push(l);
    porPromo.set(l.promoId, lista);
  }

  const acumulados = [...locales];
  let pedidosOverpass = 0;
  let pedidosNominatim = 0;
  let ultimoNominatim = 0;
  const fallaron: string[] = [];
  const errores: string[] = [];

  const pendientes = promos.filter((p) => !porPromo.has(p.id) && !opciones.saltar?.has(p.id));

  for (let i = 0; i < pendientes.length && !sinTiempo(); i += lote) {
    const grupo = pendientes.slice(i, i + lote);
    let overpassOk = false;
    try {
      const elements = await buscarEnOverpass(grupo, pedir, senal(), config);
      pedidosOverpass++;
      overpassOk = true;
      // Un elemento puede calzar con varias promos (la misma cadena en BCP y Scotiabank).
      for (const p of grupo) {
        const calces = elementosALocales(p.id, p.nombre, elements);
        if (calces.length > 0) porPromo.set(p.id, calces);
      }
    } catch (e) {
      // Sin reintentos: estas promos quedan sin locales hasta la proxima corrida.
      errores.push(mensajeDe(e));
    }
    if (opciones.pausaMs) await dormir(opciones.pausaMs);

    // Respaldo puntual con Nominatim solo cuando Overpass no trajo nada para la promo.
    for (const p of grupo) {
      if (sinTiempo()) break;
      if (porPromo.has(p.id)) continue;
      const ciudad = p.ciudades.length === 1 ? p.ciudades[0] : "";
      try {
        // Politica de Nominatim: a lo mas 1 pedido por segundo.
        const espera = Math.min(Math.max(0, 1000 - (Date.now() - ultimoNominatim)), fin - Date.now());
        if (espera > 0) await dormir(espera);
        ultimoNominatim = Date.now();
        const resultados = await pedirJson<unknown>(consultaNominatim(p.nombre, ciudad), { senal: senal(), headers: { "User-Agent": config.ua } }, pedir);
        pedidosNominatim++;
        // Un cuerpo que no es lista (pagina de error con 200) cuenta como servicio caido, no como "sin calce".
        if (!Array.isArray(resultados)) throw new Error(`respuesta inesperada de Nominatim: ${typeof resultados}`);
        const local = resultados.length > 0 ? resultadoALocal(p.id, p.nombre, resultados[0]) : null;
        if (local) porPromo.set(p.id, [local]);
        // Solo se marca el fallo si Overpass tambien respondio: si no, se reintenta manana.
        else if (overpassOk) fallaron.push(p.id);
      } catch (e) {
        // Sin reintentos; y como no respondio, no se marca como fallo (se reintenta manana).
        errores.push(`${config.nominatimUrl}: ${mensajeDe(e)}`);
      }
    }
  }

  for (const p of pendientes) {
    acumulados.push(...(porPromo.get(p.id) ?? []));
  }

  const conLocal = new Set(acumulados.map((l) => l.promoId));
  return {
    locales: acumulados,
    pedidosOverpass,
    pedidosNominatim,
    promosSinLocal: promos.filter((p) => !conLocal.has(p.id)).length,
    fallaron,
    agotado: sinTiempo(),
    errores,
  };
}

/** Un elemento Osm -> local de la promo, si tiene coordenadas. */
function elementoALocal(promoId: string, nombrePromo: string, e: ElementoOsm): Local | null {
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lng;
  if (lat === undefined || lng === undefined) return null;
  const nombre = e.tags?.name ?? e.tags?.brand;
  if (!nombre) return null;
  return {
    promoId,
    nombre,
    direccion: direccionDeTags(e.tags),
    lat,
    lng,
    placeId: `${e.type}/${e.id}`,
  };
}

/** Pedir real con fetch (Node 22). */
export async function pedirHttp(
  url: string,
  opciones: {
    metodo?: "GET" | "POST";
    cuerpo?: string;
    headers?: Record<string, string>;
    senal?: AbortSignal;
  },
): Promise<{ ok: boolean; status: number; cuerpo: string }> {
  try {
    const res = await fetch(url, {
      method: opciones.metodo ?? "GET",
      signal: opciones.senal ?? AbortSignal.timeout(configGeo.timeoutPedidoMs),
      headers: {
        ...opciones.headers,
        ...(opciones.metodo === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      },
      body: opciones.cuerpo,
    });
    return { ok: res.ok, status: res.status, cuerpo: await res.text() };
  } catch {
    return { ok: false, status: 0, cuerpo: "" };
  }
}
