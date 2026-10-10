import { describe, expect, it } from "vitest";
import { extraerCondiciones, fechaISO, parseDias, parseNiveles, parsePorcentaje, parseTope } from "../parseo";

describe("parseDias", () => {
  it("sin mencion de dias es todos los dias", () => {
    expect(parseDias("Válido para uso ilimitado desde el 01/10/2026 hasta el 31/12/2026.")).toBeNull();
  });

  it("todos los dias", () => {
    expect(parseDias("Válido todos los días, incluidos feriados.")).toBeNull();
  });

  it("rango con exclusion", () => {
    expect(
      parseDias("Válido de lunes a sábado durante el horario de atención. No válido los domingos ni feriados."),
    ).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("dia suelto en plural", () => {
    expect(parseDias("recibe 15% de descuento los martes pagando con tu Tarjeta")).toEqual([2]);
  });

  it("lista de dias", () => {
    expect(parseDias("Válido lunes, miércoles y viernes.")).toEqual([1, 3, 5]);
  });

  it("rango de lunes a jueves", () => {
    expect(parseDias("Aplica de lunes a jueves en salón.")).toEqual([1, 2, 3, 4]);
  });

  it("rango que cruza el domingo", () => {
    expect(parseDias("Válido de viernes a domingo.")).toEqual([0, 5, 6]);
  });

  it("solo exclusion", () => {
    expect(parseDias("No aplica sábados ni domingos.")).toEqual([1, 2, 3, 4, 5]);
  });

  it("lunes a domingo es todos", () => {
    expect(parseDias("Válido de lunes a domingo.")).toBeNull();
  });

  it("un plato excluido que menciona un dia no restringe dias", () => {
    expect(
      parseDias("No válido para almuerzos ejecutivos, ni almuerzos especiales criollos del domingo."),
    ).toBeNull();
    expect(
      parseDias("El descuento no es válido para delivery, Carta de Almuerzos Piccolina de lunes a viernes, ni postres."),
    ).toBeNull();
  });

  it("solo martes, con fechas con puntos en la misma oracion", () => {
    expect(
      parseDias("Martes Sin Límite. Válido únicamente los Martes dentro de la vigencia del 01.10.2026 hasta el 31.12.2026."),
    ).toEqual([2]);
  });
});

describe("parsePorcentaje", () => {
  it.each([
    ["50% de dscto.", 50],
    ["- 20%", 20],
    ["-25%", 25],
    ["S/29.90", null],
    ["PROMO", null],
    ["Descorche Gratis", null],
  ])("%s", (texto, esperado) => {
    expect(parsePorcentaje(texto)).toBe(esperado);
  });
});

describe("parseTope", () => {
  it("lee el tope en soles", () => {
    expect(parseTope("20% de descuento. Tope máximo de descuento: S/100 por transacción.")).toBe(100);
    expect(parseTope("con un tope de S/ 1,200.50 por mes")).toBe(1200.5);
    expect(parseTope("Válido para un descuento máximo de S/100 por cuenta y/o mesa.")).toBe(100);
    expect(parseTope("Descuento máximo de S/ 70.00 por mesa.")).toBe(70);
    expect(parseTope("Hasta S/100 dscto en vinos y espumantes")).toBe(100);
  });

  it("un precio con descuento no es tope", () => {
    expect(parseTope("Precio con descuento S/19. Válido hasta el 31/12/2026.")).toBeNull();
  });

  it("sin tope", () => {
    expect(parseTope("Sin tope máximo de descuento.")).toBeNull();
  });
});

describe("parseNiveles", () => {
  it("lee niveles QORE", () => {
    expect(parseNiveles("Nivel 3,Nivel 4")).toEqual([3, 4]);
    expect(parseNiveles("")).toEqual([]);
  });
});

describe("fechaISO", () => {
  it("recorta la hora", () => {
    expect(fechaISO("2026-12-31 00:00:00")).toBe("2026-12-31");
    expect(fechaISO("")).toBeNull();
    expect(fechaISO(undefined)).toBeNull();
  });
});

describe("extraerCondiciones", () => {
  it("se queda con las lineas legales y quita duplicados y ruido", () => {
    const legal =
      "20% de descuento en toda la carta. Tope máximo de descuento: S/100 por transacción. Válido de lunes a sábado.";
    const html = `
      <script>var x = "Válido para todo el que lea esto en un script largo de mas de sesenta caracteres";</script>
      <h1>Palais Rooftop</h1>
      <p>${legal}</p>
      <p>${legal}</p>
      <p>visa-clasica,visa-oro,debito-visa-oro-bcp y mas codigos de tarjeta que no son condiciones validas</p>
      <p>Acerca&nbsp;de nosotros</p>`;
    expect(extraerCondiciones(html)).toBe(legal);
  });
});
