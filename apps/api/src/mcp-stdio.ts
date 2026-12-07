// MCP por stdio para clientes locales, ej. `claude mcp add comecuenta -- npm run -s --prefix <repo> mcp`.
// El -s importa: sin el, npm imprime su encabezado en stdout y rompe el protocolo.
// No escribir a stdout: es el canal del protocolo.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { abrir, leerDatos } from "@comecuenta/core/db";
import { crearServidorMcp } from "./mcp";

const db = abrir();
await crearServidorMcp(() => leerDatos(db)).connect(new StdioServerTransport());
