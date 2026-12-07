// Funciones puras para leer los textos libres de los bancos. Probadas en __tests__/parseo.test.ts.

const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const DIA = "(domingo|lunes|martes|miercoles|jueves|viernes|sabado)s?";

/** Minusculas, sin tildes y con espacios simples (incluye &nbsp;). */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// El grupo de DIA captura el nombre sin la "s" del plural ("sabados" -> "sabado").
const indiceDia = (nombre: string) => DIAS.indexOf(nombre);

function rango(desde: number, hasta: number): number[] {
  const dias: number[] = [];
  for (let d = desde; ; d = (d + 1) % 7) {
    dias.push(d);
    if (d === hasta) return dias;
  }
}

/**
 * Dias de la semana en que vale la promo, leidos de las condiciones.
 * Devuelve null cuando el texto no restringe dias (o dice "todos los dias").
 */
export function parseDias(texto: string): number[] | null {
  let t = normalizar(texto);

  // Fuera las fechas (01.10.2026) para que sus puntos no corten oraciones.
  t = t.replace(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/g, "fecha");

  const excluidos = new Set<number>();
  const exclusion = new RegExp(`(?:no (?:es )?(?:valido|aplica)|excepto|salvo)(?: (?:los|el|para))? ${DIA}(?:(?:,| y| ni) (?:los )?${DIA})*`, "g");
  t = t.replace(exclusion, (frase) => {
    for (const m of frase.matchAll(new RegExp(DIA, "g"))) excluidos.add(indiceDia(m[1]));
    return " ";
  });

  if (/todos los dias|lunes a domingo/.test(t) && excluidos.size === 0) return null;

  // Solo cuentan los dias de oraciones que afirman validez ("Valido de lunes a viernes").
  // "No valido para almuerzos del domingo" excluye un plato, no el dia.
  const incluidos = new Set<number>();
  const afirmativas = t
    .split(/[.\n|]/)
    .filter((o) => /valid|aplica|descuento|dscto/.test(o) && !/no (es )?(valid|aplica)/.test(o));
  for (let oracion of afirmativas) {
    oracion = oracion.replace(new RegExp(`${DIA} a ${DIA}`, "g"), (_f, a: string, b: string) => {
      for (const d of rango(indiceDia(a), indiceDia(b))) incluidos.add(d);
      return " ";
    });
    for (const m of oracion.matchAll(new RegExp(`\\b${DIA}\\b`, "g"))) incluidos.add(indiceDia(m[1]));
  }

  if (incluidos.size === 0 && excluidos.size === 0) return null;
  const base = incluidos.size ? [...incluidos] : [0, 1, 2, 3, 4, 5, 6];
  const dias = base.filter((d) => !excluidos.has(d)).sort((a, b) => a - b);
  return dias.length === 7 ? null : dias;
}

/** "50% de dscto." -> 50, "- 20%" -> 20, "S/29.90" -> null. */
export function parsePorcentaje(texto: string): number | null {
  const m = texto.match(/(\d{1,3})\s*%/);
  return m ? Number(m[1]) : null;
}

/** "Tope maximo de descuento: S/100", "descuento maximo de S/ 70.00", "Hasta S/100 dscto" -> el monto. */
export function parseTope(texto: string): number | null {
  const m = normalizar(texto).match(/(?:tope|maximo|hasta)[^.]{0,40}?s\/\s?(\d[\d,]*(?:\.\d+)?)/);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

/** "Nivel 2,Nivel 3" -> [2, 3]. */
export function parseNiveles(texto: string): number[] {
  return [...texto.matchAll(/nivel\s*(\d)/gi)].map((m) => Number(m[1])).sort((a, b) => a - b);
}

/** "2026-12-31 00:00:00" -> "2026-12-31"; vacio o invalido -> null. */
export function fechaISO(texto: string | undefined): string | null {
  const m = texto?.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/** Texto visible de un HTML, una linea por bloque. */
export function textoVisible(html: string): string[] {
  const sinCodigo = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ");
  const texto = sinCodigo
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ")
    .replace(/&(#\d+|[a-z]+);/gi, (e) => decodificarEntidad(e));
  return texto
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", iexcl: "¡", iquest: "¿",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ",
};

function decodificarEntidad(e: string): string {
  const cuerpo = e.slice(1, -1);
  if (cuerpo.startsWith("#")) return String.fromCodePoint(Number(cuerpo.slice(1)));
  return ENTIDADES[cuerpo] ?? e;
}

/** Condiciones legales de una ficha de promo: las lineas largas que hablan de validez, topes o descuentos. */
export function extraerCondiciones(html: string): string {
  const vistas = new Set<string>();
  return textoVisible(html)
    .filter((l) => l.length > 60)
    .filter((l) => /v[aá]lid|tope|descuento|dscto|aplica/i.test(l))
    .filter((l) => !/tasa de costo efectivo|visa-clasica|javascript| \| BCP| \| Cuenta Sueldo/i.test(l))
    // Aviso generico que repiten todas las fichas QORE.
    .filter((l) => !l.startsWith("Aplica únicamente para clientes que cuenten con el descuento activo"))
    .filter((l) => (vistas.has(l) ? false : (vistas.add(l), true)))
    .join("\n");
}
