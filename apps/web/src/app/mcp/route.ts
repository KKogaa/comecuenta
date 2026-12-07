// MCP de apps/api (Streamable HTTP, sin sesion) servido por Next en /mcp.
import { obtenerApi } from "@/lib/api";

const atender = (req: Request) => obtenerApi().fetch(req);

export { atender as DELETE, atender as GET, atender as POST };
