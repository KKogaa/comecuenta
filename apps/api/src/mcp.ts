// Servidor MCP: deja que un asistente (Claude, etc.) busque promos con las mismas reglas que la web.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ciudadesDe, describirDias, diaEnLima, filtrar, FILTRO_INICIAL } from "@comecuenta/core/filtros";
import type { Datos, Promo } from "@comecuenta/core/tipos";
import { z } from "zod";

const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"] as const;

/** Lo justo para elegir; el detalle completo (condiciones) sale de ver_promo. */
const resumen = (p: Promo) => ({
  id: p.id,
  nombre: p.nombre,
  banco: p.banco,
  programa: p.programa,
  descuento: p.descuento,
  ciudades: p.ciudades,
  dias: describirDias(p.dias),
  topeSoles: p.topeSoles,
  nivelesQore: p.nivelesQore,
  soloCredito: p.soloCredito,
  vigenteHasta: p.vigenteHasta,
});

const json = (valor: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(valor, null, 1) }] });

export function crearServidorMcp(obtenerDatos: () => Promise<Datos>): McpServer {
  const servidor = new McpServer({ name: "comecuenta", version: "0.1.0" });
  const soloLectura = { readOnlyHint: true, openWorldHint: false };

  servidor.registerTool(
    "buscar_promos",
    {
      title: "Buscar promos de restaurantes",
      description:
        "Busca restaurantes en Peru con descuento para cuenta sueldo BCP (QORE) o Scotiabank. " +
        "Ordena por mayor descuento. Usa ver_promo para leer las condiciones completas.",
      inputSchema: {
        texto: z.string().optional().describe("Parte del nombre del restaurante"),
        banco: z.enum(["BCP", "Scotiabank"]).optional(),
        dia: z
          .enum(["hoy", "cualquiera", ...DIAS])
          .default("cualquiera")
          .describe("Dia en que se quiere usar el descuento ('hoy' = hoy en Lima)"),
        ciudad: z.string().optional().describe("Ciudad, ej. 'Lima'. Ver listar_ciudades"),
        nivelQore: z.number().int().min(1).max(5).optional().describe("Nivel QORE del usuario BCP"),
        descuentoMinimo: z.number().min(0).max(100).default(0).describe("Porcentaje minimo"),
        incluirSoloCredito: z.boolean().default(false).describe("Incluir promos que exigen tarjeta de credito"),
        limite: z.number().int().min(1).max(100).default(20),
      },
      annotations: soloLectura,
    },
    async (a) => {
      const { promos } = await obtenerDatos();
      const dia = a.dia === "hoy" ? diaEnLima() : a.dia === "cualquiera" ? null : DIAS.indexOf(a.dia);
      const encontradas = filtrar(promos, {
        ...FILTRO_INICIAL,
        texto: a.texto ?? "",
        banco: a.banco ?? "todos",
        dia,
        ciudad: a.ciudad ?? "todas",
        nivelQore: a.nivelQore ?? null,
        minimoPorcentaje: a.descuentoMinimo,
        ocultarSoloCredito: !a.incluirSoloCredito,
      });
      return json({ total: encontradas.length, promos: encontradas.slice(0, a.limite).map(resumen) });
    },
  );

  servidor.registerTool(
    "ver_promo",
    {
      title: "Ver detalle de una promo",
      description: "Detalle completo de una promo por id, con condiciones, requisito y enlace al banco.",
      inputSchema: { id: z.string().describe("id devuelto por buscar_promos") },
      annotations: soloLectura,
    },
    async ({ id }) => {
      const promo = (await obtenerDatos()).promos.find((p) => p.id === id);
      if (!promo) return { ...json({ error: `No existe la promo ${id}` }), isError: true };
      return json({ ...promo, diasTexto: describirDias(promo.dias) });
    },
  );

  servidor.registerTool(
    "listar_ciudades",
    {
      title: "Listar ciudades",
      description: "Ciudades con al menos una promo, para usar en buscar_promos.",
      annotations: soloLectura,
    },
    async () => {
      const { generado, promos } = await obtenerDatos();
      return json({ generado, ciudades: ciudadesDe(promos) });
    },
  );

  return servidor;
}
