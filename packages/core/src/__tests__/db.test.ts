import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { abrir, guardarDatos, leerDatos } from "../db";
import type { Promo } from "../tipos";

const base: Promo = {
  id: "bcp-qore-1",
  banco: "BCP",
  programa: "QORE Cuenta Sueldo",
  nombre: "Pardos",
  descuento: "50% de dscto.",
  porcentaje: 50,
  ciudades: ["Lima", "Arequipa"],
  dias: [1, 2, 3],
  topeSoles: 100,
  nivelesQore: [3, 4, 5],
  requisito: "Sueldo en BCP",
  soloCredito: false,
  condiciones: "Lunes a miercoles.",
  vigenteHasta: "2026-12-31",
  url: "https://www.viabcp.com/x",
  imagen: null,
};

describe("db", () => {
  it("devuelve vacio si la base no tiene datos", async () => {
    expect(await leerDatos(abrir(":memory:"))).toEqual({ generado: "", promos: [] });
  });

  it("guarda y lee las promos sin perder tipos ni nulos", async () => {
    const db = abrir(":memory:");
    const sinListas: Promo = {
      ...base,
      id: "scotia-2",
      banco: "Scotiabank",
      porcentaje: null,
      ciudades: [],
      dias: null,
      topeSoles: null,
      nivelesQore: null,
      soloCredito: true,
      vigenteHasta: null,
      url: null,
    };
    const datos = { generado: "2026-10-11T11:00:00.000Z", promos: [base, sinListas] };
    await guardarDatos(datos, db);
    expect(await leerDatos(db)).toEqual(datos);
  });

  it("reemplaza la corrida anterior entera", async () => {
    const db = abrir(":memory:");
    await guardarDatos({ generado: "a", promos: [base, { ...base, id: "bcp-qore-2" }] }, db);
    await guardarDatos({ generado: "b", promos: [{ ...base, nombre: "Otro" }] }, db);
    const { generado, promos } = await leerDatos(db);
    expect(generado).toBe("b");
    expect(promos.map((p) => [p.id, p.nombre])).toEqual([["bcp-qore-1", "Otro"]]);
  });

  it("lee un archivo SQLite en un directorio de solo lectura", async () => {
    const carpeta = mkdtempSync(join(tmpdir(), "comecuenta-ro-"));
    const ruta = join(carpeta, "promos.db");
    const datos = { generado: "2026-12-07T04:00:00.000Z", promos: [base] };
    try {
      const dbEscritura = abrir(`file:${ruta}`);
      await guardarDatos(datos, dbEscritura);
      dbEscritura.close();

      chmodSync(ruta, 0o444);
      chmodSync(carpeta, 0o555);

      const dbLectura = abrir(`file:${ruta}`);
      try {
        expect(await leerDatos(dbLectura)).toEqual(datos);
      } finally {
        dbLectura.close();
      }
    } finally {
      chmodSync(carpeta, 0o755);
      chmodSync(ruta, 0o644);
      rmSync(carpeta, { recursive: true, force: true });
    }
  });
});
