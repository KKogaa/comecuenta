// El worker de MapLibre se sirve desde public/ (vease README). Si se desincroniza de la libreria
// instalada, el mapa deja de funcionar en produccion.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = join(import.meta.dirname, "..", "..", "..", "..");

describe("worker de maplibre", () => {
  it("la copia en public/ es identica a la de maplibre-gl instalado", () => {
    const original = readFileSync(join(raiz, "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs"), "utf8");
    const copia = readFileSync(join(raiz, "apps", "web", "public", "maplibre", "maplibre-gl-worker.mjs"), "utf8");
    expect(copia).toBe(original);
  });
});
