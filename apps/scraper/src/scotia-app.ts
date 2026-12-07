// Fuente Scotiabank Beneficios (app "Quiero"): login por DNI, comercios base y, por cada ticket de
// descuento, otra pasada de listarBeneficios con los parametros del ticket (los cupones de 60%/80%
// no salen en la llamada base). La logica vive aqui para poder probarla con la API simulada.
import { parsePorcentaje } from "@comecuenta/core/parseo";
import type { Promo } from "@comecuenta/core/tipos";

// API privada del app Scotiabank Beneficios ("Quiero"), ver scotia-re/NOTAS-API.md.
const SCOTIA_WS = "https://beneficios.scotiabank.com.pe/quieroWS/";

/** El helper `json` de scrape.ts, inyectable para pruebas. */
export type Json = <T>(url: string, opciones?: OpcionesJson) => Promise<T>;
export interface OpcionesJson {
  metodo?: "GET" | "POST";
  cuerpo?: string;
  token?: string;
}

interface RespuestaLoginScotia {
  response?: boolean;
  token?: string;
  message?: string;
}

interface ComercioScotia {
  idBeneficio: string;
  nombreComercio: string;
  ofertaLiteralDisponible: string;
  categoriaComercio: string;
  tipoComercio: string;
  imagenBeneficio: string;
  imagenComercio: string;
}

/** Cupon de descuento: cada ticket es un nivel de descuento con sus propios comercios. */
export interface TicketScotia {
  grupoDescuento: string;
  campana: string;
  codigoTicket: string;
  porcentajeCupon: number;
  maxConsumo: number;
}

interface RespuestaBeneficiosScotia {
  response: boolean;
  comercios: { comercioOptimizado: ComercioScotia[] };
  tickets?: { ticketOptimizado?: TicketScotia[] };
}

const capitalizar = (nombre: string) =>
  nombre
    .toLowerCase()
    .replace(/\b([a-záéíóúñ])(\w*)/g, (_, a: string, b: string) => a.toUpperCase() + b);

const Q_BASE =
  "api/listarBeneficios?idCategoria=1&grupoDescuento=00&idCampana=0000&codigoTicket=00&departamento=99&provincia=99&distrito=99";

function promoBase(c: ComercioScotia): Promo {
  const oferta = c.ofertaLiteralDisponible.trim();
  return {
    id: `scotia-app-${c.idBeneficio}`,
    banco: "Scotiabank",
    programa: "Scotiabank Beneficios",
    nombre: capitalizar(c.nombreComercio.trim()),
    descuento: oferta,
    porcentaje: parsePorcentaje(oferta),
    ciudades: [],
    dias: null,
    topeSoles: null,
    nivelesQore: null,
    requisito: "Sueldo en Scotiabank · débito o crédito Scotiabank · app Scotiabank Beneficios",
    soloCredito: false,
    condiciones: `${oferta} · ${c.categoriaComercio} (${c.tipoComercio}) · ver app Scotiabank Beneficios`,
    vigenteHasta: null,
    url: null,
    imagen: c.imagenBeneficio || c.imagenComercio || null,
  };
}

/** Promo de un comercio bajo un ticket: descuento y usos del cupon, no del texto del comercio. */
export function promoTicket(c: ComercioScotia, t: TicketScotia): Promo {
  const porcentaje = Math.round(t.porcentajeCupon);
  const usos = t.maxConsumo > 0 ? `hasta ${t.maxConsumo} usos` : "usos limitados";
  return {
    ...promoBase(c),
    id: `scotia-app-${c.idBeneficio}-t${t.grupoDescuento}`,
    descuento: `${porcentaje}% Dscto.`,
    porcentaje,
    condiciones: `Cupón de ${porcentaje}%: ${usos}, ver app Scotiabank Beneficios`,
  };
}

/**
 * Login con SCOTIA_DNI, comercios base de Restaurantes y una pasada por cada ticket de la misma
 * respuesta (secuencial, en la misma sesion, sin reintentos por ticket), y logout al final para no
 * bloquear el app del telefono (sesion unica por DNI).
 */
export async function scotiaApp(json: Json, dni: string | undefined, avisar = console.error): Promise<Promo[]> {
  if (!dni) throw new Error("SCOTIA_DNI no esta configurado");

  const login = await json<RespuestaLoginScotia>(`${SCOTIA_WS}auth/login`, {
    metodo: "POST",
    cuerpo: JSON.stringify({ numeroDocumento: dni, tipoDocumento: "0001" }),
  });
  if (!login.response || !login.token) throw new Error(`login scotia: ${login.message ?? "sin token"}`);

  try {
    const base = await json<RespuestaBeneficiosScotia>(`${SCOTIA_WS}${Q_BASE}`, { token: login.token });
    const promos = base.comercios.comercioOptimizado.map(promoBase);

    // Cada ticket es un nivel de cupon (ej. 60%/80%) con sus propios comercios; no se hardcodea
    // ningun grupo, campana ni codigo. Los campos por usuario (consumido, estaBloqueado) no se guardan.
    for (const t of base.tickets?.ticketOptimizado ?? []) {
      try {
        const { comercios } = await json<RespuestaBeneficiosScotia>(
          `${SCOTIA_WS}api/listarBeneficios?idCategoria=1&grupoDescuento=${t.grupoDescuento}` +
            `&idCampana=${t.campana}&codigoTicket=${t.codigoTicket}&departamento=99&provincia=99&distrito=99`,
          { token: login.token },
        );
        promos.push(...comercios.comercioOptimizado.map((c) => promoTicket(c, t)));
      } catch (e) {
        avisar(`ticket scotia ${t.grupoDescuento}: fallo, se omite`, e);
      }
    }
    return promos;
  } finally {
    // Liberamos la sesion para no bloquear el app del telefono (sesion unica por DNI).
    await json(`${SCOTIA_WS}api/logout`, {
      metodo: "POST",
      cuerpo: JSON.stringify({ tokenSession: login.token }),
      token: login.token,
    }).catch(() => {});
  }
}
