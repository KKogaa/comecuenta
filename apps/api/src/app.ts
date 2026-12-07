// API HTTP: REST para la web y MCP (Streamable HTTP, sin sesion) en /mcp.
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { leerDatos, type Client } from "@comecuenta/core/db";
import { localesDe } from "@comecuenta/core/filtros";
import { Hono } from "hono";
import { crearServidorMcp } from "./mcp";

export function crearApp(db: Client): Hono {
  // Se lee la base en cada pedido: son unos cientos de filas y asi se ve al toque lo que escribe el scraper.
  const obtenerDatos = () => leerDatos(db);
  const app = new Hono();

  app.get("/api/salud", (c) => c.json({ ok: true }));

  app.get("/api/promos", async (c) => c.json(await obtenerDatos()));

  app.get("/api/promos/:id", async (c) => {
    const datos = await obtenerDatos();
    const promo = datos.promos.find((p) => p.id === c.req.param("id"));
    return promo ? c.json({ ...promo, locales: localesDe(datos.locales, promo.id) }) : c.json({ error: "No existe la promo" }, 404);
  });

  // Sin sesion: un servidor y un transporte nuevos por pedido, como recomienda el SDK.
  app.all("/mcp", async (c) => {
    const transporte = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await crearServidorMcp(obtenerDatos).connect(transporte);
    return transporte.handleRequest(c.req.raw);
  });

  return app;
}
