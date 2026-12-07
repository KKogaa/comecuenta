// Base SQLite de promos (data/promos.db en la raiz del repo). La escribe apps/scraper y la lee apps/api.
// Usamos @libsql/client para poder pasar a Turso cambiando solo la URL (TURSO_DATABASE_URL).
import { createClient, type Client, type InStatement, type Row } from "@libsql/client";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Datos, Promo } from "./tipos";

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

/** Promos y fecha de la ultima corrida; solo lectura (compatible con filesystems inmutables como Vercel). */
export async function leerDatos(db: Client = abrir()): Promise<Datos> {
  try {
    const [promos, meta] = await db.batch(
      ["SELECT * FROM promos ORDER BY id", "SELECT valor FROM meta WHERE clave = 'generado'"],
      "read",
    );
    return { generado: String(meta.rows[0]?.valor ?? ""), promos: promos.rows.map(filaAPromo) };
  } catch (e) {
    if (e instanceof Error && e.message.includes("no such table")) {
      return { generado: "", promos: [] };
    }
    throw e;
  }
}

/** Reemplaza todas las promos en una sola transaccion: o queda la corrida nueva entera o la anterior. */
export async function guardarDatos(datos: Datos, db: Client = abrir()): Promise<void> {
  const insertar = `INSERT INTO promos (${COLUMNAS.join(", ")}) VALUES (${COLUMNAS.map(() => "?").join(", ")})`;
  await db.batch(
    [
      ...ESQUEMA,
      "DELETE FROM promos",
      ...datos.promos.map((p): InStatement => ({ sql: insertar, args: promoAFila(p) })),
      { sql: "INSERT OR REPLACE INTO meta (clave, valor) VALUES ('generado', ?)", args: [datos.generado] },
    ],
    "write",
  );
}
