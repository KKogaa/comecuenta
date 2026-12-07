// La API de apps/api (Hono) corre dentro de Next: los route handlers de /api y /mcp la montan y la pagina
// la llama en el mismo proceso, sin red. Es el unico lugar de la web que abre la base.
import { crearApp } from "@comecuenta/api/app";
import { abrir } from "@comecuenta/core/db";
import type { Datos } from "@comecuenta/core/tipos";
import { join } from "node:path";

// cwd es apps/web en `next dev`, `next start` y en la funcion de Vercel. En Vercel la base viaja dentro
// del deploy (ver outputFileTracingIncludes en next.config.ts) y se abre en solo lectura.
const RUTA_BASE = join(process.cwd(), "..", "..", "data", "promos.db");

type Api = ReturnType<typeof crearApp>;

let api: Api | undefined;

/** App Hono con la base abierta en el primer pedido, no al importar (asi `next build` no la toca). */
export function obtenerApi(): Api {
  api ??= crearApp(abrir(process.env.TURSO_DATABASE_URL ?? `file:${RUTA_BASE}`));
  return api;
}

/** Promos al momento del pedido; null si la base no se pudo leer. */
export async function obtenerDatos(): Promise<Datos | null> {
  try {
    const res = await obtenerApi().request("/api/promos");
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()) as Datos;
  } catch (e) {
    console.error("No se pudieron leer las promos", e);
    return null;
  }
}
