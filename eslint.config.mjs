import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // La app Next vive en apps/web; las reglas de Next se aplican a todo el monorepo.
  { settings: { next: { rootDir: "apps/web/" } } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next, en cualquier workspace:
    "**/.next/**",
    "**/out/**",
    "**/build/**",
    "**/next-env.d.ts",
    // Worker de MapLibre copiado tal cual desde node_modules a public/.
    "**/public/maplibre/**",
  ]),
]);

export default eslintConfig;
