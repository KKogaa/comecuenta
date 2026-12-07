// Forma comun de una promocion, venga del banco que venga.
// Lo escribe apps/scraper en data/promos.db (ver db.ts), lo sirve apps/api y lo muestra apps/web.

export type Banco = "BCP" | "Scotiabank";

export type Programa =
  | "QORE Cuenta Sueldo" // beneficios por nivel QORE, para quien recibe su sueldo en el BCP
  | "Tarjetas BCP" // promos de tarjeta que aceptan debito BCP
  | "Promociones Scotiabank" // feed publico de scotiabank.com.pe
  | "Scotiabank Beneficios"; // app Scotiabank Beneficios ("Quiero"): API del app + apps/scraper/manual.json

export interface Promo {
  id: string;
  banco: Banco;
  programa: Programa;
  nombre: string;
  /** Texto del banco tal cual, ej. "50% de dscto." o "S/29.90". */
  descuento: string;
  /** Porcentaje numerico si el descuento es un %; null si es precio fijo o promo. */
  porcentaje: number | null;
  /** Ciudades donde aplica; vacio = el banco no lo indica. */
  ciudades: string[];
  /** Dias validos, 0 = domingo ... 6 = sabado. null = todos los dias (el banco no restringe). */
  dias: number[] | null;
  /** Tope de descuento en soles, si el banco lo indica. */
  topeSoles: number | null;
  /** Niveles QORE que tienen el descuento (1..5); null si no aplica. */
  nivelesQore: number[] | null;
  /** Con que hay que pagar, en palabras. */
  requisito: string;
  /** Solo valido con tarjeta de credito: quien solo tiene la debito de su cuenta sueldo no califica. */
  soloCredito: boolean;
  condiciones: string;
  /** Ultimo dia valido (YYYY-MM-DD) o null si el banco no da fecha. */
  vigenteHasta: string | null;
  url: string | null;
  imagen: string | null;
}

/** Un local (sucursal) de una promo: coordenadas obtenidas con Google Places API (New). */
export interface Local {
  promoId: string;
  nombre: string;
  direccion: string;
  lat: number;
  lng: number;
  placeId: string;
}

export interface Datos {
  generado: string;
  promos: Promo[];
  locales?: Local[];
}
