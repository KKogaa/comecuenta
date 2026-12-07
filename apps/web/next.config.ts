import type { NextConfig } from "next";
import { join } from "node:path";

const nextConfig: NextConfig = {
  // Los paquetes internos se publican como TypeScript; Next los compila junto con la app.
  transpilePackages: ["@comecuenta/core", "@comecuenta/api"],
  // Traza desde la raiz del monorepo para empaquetar data/promos.db en las funciones serverless de Vercel.
  outputFileTracingRoot: join(import.meta.dirname, "..", ".."),
  outputFileTracingIncludes: {
    "/": ["../../data/promos.db"],
    "/mcp": ["../../data/promos.db"],
    "/api/\\[\\[\\.\\.\\.route\\]\\]": ["../../data/promos.db"],
  },
};

export default nextConfig;
