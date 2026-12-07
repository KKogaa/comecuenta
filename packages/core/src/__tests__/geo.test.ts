import { describe, expect, it } from "vitest";
import { distanciaKm, enlaceGoogleMaps, formatearDistancia, localesDePromos, promosCercanas } from "../geo";
import type { Local, Promo } from "../tipos";

const promo = (id: string, nombre: string): Promo => ({
  id, banco: "BCP", programa: "QORE Cuenta Sueldo", nombre, descuento: "", porcentaje: null, ciudades: [], dias: null,
  topeSoles: null, nivelesQore: null, requisito: "", soloCredito: false, condiciones: "", vigenteHasta: null,
  url: null, imagen: null,
});
const local = (promoId: string, lat: number, lng: number, placeId = `${lat},${lng}`): Local => ({
  promoId, nombre: promoId, direccion: "", lat, lng, placeId,
});

// Plaza Mayor de Lima y Miraflores (a unos 8,4 km en linea recta).
const lima = { lat: -12.0464, lng: -77.0428 };
const miraflores = { lat: -12.1211, lng: -77.0297 };

describe("distanciaKm", () => {
  it("da cero para el mismo punto y la distancia great-circle entre dos puntos", () => {
    expect(distanciaKm(lima, lima)).toBe(0);
    expect(distanciaKm(lima, miraflores)).toBeCloseTo(8.43, 1);
  });
});

describe("promosCercanas", () => {
  const promos = [promo("a", "Cerca"), promo("b", "Cadena"), promo("c", "Sin local")];
  const locales = [
    local("a", -12.05, -77.04),
    local("b", -20, -70),
    local("b", -12.12, -77.03),
  ];

  it("ordena por distancia al local mas cercano de cada promo y respeta el radio", () => {
    const r = promosCercanas(promos, locales, lima, 10);
    expect(r.map((c) => [c.promo.id, c.local.placeId])).toEqual([["a", "-12.05,-77.04"], ["b", "-12.12,-77.03"]]);
    expect(promosCercanas(promos, locales, lima, 1).map((c) => c.promo.id)).toEqual(["a"]);
  });

  it("omite las promos sin locales", () => {
    expect(promosCercanas(promos, locales, lima, 4000).map((c) => c.promo.id)).toEqual(["a", "b"]);
  });
});

describe("localesDePromos", () => {
  it("devuelve todos los locales de las promos dadas, ordenados por cercania cuando hay origen", () => {
    const locales = [local("a", -20, -70), local("a", -12.05, -77.04), local("zzz", 0, 0)];
    const r = localesDePromos([promo("a", "Cerca")], locales, lima);
    expect(r.map((l) => l.placeId)).toEqual(["-12.05,-77.04", "-20,-70"]);
    expect(r[0].distanciaKm).toBeLessThan(1);
    expect(localesDePromos([promo("a", "Cerca")], locales, null).map((l) => l.distanciaKm)).toEqual([null, null]);
    // Con radio quedan solo los locales dentro.
    expect(localesDePromos([promo("a", "Cerca")], locales, lima, 1).map((l) => l.placeId)).toEqual(["-12.05,-77.04"]);
    expect(localesDePromos([promo("a", "Cerca")], locales, null, 1).map((l) => l.distanciaKm)).toEqual([null, null]);
  });
});

describe("formatearDistancia", () => {
  it("usa metros por debajo de un km y un decimal en km con coma", () => {
    expect(formatearDistancia(0.85)).toBe("850 m");
    expect(formatearDistancia(2.34)).toBe("2,3 km");
  });
});

describe("enlaceGoogleMaps", () => {
  it("apunta a la coordenada exacta, sin llave", () => {
    expect(enlaceGoogleMaps(lima)).toBe("https://www.google.com/maps/search/?api=1&query=-12.0464,-77.0428");
  });
});
