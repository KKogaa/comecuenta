// Descarga las promos de restaurantes de BCP y Scotiabank y las guarda en data/promos.db (SQLite).
// Corre a diario en GitHub Actions (.github/workflows/scrape.yml); tambien a mano con `npm run scrape` desde la raiz.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { guardarDatos, guardarSinLocal, leerDatos, leerSinLocal, type FalloGeo } from "@comecuenta/core/db";
import type { Local, Promo } from "@comecuenta/core/tipos";
import { configGeo } from "./config";
import { geocodificar } from "./geocod";
import { scotiaApp } from "./scotia-app";
import {
  extraerCondiciones,
  fechaISO,
  parseDias,
  parseNiveles,
  parsePorcentaje,
  parseTope,
} from "@comecuenta/core/parseo";

const BCP = "https://www.viabcp.com";
const FEED_BCP = `${BCP}/wcm/connect/resources/data/beneficios-tc`;
const SCOTIA_CDN = "https://cdn.aglty.io/scotiabank-peru/";
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 comecuenta/0.1";

// Raiz del repo (aqui vive .env) y carpeta del scraper (aqui vive manual.json).
const RAIZ = join(import.meta.dirname, "..", "..", "..");
const CARPETA = join(import.meta.dirname, "..");

// Carga .env local (gitignored) si existe; en CI las vars ya vienen del entorno.
try {
  process.loadEnvFile(join(RAIZ, ".env"));
} catch {}
const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });

interface Respuesta {
  ok: boolean;
  status: number;
  cuerpo: string;
}

const execFileP = promisify(execFile);

// Usamos curl y no fetch: el WAF del BCP rechaza (403) la huella TLS del cliente HTTP de Node.
interface Opciones {
  metodo?: "GET" | "POST";
  cuerpo?: string;
  token?: string;
}

async function pedir(url: string, opciones: Opciones = {}): Promise<Respuesta> {
  const args = ["-sL", "--compressed", "--max-time", "30", "-A", UA, "-H", "Accept-Language: es-PE,es"];
  if (opciones.token) args.push("-H", `Authorization: Bearer ${opciones.token}`);
  if (opciones.metodo === "POST") {
    args.push("-X", "POST", "-H", "Content-Type: application/json; charset=UTF-8");
    if (opciones.cuerpo) args.push("--data-binary", opciones.cuerpo);
  }
  args.push("-w", "\n%{http_code}", url);
  const { stdout } = await execFileP("curl", args, { maxBuffer: 20 * 1024 * 1024 });
  const corte = stdout.lastIndexOf("\n");
  const status = Number(stdout.slice(corte + 1));
  return { ok: status >= 200 && status < 300, status, cuerpo: stdout.slice(0, corte) };
}

async function traer(url: string, opciones: Opciones = {}): Promise<Respuesta> {
  for (let intento = 1; ; intento++) {
    const res = await pedir(url, opciones).catch(() => ({ ok: false, status: 0, cuerpo: "" }));
    // 401/403/409 no van a cambiar solos: no reintentamos.
    if (res.ok || intento === 3 || [401, 403, 409].includes(res.status)) return res;
    await new Promise((r) => setTimeout(r, 1000 * intento));
  }
}

async function json<T>(url: string, opciones: Opciones = {}): Promise<T> {
  const res = await traer(url, opciones);
  if (!res.ok) throw new Error(`${res.status} ${url} ${res.cuerpo.slice(0, 200)}`);
  return JSON.parse(res.cuerpo) as T;
}

/** Corre `tarea` sobre cada item con a lo mas `limite` pedidos en paralelo (no saturamos al banco). */
async function enLotes<T, R>(items: T[], limite: number, tarea: (item: T) => Promise<R>): Promise<R[]> {
  const salida: R[] = new Array(items.length);
  let siguiente = 0;
  await Promise.all(
    Array.from({ length: limite }, async () => {
      while (siguiente < items.length) {
        const i = siguiente++;
        salida[i] = await tarea(items[i]);
      }
    }),
  );
  return salida;
}

/** Condiciones de la ficha; si la ficha falla seguimos con lo que dio el feed. */
async function condicionesDe(url: string): Promise<string> {
  try {
    const res = await traer(url);
    return res.ok ? extraerCondiciones(res.cuerpo) : "";
  } catch {
    return "";
  }
}

const absoluta = (ruta: string | undefined) => (ruta ? new URL(ruta, BCP).toString() : null);

// --- BCP: QORE (cuenta sueldo) ---------------------------------------------------------

interface ItemQore {
  id: string;
  nombre: string;
  categoria: string;
  nivel: string;
  ubicacion: string;
  porcentaje: string;
  vigenciadescripcion: string;
  vigenciafecha: string;
  imagenbox: string;
  enlacebox: string;
}

