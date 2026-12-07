import { describe, expect, it } from "vitest";
import { describirDias, diaEnLima, enlaceMapa, filtrar, FILTRO_INICIAL, hoyPrimero, type Filtro } from "../filtros";
import type { Promo } from "../tipos";

const promo = (p: Partial<Promo>): Promo => ({
  id: p.nombre ?? "x",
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

const base: Filtro = { ...FILTRO_INICIAL, dia: null };
const nombres = (ps: Promo[]) => ps.map((p) => p.nombre);

describe("filtrar", () => {
  const promos = [
    promo({ nombre: "Ache", porcentaje: 50, nivelesQore: [5], ciudades: ["Lima"] }),
    promo({ nombre: "Ámbar", porcentaje: 20, dias: [2], ciudades: ["Arequipa"] }),
    promo({ nombre: "Canasteria", banco: "Scotiabank", porcentaje: 10, soloCredito: true }),
    promo({ nombre: "Tambo", porcentaje: null }),
  ];

  it("ordena por porcentaje y oculta solo credito por defecto", () => {
    expect(nombres(filtrar(promos, base))).toEqual(["Ache", "Ámbar", "Tambo"]);
  });

  it("filtra por dia: las promos sin dias valen cualquier dia", () => {
    expect(nombres(filtrar(promos, { ...base, dia: 3 }))).toEqual(["Ache", "Tambo"]);
    expect(nombres(filtrar(promos, { ...base, dia: 2 }))).toEqual(["Ache", "Ámbar", "Tambo"]);
  });

  it("filtra por nivel QORE sin esconder promos que no son QORE", () => {
    expect(nombres(filtrar(promos, { ...base, nivelQore: 3 }))).toEqual(["Ámbar", "Tambo"]);
  });

  it("filtra por ciudad dejando las que no indican ciudad", () => {
    expect(nombres(filtrar(promos, { ...base, ciudad: "Lima" }))).toEqual(["Ache", "Tambo"]);
  });

  it("busca sin tildes", () => {
    expect(nombres(filtrar(promos, { ...base, texto: "ambar" }))).toEqual(["Ámbar"]);
  });

  it("minimo de porcentaje y banco", () => {
    expect(nombres(filtrar(promos, { ...base, minimoPorcentaje: 30 }))).toEqual(["Ache"]);
    expect(nombres(filtrar(promos, { ...base, banco: "Scotiabank", ocultarSoloCredito: false }))).toEqual([
      "Canasteria",
    ]);
  });
});

describe("describirDias", () => {
  it.each([
    [null, "Todos los días"],
    [[2], "Solo Mar"],
    [[1, 2, 3, 4, 5], "Lun a Vie"],
    [[1, 3, 5], "Lun, Mié, Vie"],
  ])("%j", (dias, esperado) => {
    expect(describirDias(dias)).toBe(esperado);
  });
});

describe("diaEnLima", () => {
  it("usa la hora de Lima, no UTC", () => {
    // 2026-10-11 02:00 UTC es sabado 10 a las 21:00 en Lima.
    expect(diaEnLima(new Date("2026-10-11T02:00:00Z"))).toBe(6);
  });
});

describe("enlaceMapa", () => {
  const consulta = (url: string) => new URL(url).searchParams.get("query");

  it("usa la unica ciudad de la promo", () => {
    expect(consulta(enlaceMapa({ nombre: "La Lucha", ciudades: ["Lima"] }))).toBe("La Lucha, Lima, Perú");
  });

  it("con varias ciudades usa la del filtro, o todo el Peru si no hay filtro", () => {
    const cadena = { nombre: "Burger King", ciudades: ["Arequipa", "Lima"] };
    expect(consulta(enlaceMapa(cadena, "Arequipa"))).toBe("Burger King, Arequipa, Perú");
    expect(consulta(enlaceMapa(cadena))).toBe("Burger King, Perú");
  });

  it("ignora un filtro de ciudad donde la promo no aplica", () => {
    expect(consulta(enlaceMapa({ nombre: "Ache", ciudades: ["Lima"] }, "Cusco"))).toBe("Ache, Lima, Perú");
  });

  it("codifica caracteres especiales", () => {
    expect(enlaceMapa({ nombre: "Pizza & Co", ciudades: [] })).toContain("Pizza%20%26%20Co");
  });
});

describe("hoyPrimero", () => {
  it("sube las que valen hoy sin cambiar el orden relativo del resto", () => {
    const promos = [promo({ id: "a", dias: [2] }), promo({ id: "b", dias: null }), promo({ id: "c", dias: [1] }), promo({ id: "d", dias: [1, 2] })];
    expect(hoyPrimero(promos, 2).map((p) => p.id)).toEqual(["a", "b", "d", "c"]);
    expect(hoyPrimero(promos, 6).map((p) => p.id)).toEqual(["b", "a", "c", "d"]);
  });

  it("sin el dia de hoy (HTML estatico) deja la lista igual", () => {
    const promos = [promo({ id: "a", dias: [2] }), promo({ id: "b", dias: [1] })];
    expect(hoyPrimero(promos, null)).toBe(promos);
  });
});
