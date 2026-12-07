// Pruebas de la fuente Scotiabank Beneficios con la API simulada (sin red).
import { describe, expect, it } from "vitest";
import type { Promo } from "@comecuenta/core/tipos";
import { promoTicket, scotiaApp, type Json, type OpcionesJson, type TicketScotia } from "../scotia-app";

const comercio = (id: string, nombre: string, oferta = "30% Dscto.") => ({
  idBeneficio: id,
  nombreComercio: nombre,
  ofertaLiteralDisponible: oferta,
  categoriaComercio: "RESTAURANTES",
  tipoComercio: "COMIDA RAPIDA",
  imagenBeneficio: "",
  imagenComercio: "",
});

const ticket: TicketScotia = {
  grupoDescuento: "04",
  campana: "000270",
  codigoTicket: "3101001",
  porcentajeCupon: 80.0,
  maxConsumo: 3,
};

/** API simulada: login, respuesta base con tickets y una respuesta distinta por ticket. */
function apiSimulada(override?: Record<string, { comercios: unknown[] }>) {
  const llamadas: { url: string; token?: string }[] = [];
  const json: Json = async <T,>(url: string, opciones?: OpcionesJson): Promise<T> => {
    llamadas.push({ url, token: opciones?.token });
    if (url.endsWith("auth/login")) return { response: true, token: "jwt" } as T;
    if (url.endsWith("api/logout")) return { response: true } as T;
    if (url.includes("grupoDescuento=00")) {
      return {
        response: true,
        comercios: { comercioOptimizado: [comercio("1", "PARDOS"), comercio("2", "NORKYS")] },
        tickets: {
          ticketOptimizado: [
            ticket,
            { ...ticket, grupoDescuento: "05", porcentajeCupon: 60.0, maxConsumo: 2 },
          ],
        },
      } as T;
    }
    const grupo = url.match(/grupoDescuento=(\d+)/)?.[1] ?? "";
    const cuerpo =
      override?.[grupo] ?? (grupo === "04" ? { comercios: [comercio("3", "BEMBOS", "80% Dscto")] } : { comercios: [comercio("4", "KFC", "60% Dscto")] });
    return { response: true, comercios: { comercioOptimizado: cuerpo.comercios } } as T;
  };
  return { json, llamadas };
}

describe("scotiaApp", () => {
  it("trae los comercios base y uno por cada ticket, con los parametros del ticket", async () => {
    const { json, llamadas } = apiSimulada();
    const promos = await scotiaApp(json, "12345678");

    expect(promos.map((p) => p.id)).toEqual([
      "scotia-app-1",
      "scotia-app-2",
      "scotia-app-3-t04",
      "scotia-app-4-t05",
    ]);

    // Una llamada por ticket con sus parametros exactos, en la misma sesion y antes del logout.
    const conToken = llamadas.filter((l) => l.token === "jwt" && !l.url.includes("logout"));
    expect(conToken.map((l) => l.url)).toEqual([
      expect.stringContaining("grupoDescuento=00&idCampana=0000&codigoTicket=00"),
      expect.stringContaining("grupoDescuento=04&idCampana=000270&codigoTicket=3101001"),
      expect.stringContaining("grupoDescuento=05&idCampana=000270&codigoTicket=3101001"),
    ]);
    expect(llamadas.at(-1)?.url).toContain("api/logout");

    const [base, , cupon80, cupon60] = promos;
    expect(base).toMatchObject({ descuento: "30% Dscto.", porcentaje: 30 });
    expect(cupon80).toMatchObject({
      nombre: "Bembos",
      descuento: "80% Dscto.",
      porcentaje: 80,
      condiciones: "Cupón de 80%: hasta 3 usos, ver app Scotiabank Beneficios",
    });
    expect(cupon60).toMatchObject({ descuento: "60% Dscto.", porcentaje: 60 });
  });

  it("no guardan datos por usuario y si un ticket falla se omite sin romper la corrida", async () => {
    const { json } = apiSimulada({ "04": { comercios: [] } });
    // Hacemos fallar el ticket 05 (la segunda pasada).
    const jsonFalla: Json = async (url, opciones) =>
      url.includes("grupoDescuento=05") ? Promise.reject(new Error("500")) : json<never>(url, opciones);
    const promos = await scotiaApp(jsonFalla, "12345678");
    // Base + ticket 04 (vacio, sin comercios); el 05 fallo y se omite.
    expect(promos.map((p) => p.id)).toEqual(["scotia-app-1", "scotia-app-2"]);
    // Ninguna promo lleva consumo ni bloqueo del usuario.
    for (const p of promos) expect(JSON.stringify(p)).not.toMatch(/consumido|bloqueado/i);
  });

  it("sin DNI falla antes de llamar a la API", async () => {
    const json: Json = async () => {
      throw new Error("no deberia llamarse");
    };
    await expect(scotiaApp(json, undefined)).rejects.toThrow("SCOTIA_DNI");
  });
});

describe("promoTicket", () => {
  it("usa el descuento y usos del cupon, no el texto del comercio", () => {
    const p: Promo = promoTicket(comercio("9", "LA LUCHA", "Promoción"), ticket);
    expect(p).toMatchObject({
      id: "scotia-app-9-t04",
      descuento: "80% Dscto.",
      porcentaje: 80,
      condiciones: "Cupón de 80%: hasta 3 usos, ver app Scotiabank Beneficios",
    });
  });
});
