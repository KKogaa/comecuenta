import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El paquete compartido se publica como TypeScript; Next lo compila junto con la app.
  transpilePackages: ["@comecuenta/core"],
};

export default nextConfig;
