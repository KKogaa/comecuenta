// Pruebas del geocodificador de locales: todo con fetch simulado, cero llamadas reales a OSM.
import { describe, expect, it } from "vitest";
import type { Promo } from "@comecuenta/core/tipos";
import { configGeo } from "../config";
import {
  calzaNombre,
  consultaNominatim,
  consultaOverpass,
  elementosALocales,
  escaparRegex,
  geocodificar,
  resultadoALocal,
  type ElementoOsm,
  type Pedir,
  type ResultadoNominatim,
} from "../geocod";

const promo = (id: string, nombre: string, ciudades: string[] = []): Promo =>
  ({ id, banco: "BCP", programa: "QORE Cuenta Sueldo", nombre, descuento: "50%", porcentaje: 50, ciudades,
     dias: null, topeSoles: null, nivelesQore: null, requisito: "", soloCredito: false, condiciones: "",
     vigenteHasta: null, url: null, imagen: null });

const elemento = (type: ElementoOsm["type"], id: number, nombre: string): ElementoOsm => ({
  type,
  id,
  lat: -12.1,
  lon: -77.0,
  tags: { name: nombre, amenity: "restaurant", "addr:street": "Av. Larco", "addr:city": "Lima" },
});

const nominatim = (nombre: string, osmType = "node", osmId = 9): ResultadoNominatim => ({
  lat: "-12.05",
  lon: "-77.04",
  display_name: `${nombre}, Av. Arequipa 200, Lima`,
  osm_type: osmType,
  osm_id: osmId,
  name: nombre,
});

describe("calzaNombre", () => {
  it("acepta el mismo nombre con extras", () => {
    expect(calzaNombre("Pardos Chicken", "Pardos Chicken - Miraflores")).toBe(true);
  });

  it("descarta un lugar de otro restaurante", () => {
    expect(calzaNombre("Pardos Chicken", "KFC Miraflores")).toBe(false);
  });

  it("ignora razones sociales y tildes", () => {
    expect(calzaNombre("Café Aroma EIRL", "Cafe Aroma")).toBe(true);
  });
});

