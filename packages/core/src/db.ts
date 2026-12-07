// Base SQLite de promos (data/promos.db en la raiz del repo). La escribe apps/scraper y la lee apps/api.
// Usamos @libsql/client para poder pasar a Turso cambiando solo la URL (TURSO_DATABASE_URL).
import { createClient, type Client, type InStatement, type Row } from "@libsql/client";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Datos, Local, Promo } from "./tipos";

export type { Client };

/** Resuelve data/promos.db tanto en workspaces locales como dentro de un bundle serverless (Vercel). */
export function resolverRutaLocal(): string {
  const porModulo = import.meta.dirname
    ? join(import.meta.dirname, "..", "..", "..", "data", "promos.db")
    : null;
  const candidatos = [
    ...(porModulo ? [porModulo] : []),
    join(process.cwd(), "data", "promos.db"),
    join(process.cwd(), "..", "..", "data", "promos.db"),
  ];
  return candidatos.find((ruta) => existsSync(ruta)) ?? porModulo ?? candidatos[0];
}

/** data/promos.db en la raiz del repo, sin importar desde que workspace se corra. */
export const RUTA_LOCAL = resolverRutaLocal();

const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS promos (
    id TEXT PRIMARY KEY,
    banco TEXT NOT NULL,
    programa TEXT NOT NULL,
    nombre TEXT NOT NULL,
    descuento TEXT NOT NULL,
    porcentaje REAL,
    ciudades TEXT NOT NULL,     -- JSON: string[]
    dias TEXT,                  -- JSON: number[] o NULL
    tope_soles REAL,
    niveles_qore TEXT,          -- JSON: number[] o NULL
    requisito TEXT NOT NULL,
    solo_credito INTEGER NOT NULL,
    condiciones TEXT NOT NULL,
    vigente_hasta TEXT,
    url TEXT,
    imagen TEXT
  )`,
  // Locales (sucursales) de cada promo, geocodificados con OpenStreetMap. Un local por id OSM.
  `CREATE TABLE IF NOT EXISTS locales (
    promo_id TEXT NOT NULL,
    nombre TEXT NOT NULL,
    direccion TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    place_id TEXT NOT NULL,
    PRIMARY KEY (promo_id, place_id)
  )`,
  // Promos geocodificadas sin ningun local: cache para no rebuscar las que ya se sabe que no calzan.
  `CREATE TABLE IF NOT EXISTS sin_local (
    promo_id TEXT PRIMARY KEY,
    intentado TEXT NOT NULL
  )`,
  // Datos sueltos de la corrida, ej. clave "generado".
  `CREATE TABLE IF NOT EXISTS meta (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)`,
];

const COLUMNAS = [
  "id", "banco", "programa", "nombre", "descuento", "porcentaje", "ciudades", "dias", "tope_soles",
  "niveles_qore", "requisito", "solo_credito", "condiciones", "vigente_hasta", "url", "imagen",
];

/** Archivo local por defecto; con TURSO_DATABASE_URL se usa Turso. */
export function abrir(url = process.env.TURSO_DATABASE_URL): Client {
  return createClient({
    url: url ?? `file:${resolverRutaLocal()}`,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
}

export function promoAFila(p: Promo): (string | number | null)[] {
  const lista = (v: unknown[] | null) => (v === null ? null : JSON.stringify(v));
  return [
    p.id, p.banco, p.programa, p.nombre, p.descuento, p.porcentaje, JSON.stringify(p.ciudades), lista(p.dias),
    p.topeSoles, lista(p.nivelesQore), p.requisito, p.soloCredito ? 1 : 0, p.condiciones, p.vigenteHasta, p.url,
    p.imagen,
  ];
}

export function filaAPromo(f: Row): Promo {
  const lista = <T,>(v: unknown) => (v === null ? null : (JSON.parse(String(v)) as T[]));
  const texto = (v: unknown) => (v === null ? null : String(v));
  const numero = (v: unknown) => (v === null ? null : Number(v));
  return {
    id: String(f.id),
    banco: String(f.banco) as Promo["banco"],
    programa: String(f.programa) as Promo["programa"],
    nombre: String(f.nombre),
    descuento: String(f.descuento),
    porcentaje: numero(f.porcentaje),
    ciudades: lista<string>(f.ciudades) ?? [],
    dias: lista<number>(f.dias),
    topeSoles: numero(f.tope_soles),
    nivelesQore: lista<number>(f.niveles_qore),
    requisito: String(f.requisito),
    soloCredito: Number(f.solo_credito) === 1,
    condiciones: String(f.condiciones),
    vigenteHasta: texto(f.vigente_hasta),
    url: texto(f.url),
    imagen: texto(f.imagen),
  };
}

/** (promoId, place_id) -> Local; unplace_id duplicado en la misma promo no entra dos veces. */
export function dedupeLocales(locales: Local[]): Local[] {
  const vistos = new Set<string>();
  return locales.filter((l) => {
    const clave = `${l.promoId}\u0000${l.placeId}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

