// Filtrado y orden de promos. Puro para poder probarlo; lo usa el buscador en el cliente.
import type { Banco, Promo } from "./tipos";

export const NOMBRES_DIA = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export interface Filtro {
  texto: string;
  banco: Banco | "todos";
  /** Dia de la semana (0-6) o null = cualquier dia. */
  dia: number | null;
  ciudad: string | "todas";
  /** Nivel QORE del usuario; null = mostrar todos los niveles. */
  nivelQore: number | null;
  minimoPorcentaje: number;
  ocultarSoloCredito: boolean;
}

export const FILTRO_INICIAL: Omit<Filtro, "dia"> = {
  texto: "",
  banco: "todos",
  ciudad: "todas",
  nivelQore: null,
  minimoPorcentaje: 0,
  ocultarSoloCredito: true,
};

/** Dia de la semana actual en Lima (0 = domingo). */
export function diaEnLima(fecha = new Date()): number {
  const corto = fecha.toLocaleDateString("en-US", { timeZone: "America/Lima", weekday: "short" });
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(corto);
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filtrar(promos: Promo[], f: Filtro): Promo[] {
  const texto = sinTildes(f.texto.trim());
  return promos
    .filter((p) => !texto || sinTildes(p.nombre).includes(texto))
    .filter((p) => f.banco === "todos" || p.banco === f.banco)
    .filter((p) => f.dia === null || p.dias === null || p.dias.includes(f.dia))
    .filter((p) => f.ciudad === "todas" || p.ciudades.length === 0 || p.ciudades.includes(f.ciudad))
    .filter((p) => f.nivelQore === null || !p.nivelesQore?.length || p.nivelesQore.includes(f.nivelQore))
    .filter((p) => f.minimoPorcentaje === 0 || (p.porcentaje ?? 0) >= f.minimoPorcentaje)
    .filter((p) => !f.ocultarSoloCredito || !p.soloCredito)
    .sort((a, b) => (b.porcentaje ?? 0) - (a.porcentaje ?? 0) || a.nombre.localeCompare(b.nombre, "es"));
}

/** [1,2,3,4,5] -> "Lun a Vie", [2] -> "Solo Mar", null -> "Todos los días". */
export function describirDias(dias: number[] | null): string {
  if (!dias) return "Todos los días";
  if (dias.length === 1) return `Solo ${NOMBRES_DIA[dias[0]]}`;
  const consecutivos = dias.every((d, i) => i === 0 || d === dias[i - 1] + 1);
  if (consecutivos) return `${NOMBRES_DIA[dias[0]]} a ${NOMBRES_DIA[dias[dias.length - 1]]}`;
  return dias.map((d) => NOMBRES_DIA[d]).join(", ");
}

export function ciudadesDe(promos: Promo[]): string[] {
  return [...new Set(promos.flatMap((p) => p.ciudades))].sort((a, b) => a.localeCompare(b, "es"));
}