async function qore(): Promise<Promo[]> {
  const items = await json<ItemQore[]>(`${FEED_BCP}/beneficios-qore.json?rendermode=json`);
  const restaurantes = items.filter((i) => /restaurant|bar|caf/i.test(i.categoria));
  return enLotes(restaurantes, 4, async (i) => {
    const url = absoluta(i.enlacebox);
    const condiciones = (url && (await condicionesDe(url))) || i.vigenciadescripcion.trim();
    return {
      id: `bcp-qore-${i.id}`,
      banco: "BCP",
      programa: "QORE Cuenta Sueldo",
      nombre: i.nombre.trim(),
      descuento: i.porcentaje.trim(),
      porcentaje: parsePorcentaje(i.porcentaje),
      ciudades: i.ubicacion.split(",").map((c) => c.trim()).filter(Boolean),
      dias: parseDias(condiciones),
      topeSoles: parseTope(condiciones),
      nivelesQore: parseNiveles(i.nivel),
      requisito: "Sueldo en BCP (QORE) · débito o crédito BCP · DNI físico",
      soloCredito: false,
      condiciones,
      vigenteHasta: fechaISO(i.vigenciafecha),
      url,
      imagen: absoluta(i.imagenbox),
    } satisfies Promo;
  });
}

// --- BCP: promos de tarjeta que aceptan debito -----------------------------------------

interface ItemTarjeta {
  id: string;
  marca: string;
  categoria: string;
  tarjeta: string;
  porcentaje: string;
  descripcionmarca: string;
  validarvigencia: string;
  vigencia: string;
  imagenbox: string;
  href: string;
}

async function tarjetasBcp(): Promise<Promo[]> {
  const items = await json<ItemTarjeta[]>(`${FEED_BCP}/beneficios-tarjeta.json?rendermode=json`);
  const restaurantes = items.filter(
    (i) => /restaurant|comida|bar|caf/i.test(i.categoria) && i.tarjeta.includes("debito-"),
  );
  return enLotes(restaurantes, 4, async (i) => {
    const condiciones = await condicionesDe(i.href);
    return {
      id: `bcp-tc-${i.id}`,
      banco: "BCP",
      programa: "Tarjetas BCP",
      nombre: i.marca.trim(),
      descuento: i.porcentaje.replace(/^-\s*/, "").trim(),
      porcentaje: parsePorcentaje(i.porcentaje),
      ciudades: [],
      dias: parseDias(condiciones),
      topeSoles: parseTope(condiciones),
      nivelesQore: null,
      requisito: `Débito o crédito BCP · ${i.descripcionmarca.trim() || "ver condiciones"}`,
      soloCredito: false,
      condiciones,
      vigenteHasta: i.validarvigencia === "SI" ? fechaISO(i.vigencia) : null,
      url: i.href,
      imagen: absoluta(i.imagenbox),
    } satisfies Promo;
  });
}

// --- Scotiabank: feed publico de promociones -------------------------------------------

interface ItemScotia {
  id: number;
  category: string;
  logo: string;
  validity: string;
  title: string;
  items: string[];
  link: string | null;
}

async function scotiabank(): Promise<Promo[]> {
  const anio = hoy.slice(0, 4);
  const items = await json<ItemScotia[]>(`${SCOTIA_CDN}libs/data/${anio}/data-promotions.json`);
  return items
    .filter((i) => i.category === "restaurantes")
    .map((i) => {
      const condiciones = [i.validity, ...i.items].join("\n");
      const nombre = i.logo.match(/logo-([a-z0-9-]+)\./)?.[1]?.replace(/-/g, " ") ?? i.title;
      return {
        id: `scotia-${i.id}`,
        banco: "Scotiabank",
        programa: "Promociones Scotiabank",
        nombre: nombre.replace(/\b\w/g, (c) => c.toUpperCase()),
        descuento: i.title,
        porcentaje: parsePorcentaje(i.title),
        ciudades: [],
        dias: parseDias(condiciones),
        topeSoles: parseTope(condiciones),
        nivelesQore: null,
        requisito: i.items.find((t) => /tarjeta/i.test(t)) ?? "Tarjetas Scotiabank",
        soloCredito: /cr[eé]dito/i.test(condiciones) && !/d[eé]bito/i.test(condiciones),
        condiciones,
        vigenteHasta: null,
        url: i.link && i.link !== "faqs" ? new URL(i.link, "https://www.scotiabank.com.pe").toString() : "https://www.scotiabank.com.pe/Personas/beneficios/promociones/promo-dia",
        imagen: `${SCOTIA_CDN}${i.logo}`,
      } satisfies Promo;
    });
}

// --- Cargadas a mano (app Scotiabank Beneficios) ---------------------------------------