export function localesAFilas(locales: Local[]): (string | number)[][] {
  return dedupeLocales(locales).map((l) => [l.promoId, l.nombre, l.direccion, l.lat, l.lng, l.placeId]);
}

export function filaALocal(f: Row): Local {
  return {
    promoId: String(f.promo_id),
    nombre: String(f.nombre),
    direccion: String(f.direccion),
    lat: Number(f.lat),
    lng: Number(f.lng),
    placeId: String(f.place_id),
  };
}

/** Promos que se buscaron y no tienen locales; para no rebuscarlas en cada corrida. */
export interface FalloGeo {
  promoId: string;
  /** Fecha ISO del ultimo intento. */
  intentado: string;
}

export async function leerSinLocal(db: Client = abrir()): Promise<FalloGeo[]> {
  try {
    const r = await db.execute("SELECT promo_id, intentado FROM sin_local");
    return r.rows.map((f) => ({ promoId: String(f.promo_id), intentado: String(f.intentado) }));
  } catch {
    return []; // base creada antes de la geocodificacion: sin cache de fallos.
  }
}

/** Reemplaza la cache de fallos completa. */
export async function guardarSinLocal(fallos: FalloGeo[], db: Client = abrir()): Promise<void> {
  await db.batch(
    [
      ...ESQUEMA,
      "DELETE FROM sin_local",
      ...fallos.map((f): InStatement => ({
        sql: "INSERT INTO sin_local (promo_id, intentado) VALUES (?, ?)",
        args: [f.promoId, f.intentado],
      })),
    ],
    "write",
  );
}

/** Promos y fecha de la ultima corrida; solo lectura (compatible con filesystems inmutables como Vercel). */
export async function leerDatos(db: Client = abrir()): Promise<Datos> {
  try {
    const [promos, meta] = await db.batch(
      ["SELECT * FROM promos ORDER BY id", "SELECT valor FROM meta WHERE clave = 'generado'"],
      "read",
    );
    // La tabla locales puede no existir en bases creadas antes de la geocodificacion.
    const listaLocales = await db
      .execute("SELECT promo_id, nombre, direccion, lat, lng, place_id FROM locales ORDER BY promo_id, place_id")
      .then((r) => r.rows.map(filaALocal))
      .catch((e: unknown) => {
        // La tabla puede no existir en bases creadas antes de la geocodificacion.
        if (e instanceof Error && e.message.includes("no such table")) return [];
        throw e;
      });
    return {
      generado: String(meta.rows[0]?.valor ?? ""),
      promos: promos.rows.map(filaAPromo),
      locales: listaLocales,
    };
  } catch (e) {
    if (e instanceof Error && e.message.includes("no such table")) {
      return { generado: "", promos: [], locales: [] };
    }
    throw e;
  }
}

/** Reemplaza todas las promos en una sola transaccion: o queda la corrida nueva entera o la anterior. */
export async function guardarDatos(datos: Datos, db: Client = abrir()): Promise<void> {
  const insertar = `INSERT INTO promos (${COLUMNAS.join(", ")}) VALUES (${COLUMNAS.map(() => "?").join(", ")})`;
  const insertarLocal =
    "INSERT OR IGNORE INTO locales (promo_id, nombre, direccion, lat, lng, place_id) VALUES (?, ?, ?, ?, ?, ?)";
  await db.batch(
    [
      ...ESQUEMA,
      "DELETE FROM promos",
      ...datos.promos.map((p): InStatement => ({ sql: insertar, args: promoAFila(p) })),
      // Los locales cuestan consultas a OSM: se conservan entre corridas salvo promo desaparecida.
      "DELETE FROM locales WHERE promo_id NOT IN (SELECT id FROM promos)",
      ...localesAFilas(datos.locales ?? []).map(
        (args): InStatement => ({ sql: insertarLocal, args: (args as (string | number)[]) }),
      ),
      { sql: "INSERT OR REPLACE INTO meta (clave, valor) VALUES ('generado', ?)", args: [datos.generado] },
    ],
    "write",
  );
}