describe("consultaOverpass", () => {
  it("busca por nombre y marca de cada promo del lote en restaurantes de Peru", () => {
    const q = consultaOverpass(["Norky's", "La Lucha"]);
    expect(q).toContain('nwr["name"~"Norky\'s",i]["amenity"~"^(restaurant|fast_food|cafe|bar)$"]');
    expect(q).toContain('nwr["brand"~"La Lucha",i]');
    expect(q).toContain('area["ISO3166-1"="PE"]');
    // Dos promos -> cuatro filtros (nombre y marca por cada una).
    expect(q.match(/nwr\[/g)?.length).toBe(4);
  });

  it("escapa los caracteres especiales de regex", () => {
    expect(escaparRegex("La (P).*")).toBe("La \\(P\\)\\.\\*");
  });
});

describe("elementosALocales", () => {
  it("convierte elementos validos (con centro para ways) y descarta los que no calzan", () => {
    const way: ElementoOsm = { type: "way", id: 5, center: { lat: -12.2, lng: -77.1 }, tags: { name: "La Lucha San Isidro" } };
    const locales = elementosALocales("p1", "La Lucha", [
      elemento("node", 1, "La Lucha - Miraflores"),
      { type: "node", id: 2, lat: -12.1, lon: -77.0, tags: { name: "Comida Distinta" } },
      way,
    ]);
    expect(locales.map((l) => l.placeId)).toEqual(["node/1", "way/5"]);
    expect(locales[0]).toMatchObject({
      promoId: "p1",
      nombre: "La Lucha - Miraflores",
      direccion: "Av. Larco, Lima",
      lat: -12.1,
      lng: -77.0,
    });
    expect(locales[1]).toMatchObject({ nombre: "La Lucha San Isidro", direccion: "", lat: -12.2, lng: -77.1 });
  });
});

describe("resultadoALocal", () => {
  it("convierte un resultado que calza y descarta uno de otro negocio", () => {
    expect(resultadoALocal("p1", "La Lucha", nominatim("La Lucha"))).toMatchObject({
      promoId: "p1",
      nombre: "La Lucha",
      placeId: "node/9",
      lat: -12.05,
      lng: -77.04,
    });
    expect(resultadoALocal("p1", "La Lucha", nominatim("El Restaurante De Juan"))).toBeNull();
  });
});

describe("consultaNominatim", () => {
  it("une nombre, ciudad y Peru", () => {
    expect(consultaNominatim("La Lucha", "Lima")).toBe(
      "https://nominatim.openstreetmap.org/search?q=La%20Lucha%2C%20Lima%2C%20Per%C3%BA&format=jsonv2&limit=1&addressdetails=0",
    );
    expect(consultaNominatim("Norky's", "")).toContain("q=Norky's%2C%20Per%C3%BA");
  });
});

describe("geocodificar", () => {
  it("usa Overpass, cachea promos ya geocodificadas y registra los pedidos", async () => {
    const urls: string[] = [];
    const pedir: Pedir = async (url, opciones) => {
      urls.push(opciones.metodo === "POST" ? "overpass" : url.split("?")[0]);
      return { ok: true, status: 200, cuerpo: JSON.stringify({ elements: [elemento("node", 1, "La Lucha")] }) };
    };
    const cacheado = { promoId: "vieja", nombre: "Norky's", direccion: "", lat: 1, lng: 2, placeId: "node/8" };
    const r = await geocodificar(
      [promo("nueva", "La Lucha"), promo("vieja", "Norky's")],
      [cacheado],
      { pedir },
    );
    // Solo busca la promo nueva; la vieja sale del cache y no genera pedidos.
    expect(urls).toEqual(["overpass"]);
    expect(r.pedidosOverpass).toBe(1);
    expect(r.pedidosNominatim).toBe(0);
    expect(r.locales).toEqual([cacheado, expect.objectContaining({ promoId: "nueva", placeId: "node/1" })]);
    expect(r.promosSinLocal).toBe(0);
  });

  it("cae a Nominatim cuando Overpass no trae calces, con la ciudad si es unica", async () => {
    const consultasNominatim: string[] = [];
    const pedir: Pedir = async (url, opciones) => {
      if (opciones.metodo === "POST") return { ok: true, status: 200, cuerpo: '{"elements":[]}' };
      consultasNominatim.push(url);
      return { ok: true, status: 200, cuerpo: JSON.stringify([nominatim("La Lucha")]) };
    };
    const r = await geocodificar([promo("p", "La Lucha", ["Lima"])], [], { pedir });
    expect(r.pedidosOverpass).toBe(1);
    expect(r.pedidosNominatim).toBe(1);
    expect(consultasNominatim[0]).toContain("q=La%20Lucha%2C%20Lima%2C%20Per%C3%BA");
    expect(r.locales).toHaveLength(1);
    expect(r.promosSinLocal).toBe(0);
  });

  it("sin calce en ningun lado la promo queda sin locales y no reintenta", async () => {
    const pedidos: string[] = [];
    const pedir: Pedir = async (_url, opciones) => {
      pedidos.push(opciones.metodo === "POST" ? "overpass" : "nominatim");
      return { ok: true, status: 200, cuerpo: opciones.metodo === "POST" ? '{"elements":[]}' : "[]" };
    };
    const r = await geocodificar([promo("p", "Negocio Desconocido", ["Lima"])], [], { pedir });
    expect(pedidos).toEqual(["overpass", "nominatim"]);
    expect(r.locales).toEqual([]);
    expect(r.promosSinLocal).toBe(1);
  });

  it("salta las promos marcadas como fallo reciente y solo marca fallo cuando los servicios respondieron", async () => {
    const pedir: Pedir = async (_url, opciones) => {
      if (opciones.metodo === "POST") return { ok: true, status: 200, cuerpo: '{"elements":[]}' };
      return { ok: true, status: 200, cuerpo: "[]" };
    };
    const r = await geocodificar(
      [promo("nueva", "Negocio X"), promo("saltada", "Negocio Y")],
      [],
      { pedir, saltar: new Set(["saltada"]) },
    );
    // La saltada no genera pedidos; la nueva se intenta y se marca como fallo (respondieron vacio).
    expect(r.pedidosNominatim).toBe(1);
    expect(r.fallaron).toEqual(["nueva"]);
    expect(r.promosSinLocal).toBe(2);
  });

  it("cuando Overpass no responde no se marca el fallo (se reintenta manana)", async () => {
    const pedir: Pedir = async (_url, opciones) => {
      if (opciones.metodo === "POST") return { ok: false, status: 502, cuerpo: "" };
      return { ok: true, status: 200, cuerpo: "[]" };
    };
    const r = await geocodificar([promo("p", "La Lucha")], [], { pedir });
    expect(r.fallaron).toEqual([]);
    expect(r.promosSinLocal).toBe(1);
  });

  it("un pedido que falla prueba cada mirror una vez y deja a la promo sin locales, sin reintentos", async () => {
    let pedidos = 0;
    const pedir: Pedir = async () => {
      pedidos++;
      return { ok: false, status: 502, cuerpo: "" };
    };
    const r = await geocodificar([promo("p", "La Lucha")], [], { pedir });
    // Un intento por mirror de Overpass y uno de Nominatim, sin reintentos.
    expect(pedidos).toBe(4);
    expect(r.locales).toEqual([]);
    expect(r.promosSinLocal).toBe(1);
  });

  it("al agotarse el presupuesto se detiene, conserva los locales anteriores y no marca fallos", async () => {
    // Un servicio que acepta la conexion y nunca responde: solo termina cuando se cancela el pedido.
    const pedidos: string[] = [];
    const colgado: Pedir = (url, opciones) => {
      pedidos.push(opciones.metodo === "POST" ? "overpass" : url.split("?")[0]);
      return new Promise((_resolver, rechazar) => {
        // Como fetch: una senal ya vencida rechaza de inmediato.
        if (opciones.senal?.aborted) rechazar(new Error("cancelado"));
        else opciones.senal?.addEventListener("abort", () => rechazar(new Error("cancelado")));
      });
    };
    const cacheado = { promoId: "vieja", nombre: "Norky's", direccion: "", lat: 1, lng: 2, placeId: "node/8" };
    const inicio = Date.now();
    const r = await geocodificar(
      [promo("a", "La Lucha"), promo("b", "Pardos Chicken"), promo("c", "KFC"), promo("vieja", "Norky's")],
      [cacheado],
      { pedir: colgado, config: { ...configGeo, presupuestoMs: 200, lote: 1 } },
    );
    expect(Date.now() - inicio).toBeLessThan(2000);
    expect(r.agotado).toBe(true);
    expect(r.locales).toEqual([cacheado]);
    expect(r.fallaron).toEqual([]);
    // Solo se emitió un lote (con sus espejos): los dos lotes siguientes nunca se pidieron.
    expect(pedidos.filter((p) => p === "overpass")).toHaveLength(3);
    expect(r.pedidosOverpass).toBe(0);
  });

  it("una respuesta de Overpass truncada cuenta como fallo y no marca la promo", async () => {
    const config = { ...configGeo, limiteOverpass: 2, overpassUrls: ["https://a", "https://b"] };
    const pedidos: string[] = [];
    const pedir: Pedir = async (url, opciones) => {
      if (opciones.metodo !== "POST") return { ok: true, status: 200, cuerpo: "[]" };
      pedidos.push(url);
      const elements = [elemento("node", 1, "La Lucha"), elemento("node", 2, "Otro"), elemento("node", 3, "Otro")];
      return { ok: true, status: 200, cuerpo: JSON.stringify({ elements }) };
    };
    const r = await geocodificar([promo("p", "La Lucha", ["Lima"])], [], { pedir, config });
    // Cada espejo vino truncado (al tope): no se usan esos datos ni se marca el fallo.
    expect(pedidos).toEqual(["https://a", "https://b"]);
    expect(r.locales).toEqual([]);
    expect(r.fallaron).toEqual([]);
    expect(r.errores).toEqual(["https://b: respuesta truncada en 2 elementos"]);
  });

  it("pausa entre lotes Overpass el tiempo configurado", async () => {
    let lotes = 0;
    const pedir: Pedir = async (_url, opciones) => {
      if (opciones.metodo === "POST") lotes++;
      return { ok: true, status: 200, cuerpo: opciones.metodo === "POST" ? '{"elements":[]}' : "[]" };
    };
    const inicio = Date.now();
    await geocodificar([promo("a", "Negocio X"), promo("b", "Negocio Y")], [], {
      pedir,
      config: { ...configGeo, lote: 1, pausaMs: 150 },
    });
    expect(lotes).toBe(2);
    expect(Date.now() - inicio).toBeGreaterThanOrEqual(150);
  });

  it("una respuesta de Nominatim que no es lista cuenta como servicio caido y no se marca el fallo", async () => {
    const pedir: Pedir = async (_url, opciones) => ({
      ok: true,
      status: 200,
      cuerpo: opciones.metodo === "POST" ? '{"elements":[]}' : '{"error":"rate limited"}',
    });
    const r = await geocodificar([promo("p", "La Lucha", ["Lima"])], [], { pedir });
    expect(r.fallaron).toEqual([]);
    expect(r.locales).toEqual([]);
    expect(r.promosSinLocal).toBe(1);
  });
});
