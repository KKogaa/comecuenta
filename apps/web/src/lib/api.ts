// Cliente de apps/api. Se llama desde el servidor de Next, asi que no llega al navegador.
// Si API_URL esta definida (ej. API standalone), consulta por HTTP; si no, invoca la app Hono en proceso.
import { obtenerApp } from "@comecuenta/api/web";
import type { Datos } from "@comecuenta/core/tipos";

/** Promos al momento del pedido; null si la API no responde. */
export async function obtenerDatos(): Promise<Datos | null> {
  const apiUrl = process.env.API_URL;
  try {
    const res = apiUrl
      ? await fetch(`${apiUrl}/api/promos`, { cache: "no-store" })
      : await obtenerApp().request("/api/promos");
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()) as Datos;
  } catch (e) {
    console.error(`No se pudo leer ${apiUrl ?? "API interna"}/api/promos`, e);
    return null;
  }
}
