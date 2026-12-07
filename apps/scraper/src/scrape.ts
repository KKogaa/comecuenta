// Descarga las promos de restaurantes de BCP y Scotiabank y las guarda en data/promos.db (SQLite).
// Corre a diario en GitHub Actions (.github/workflows/scrape.yml); tambien a mano con `npm run scrape` desde la raiz.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { guardarDatos, leerDatos } from "@comecuenta/core/db";
import type { Promo } from "@comecuenta/core/tipos";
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
// API privada del app Scotiabank Beneficios ("Quiero"), ver scotia-re/NOTAS-API.md.
const SCOTIA_WS = "https://beneficios.scotiabank.com.pe/quieroWS/";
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

// --- Scotiabank: app Beneficios ("Quiero") via API privada -----------------------------

// La API exige login por DNI con sesion unica: si el usuario abrio el app del telefono
// hace menos de ~30 min, el login devuelve 409 y esta fuente falla (se conserva lo anterior).
// Requiere la variable de entorno SCOTIA_DNI. Detalle de endpoints en scotia-re/NOTAS-API.md.

interface RespuestaLoginScotia {
  response?: boolean;
  token?: string;
  message?: string;
}

interface ComercioScotia {
  idBeneficio: string;
  nombreComercio: string;
  ofertaLiteralDisponible: string;
  categoriaComercio: string;
  tipoComercio: string;
  imagenBeneficio: string;
  imagenComercio: string;
}

interface RespuestaBeneficiosScotia {
  response: boolean;
  comercios: { comercioOptimizado: ComercioScotia[] };
}

const capitalizar = (nombre: string) =>
  nombre
    .toLowerCase()
    .replace(/\b([a-záéíóúñ])(\w*)/g, (_, a: string, b: string) => a.toUpperCase() + b);

async function scotiaApp(): Promise<Promo[]> {
  const dni = process.env.SCOTIA_DNI;
  if (!dni) throw new Error("SCOTIA_DNI no esta configurado");

  const login = await json<RespuestaLoginScotia>(`${SCOTIA_WS}auth/login`, {
    metodo: "POST",
    cuerpo: JSON.stringify({ numeroDocumento: dni, tipoDocumento: "0001" }),
  });
  if (!login.response || !login.token) throw new Error(`login scotia: ${login.message ?? "sin token"}`);

  try {
    const { comercios } = await json<RespuestaBeneficiosScotia>(
      `${SCOTIA_WS}api/listarBeneficios?idCategoria=1&grupoDescuento=00&idCampana=0000&codigoTicket=00&departamento=99&provincia=99&distrito=99`,
      { token: login.token },
    );
    return comercios.comercioOptimizado.map((c) => {
      const oferta = c.ofertaLiteralDisponible.trim();
      return {
        id: `scotia-app-${c.idBeneficio}`,
        banco: "Scotiabank",
        programa: "Scotiabank Beneficios",
        nombre: capitalizar(c.nombreComercio.trim()),
        descuento: oferta,
        porcentaje: parsePorcentaje(oferta),
        ciudades: [],
        dias: null,
        topeSoles: null,
        nivelesQore: null,
        requisito: "Sueldo en Scotiabank · débito o crédito Scotiabank · app Scotiabank Beneficios",
        soloCredito: false,
        condiciones: `${oferta} · ${c.categoriaComercio} (${c.tipoComercio}) · ver app Scotiabank Beneficios`,
        vigenteHasta: null,
        url: null,
        imagen: c.imagenBeneficio || c.imagenComercio || null,
      } satisfies Promo;
    });
  } finally {
    // Liberamos la sesion para no bloquear el app del telefono (sesion unica por DNI).
    await traer(`${SCOTIA_WS}api/logout`, {
      metodo: "POST",
      cuerpo: JSON.stringify({ tokenSession: login.token }),
      token: login.token,
    }).catch(() => {});
  }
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
  { nombre: "scotiaApp", prefijo: "scotia-app-", traer: scotiaApp },
];
const anteriores = (await leerDatos()).promos;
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

await guardarDatos({ generado: new Date().toISOString(), promos: vigentes });
