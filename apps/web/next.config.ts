import type { NextConfig } from "next";
import { join } from "node:path";

// Rutas que abren data/promos.db: la pagina y los route handlers que montan la API. La base se abre con
// una ruta armada en runtime, asi que se incluye a mano para que viaje dentro de cada funcion de Vercel.
const rutasConBase = ["/", "/api/**", "/mcp"];

const nextConfig: NextConfig = {
  // Los paquetes compartidos se publican como TypeScript; Next los compila junto con la app.
  transpilePackages: ["@comecuenta/core", "@comecuenta/api"],
  // Monorepo: el trazado parte de la raiz para incluir data/ y el node_modules compartido.
  outputFileTracingRoot: join(__dirname, "..", ".."),
  outputFileTracingIncludes: Object.fromEntries(rutasConBase.map((ruta) => [ruta, ["../../data/promos.db"]])),
};

export default nextConfig;
