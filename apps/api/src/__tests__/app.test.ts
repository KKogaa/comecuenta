import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { abrir, guardarDatos } from "@comecuenta/core/db";
import type { Datos, Promo } from "@comecuenta/core/tipos";
import { beforeAll, describe, expect, it } from "vitest";
import { crearApp } from "../app";

const promo = (p: Partial<Promo>): Promo => ({
  id: "x",
  banco: "BCP",
  programa: "QORE Cuenta Sueldo",
  nombre: "x",
  descuento: "",
  porcentaje: null,
  ciudades: [],
  dias: null,
  topeSoles: null,
  nivelesQore: null,
  requisito: "",
  soloCredito: false,
  condiciones: "",
  vigenteHasta: null,
  url: null,
  imagen: null,
  ...p,
});

const promos = [
  promo({ id: "bcp-qore-1", nombre: "Pardos", porcentaje: 50, ciudades: ["Lima"], dias: [2], condiciones: "Solo martes." }),
  promo({ id: "bcp-qore-2", nombre: "Ache", porcentaje: 30, ciudades: ["Arequipa"] }),
  promo({ id: "scotia-3", banco: "Scotiabank", nombre: "Tambo", porcentaje: 20, soloCredito: true }),
];

const db = abrir(":memory:");
const app = crearApp(db);

beforeAll(() => guardarDatos({ generado: "2026-10-11T11:00:00.000Z", promos }, db));

describe("REST", () => {
  it("devuelve todas las promos con la fecha de la corrida", async () => {
    const res = await app.request("/api/promos");
    expect(res.status).toBe(200);
    const datos = (await res.json()) as Datos;
    expect(datos.generado).toBe("2026-10-11T11:00:00.000Z");
    expect(datos.promos).toHaveLength(3);
  });

  it("devuelve una promo por id o 404", async () => {
    expect(await (await app.request("/api/promos/scotia-3")).json()).toMatchObject({ nombre: "Tambo" });
    expect((await app.request("/api/promos/no-existe")).status).toBe(404);
  });
});

describe("MCP", () => {
  // Cliente MCP real del SDK hablando con la app por Streamable HTTP, sin abrir un puerto.
  async function conectar() {
    const cliente = new Client({ name: "prueba", version: "0.0.0" });
    const transporte = new StreamableHTTPClientTransport(new URL("http://local/mcp"), {
      fetch: async (url, init) => app.request(String(url), init),
    });
    await cliente.connect(transporte);
    return cliente;
  }

  const texto = (r: Awaited<ReturnType<Client["callTool"]>>) =>
    JSON.parse((r.content as { type: string; text: string }[])[0].text);

  it("lista las herramientas", async () => {
    const { tools } = await (await conectar()).listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["buscar_promos", "listar_ciudades", "ver_promo"]);
  });

  it("busca con los mismos filtros que la web", async () => {
    const cliente = await conectar();
    const todas = texto(await cliente.callTool({ name: "buscar_promos", arguments: {} }));
    // Por defecto oculta las que exigen credito, como la web.
    expect(todas.promos.map((p: Promo) => p.nombre)).toEqual(["Pardos", "Ache"]);

    const miercoles = texto(await cliente.callTool({ name: "buscar_promos", arguments: { dia: "miercoles" } }));
    expect(miercoles.promos.map((p: Promo) => p.nombre)).toEqual(["Ache"]);

    const conCredito = texto(
      await cliente.callTool({ name: "buscar_promos", arguments: { incluirSoloCredito: true, limite: 1 } }),
    );
    expect(conCredito).toMatchObject({ total: 3, promos: [{ nombre: "Pardos", dias: "Solo Mar" }] });
  });

  it("muestra el detalle y avisa si el id no existe", async () => {
    const cliente = await conectar();
    const detalle = await cliente.callTool({ name: "ver_promo", arguments: { id: "bcp-qore-1" } });
    expect(texto(detalle)).toMatchObject({ condiciones: "Solo martes.", diasTexto: "Solo Mar" });
    expect((await cliente.callTool({ name: "ver_promo", arguments: { id: "nada" } })).isError).toBe(true);
  });

  it("lista ciudades", async () => {
    const r = texto(await (await conectar()).callTool({ name: "listar_ciudades", arguments: {} }));
    expect(r.ciudades).toEqual(["Arequipa", "Lima"]);
  });
});
