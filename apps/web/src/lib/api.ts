// Cliente de apps/api. Se llama desde el servidor de Next, asi que la URL no llega al navegador.
import type { Datos } from "@comecuenta/core/tipos";

const API_URL = process.env.API_URL ?? "http://localhost:8787";

/** Promos al momento del pedido; null si la API no responde. */
export async function obtenerDatos(): Promise<Datos | null> {
  try {
    const res = await fetch(`${API_URL}/api/promos`, { cache: "no-store" });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()) as Datos;
  } catch (e) {
    console.error(`No se pudo leer ${API_URL}/api/promos`, e);
    return null;
  }
}