function manuales(): Promo[] {
  const crudo = JSON.parse(readFileSync(join(CARPETA, "manual.json"), "utf8")) as Partial<Promo>[];
  return crudo.map((p, n) => ({
    id: p.id ?? `manual-${n}`,
    banco: p.banco ?? "Scotiabank",
    programa: p.programa ?? "Scotiabank Beneficios",
    nombre: p.nombre ?? "(sin nombre)",
    descuento: p.descuento ?? "",
    porcentaje: p.porcentaje ?? parsePorcentaje(p.descuento ?? ""),
    ciudades: p.ciudades ?? [],
    dias: p.dias !== undefined ? p.dias : parseDias(p.condiciones ?? ""),
    topeSoles: p.topeSoles ?? parseTope(p.condiciones ?? ""),
    nivelesQore: null,
    requisito: p.requisito ?? "Sueldo en Scotiabank · ver app Scotiabank Beneficios",
    soloCredito: p.soloCredito ?? false,
    condiciones: p.condiciones ?? "",
    vigenteHasta: p.vigenteHasta ?? null,
    url: p.url ?? null,
    imagen: p.imagen ?? null,
  }));
}

// --- Main -------------------------------------------------------------------------------

// Prefijo de id de cada fuente: si una falla, conservamos lo que trajo la corrida anterior.
const fuentes = [
  { nombre: "qore", prefijo: "bcp-qore-", traer: qore },
  { nombre: "tarjetasBcp", prefijo: "bcp-tc-", traer: tarjetasBcp },
  { nombre: "scotiabank", prefijo: "scotia-", traer: scotiabank },
  { nombre: "scotiaApp", prefijo: "scotia-app-", traer: () => scotiaApp(json, process.env.SCOTIA_DNI) },
];
const datosPrevios = await leerDatos();
const anteriores = datosPrevios.promos;
const localesPrevios = datosPrevios.locales ?? [];
const fallosPrevios = await leerSinLocal();
const promos: Promo[] = [];
let fallas = 0;

for (const fuente of fuentes) {
  try {
    const encontradas = await fuente.traer();
    console.log(`${fuente.nombre}: ${encontradas.length} promos`);
    promos.push(...encontradas);
  } catch (e) {
    fallas++;
    const previas = anteriores.filter((p) => p.id.startsWith(fuente.prefijo));
    console.error(`${fuente.nombre}: fallo, se conservan ${previas.length} promos de la corrida anterior`, e);
    promos.push(...previas);
  }
}
promos.push(...manuales());

const vigentes = promos.filter((p) => !p.vigenteHasta || p.vigenteHasta >= hoy);
console.log(`Total: ${promos.length}, vigentes: ${vigentes.length}`);

// Si todas las fuentes fallaron no pisamos los datos buenos de ayer, y el job falla para que se note.
if (fallas === fuentes.length) {
  console.error("Todas las fuentes fallaron; no se escribe data/promos.db");
  process.exit(1);
}

// Geocodificacion de locales con OpenStreetMap (Overpass + Nominatim, sin llaves). Cache entre
// corridas por promo: solo se buscan promos nuevas o cuyo intento anterior fallo por servicio caido;
// las que respondieron sin calce se saltan unos dias. Con un presupuesto de tiempo: si los servicios
// estan lentos o caidos, la corrida termina igual con los locales de la corrida anterior y lo no
// intentado queda para manana (nunca se marca como fallo).
const limiteSalto = new Date(Date.now() - configGeo.diasSalto * 86400_000).toISOString();
const saltar = new Set(fallosPrevios.filter((f) => f.intentado >= limiteSalto).map((f) => f.promoId));
const { locales, pedidosOverpass, pedidosNominatim, promosSinLocal, fallaron, agotado, errores } =
  await geocodificar(vigentes, anterioresLocales(vigentes), { saltar });
const cobertura = vigentes.length ? Math.round(((vigentes.length - promosSinLocal) / vigentes.length) * 100) : 100;
console.log(
  `Geocodificacion: ${locales.length} locales, cobertura ${cobertura}% (${promosSinLocal} promos sin locales, ` +
    `${saltar.size} saltadas por cache de fallos), ${pedidosOverpass} lotes Overpass, ${pedidosNominatim} Nominatim`,
);
if (agotado) {
  console.warn(
    `Geocodificacion: presupuesto de ${configGeo.presupuestoMs / 60_000} min agotado; ` +
      "lo no intentado se reintenta manana. Se conservan los locales anteriores.",
  );
}
if (errores.length > 0) console.warn(`Geocodificacion: ${errores.length} pedidos fallaron:`, errores);

const hoyISO = new Date().toISOString();
const fallos = new Map(fallosPrevios.map((f): [string, FalloGeo] => [f.promoId, f]));
for (const id of fallaron) fallos.set(id, { promoId: id, intentado: hoyISO });
for (const p of vigentes) if (locales.some((l) => l.promoId === p.id)) fallos.delete(p.id);

await guardarDatos({ generado: hoyISO, promos: vigentes, locales });
await guardarSinLocal([...fallos.values()]);

/** Locales de la corrida anterior que siguen vigentes (clave del cache de geocodificacion). */
function anterioresLocales(promosVigentes: Promo[]): Local[] {
  const vigentes = new Set(promosVigentes.map((p) => p.id));
  return localesPrevios.filter((l) => vigentes.has(l.promoId));
}
