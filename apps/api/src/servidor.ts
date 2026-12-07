// Arranca la API: `npm run dev` (con recarga) o `npm start`. Puerto en PORT, 8787 por defecto.
import { serve } from "@hono/node-server";
import { abrir } from "@comecuenta/core/db";
import { crearApp } from "./app";

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: crearApp(abrir()).fetch, port }, () => {
  console.log(`API en http://localhost:${port} (REST en /api, MCP en /mcp)`);
});
