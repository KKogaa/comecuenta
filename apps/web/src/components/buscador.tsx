"use client";

import { ciudadesDe, describirDias, diaEnLima, enlaceMapa, filtrar, FILTRO_INICIAL, hoyPrimero, NOMBRES_DIA } from "@comecuenta/core/filtros";
import { formatearDistancia, localesDePromos, promosCercanas, type Punto } from "@comecuenta/core/geo";
import type { Banco, Local, Promo } from "@comecuenta/core/tipos";
import dynamic from "next/dynamic";
import { memo, useMemo, useState, useSyncExternalStore } from "react";
import { MAPA, RADIOS_KM } from "@/lib/mapa";

type EleccionDia = "hoy" | "cualquiera" | number;
type Vista = "lista" | "mapa";
type EstadoUbicacion = "inactiva" | "solicitando" | "listo" | "no-disponible";

// El script y las teselas del mapa solo se cargan cuando se abre la vista de mapa.
const Mapa = dynamic(() => import("./mapa"), {
  ssr: false,
  loading: () => <p className="py-20 text-center text-sm text-tenue">Cargando mapa…</p>,
});

const sinSuscripcion = () => () => {};

/** Dia de hoy en Lima solo en el cliente; en el HTML estatico no filtramos por dia. */
function useHoy(): number | null {
  return useSyncExternalStore(sinSuscripcion, () => diaEnLima(), () => null);
}

export function Buscador({ promos, locales }: { promos: Promo[]; locales: Local[] }) {
  const hoy = useHoy();
  const [vista, setVista] = useState<Vista>("lista");
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [origen, setOrigen] = useState<Punto | null>(null);
  const [ubicacion, setUbicacion] = useState<EstadoUbicacion>("inactiva");
  const [radioKm, setRadioKm] = useState<number>(RADIOS_KM[2]);
  const [texto, setTexto] = useState(FILTRO_INICIAL.texto);
  const [banco, setBanco] = useState<Banco | "todos">(FILTRO_INICIAL.banco);
  const [eleccionDia, setEleccionDia] = useState<EleccionDia>("hoy");
  const [ciudad, setCiudad] = useState(FILTRO_INICIAL.ciudad);
  const [nivelQore, setNivelQore] = useState<number | null>(FILTRO_INICIAL.nivelQore);
  const [minimo, setMinimo] = useState(FILTRO_INICIAL.minimoPorcentaje);
  const [ocultarSoloCredito, setOcultarSoloCredito] = useState(FILTRO_INICIAL.ocultarSoloCredito);

  const dia = eleccionDia === "hoy" ? hoy : eleccionDia === "cualquiera" ? null : eleccionDia;
  const ciudades = useMemo(() => ciudadesDe(promos), [promos]);
  const resultado = useMemo(
    () => hoyPrimero(
      filtrar(promos, { texto, banco, dia, ciudad, nivelQore, minimoPorcentaje: minimo, ocultarSoloCredito }),
      hoy,
    ),
    [promos, texto, banco, dia, ciudad, nivelQore, minimo, ocultarSoloCredito, hoy],
  );
  // Con ubicacion: promos con un local dentro del radio, de la mas cercana a la mas lejana.
  const cercanas = useMemo(
    () => (origen ? promosCercanas(resultado, locales, origen, radioKm) : null),
    [resultado, locales, origen, radioKm],
  );
  const visibles: { promo: Promo; distanciaKm: number | null }[] =
    cercanas ?? resultado.map((promo) => ({ promo, distanciaKm: null }));
  // Solo se calcula en la vista de mapa; en la lista no hace falta.
  const puntosMapa = useMemo(
    () =>
      vista === "mapa"
        ? localesDePromos(cercanas ? cercanas.map((c) => c.promo) : resultado, locales, origen, cercanas ? radioKm : null)
        : [],
    [vista, cercanas, resultado, locales, origen, radioKm],
  );
  const filtrosActivos =
    (banco !== "todos" ? 1 : 0) +
    (eleccionDia !== "hoy" ? 1 : 0) +
    (ciudad !== "todas" ? 1 : 0) +
    (nivelQore !== null ? 1 : 0) +
    (minimo !== 0 ? 1 : 0) +
    (ocultarSoloCredito !== FILTRO_INICIAL.ocultarSoloCredito ? 1 : 0);

  const pedirUbicacion = () => {
    if (!navigator.geolocation) return setUbicacion("no-disponible");
    setUbicacion("solicitando");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setOrigen({ lat: coords.latitude, lng: coords.longitude });
        setUbicacion("listo");
      },
      () => setUbicacion("no-disponible"),
      { timeout: MAPA.timeoutUbicacionMs, maximumAge: MAPA.edadUbicacionMs },
    );
  };
  const quitarUbicacion = () => {
    setOrigen(null);
    setUbicacion("inactiva");
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Acciones principales: siempre a la vista, tambien en el telefono. */}
      <section className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center" aria-label="Ubicacion y vista">
        {ubicacion === "listo" ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip chip-acento">Cerca de ti</span>
            <label className="sr-only" htmlFor="radio">
              Radio de busqueda
            </label>
            <select id="radio" className="campo-control w-auto" value={radioKm} onChange={(e) => setRadioKm(Number(e.target.value))}>
              {RADIOS_KM.map((r) => (
                <option key={r} value={r}>
                  A {r} km
                </option>
              ))}
            </select>
            <button type="button" onClick={quitarUbicacion} className="boton">
              Quitar ubicación
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={pedirUbicacion} disabled={ubicacion === "solicitando"} className="boton-primario">
              {ubicacion === "solicitando" ? "Buscando tu ubicación…" : (<><span aria-hidden="true">📍</span> Cerca de mí</>)}
            </button>
            {ubicacion === "no-disponible" && (
              <p className="text-sm text-tenue" role="status">
                No pudimos usar tu ubicación. Puedes seguir filtrando por ciudad.
              </p>
            )}
          </div>
        )}
        <div className="flex gap-1 self-start sm:self-center" role="group" aria-label="Vista">
          {(["lista", "mapa"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVista(v)}
              aria-pressed={vista === v}
              className={"boton" + (vista === v ? " boton-activo" : "")}
            >
              {v === "lista" ? "Lista" : "Mapa"}
            </button>
          ))}
        </div>
      </section>

      {/* Buscador por nombre y acceso a los filtros. */}
      <section className="rounded-2xl border border-borde bg-panel p-3 sm:p-4">
        <div className="flex gap-2">
          <label className="campo flex-1">
            <span className="sr-only">Restaurante</span>
            <input
              type="search"
              placeholder="Busca por nombre…"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="campo-control"
            />
          </label>
          <button
            type="button"
            onClick={() => setFiltrosAbiertos(!filtrosAbiertos)}
            aria-expanded={filtrosAbiertos}
            aria-controls="filtros"
            className="boton sm:hidden"
          >
            {filtrosAbiertos ? "Ocultar" : "Filtros"}{filtrosActivos > 0 && ` (${filtrosActivos})`}
          </button>
        </div>

        <div id="filtros" className={filtrosAbiertos ? "mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "mt-3 hidden gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3"}>
          <label className="campo">
            <span>Día</span>
            <select
              className="campo-control"
              value={String(eleccionDia)}
              onChange={(e) => {
                const v = e.target.value;
                setEleccionDia(v === "hoy" || v === "cualquiera" ? v : Number(v));
              }}
            >
              <option value="hoy">Hoy{hoy !== null ? ` (${NOMBRES_DIA[hoy]})` : ""}</option>
              <option value="cualquiera">Cualquier día</option>
              {NOMBRES_DIA.map((n, i) => (
                <option key={n} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <label className="campo">
            <span>Banco</span>
            <select className="campo-control" value={banco} onChange={(e) => setBanco(e.target.value as Banco | "todos")}>
              <option value="todos">BCP y Scotiabank</option>
              <option value="BCP">BCP</option>
              <option value="Scotiabank">Scotiabank</option>
            </select>
          </label>

          <label className="campo">
            <span>Ciudad</span>
            <select className="campo-control" value={ciudad} onChange={(e) => setCiudad(e.target.value)}>
              <option value="todas">Todas</option>
              {ciudades.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>

          <label className="campo">
            <span>Mi nivel QORE (BCP)</span>
            <select
              className="campo-control"
              value={nivelQore ?? ""}
              onChange={(e) => setNivelQore(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">No sé / todos</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  Nivel {n}
                </option>
              ))}
            </select>
          </label>

          <label className="campo">
            <span>Descuento mínimo</span>
            <select className="campo-control" value={minimo} onChange={(e) => setMinimo(Number(e.target.value))}>
              {[0, 20, 30, 40, 50].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "Cualquiera" : `${n}% o más`}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-h-11 items-center gap-2 self-end text-sm">
            <input
              type="checkbox"
              className="size-5 accent-acento"
              checked={ocultarSoloCredito}
              onChange={(e) => setOcultarSoloCredito(e.target.checked)}
            />
            Ocultar las que exigen tarjeta de crédito
          </label>
        </div>
      </section>

      <p className="text-sm text-tenue" aria-live="polite">
        <strong className="font-semibold text-texto">{visibles.length}</strong>{" "}
        {visibles.length === 1 ? "promoción" : "promociones"}
        {cercanas && ` con un local a lo sumo a ${radioKm} km`}
        {cercanas && visibles.length < resultado.length && `. Otras ${resultado.length - visibles.length} no tienen un local conocido dentro del radio.`}
        {vista === "lista" && visibles.length > 0 && ". Las que valen hoy aparecen primero."}
      </p>

      {vista === "mapa" ? (
        puntosMapa.length > 0 ? (
          <Mapa puntos={puntosMapa} origen={origen} radioKm={cercanas ? radioKm : null} />
        ) : (
          <EstadoVacio>No hay locales que mostrar en el mapa con estos filtros.</EstadoVacio>
        )
      ) : visibles.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {visibles.map(({ promo, distanciaKm }) => (
            <Tarjeta key={promo.id} promo={promo} ciudad={ciudad} distanciaKm={distanciaKm} hoy={hoy} mostrarHoy={eleccionDia === "cualquiera"} />
          ))}
        </ul>
      ) : (
        <EstadoVacio>
          {cercanas
            ? `No encontramos promociones con un local a menos de ${radioKm} km. Prueba con un radio mayor o quita la ubicación.`
            : "No hay promociones con estos filtros. Prueba con otro día, banco o descuento mínimo."}
        </EstadoVacio>
      )}
    </div>
  );
}

function EstadoVacio({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-borde bg-panel p-8 text-center text-sm text-tenue">{children}</p>
  );
}

const Tarjeta = memo(function Tarjeta({ promo: p, ciudad, distanciaKm, hoy, mostrarHoy }: { promo: Promo; ciudad: string; distanciaKm: number | null; hoy: number | null; mostrarHoy: boolean }) {
  const usoUnico = /un solo uso/i.test(p.condiciones);
  const valeHoy = hoy !== null && (p.dias === null || p.dias.includes(hoy));
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-borde bg-panel">
      {p.imagen && (
        // Imagenes remotas de los bancos: sin next/image para no depender de su dominio.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={p.imagen}
          alt=""
          loading="lazy"
          onError={(e) => (e.currentTarget.hidden = true)}
          className="aspect-[16/9] w-full bg-fondo object-cover"
        />
      )}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          {/* El descuento es lo primero que se mira: va grande y a la izquierda. */}
          <span className="descuento shrink-0">
            {p.porcentaje !== null ? <>{p.porcentaje}<small>%</small></> : <small>{p.descuento}</small>}
          </span>
          <h2 className="min-w-0 text-lg font-semibold leading-snug">{p.nombre}</h2>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          <span className={p.banco === "BCP" ? "chip chip-bcp" : "chip chip-scotia"}>{p.banco}</span>
          <span className="chip">{describirDias(p.dias)}</span>
          {mostrarHoy && valeHoy && <span className="chip chip-hoy">Válido hoy</span>}
          {distanciaKm !== null && <span className="chip chip-acento">a {formatearDistancia(distanciaKm)}</span>}
          {p.nivelesQore?.length ? (
            <span className="chip chip-qore">
              {p.nivelesQore.length === 5 ? "Todo nivel QORE" : `QORE ${p.nivelesQore.join(" · ")}`}
            </span>
          ) : null}
          {p.topeSoles !== null && <span className="chip">Tope S/{p.topeSoles}</span>}
          {usoUnico && <span className="chip">Un solo uso</span>}
          {p.soloCredito && <span className="chip">Solo crédito</span>}
          {p.ciudades.length > 0 && <span className="chip">{p.ciudades.join(", ")}</span>}
        </div>

        <p className="text-sm text-tenue">{p.requisito}</p>

        {p.condiciones && (
          <details className="text-sm">
            <summary className="cursor-pointer rounded py-1 text-acento hover:underline">Ver condiciones</summary>
            <p className="mt-2 whitespace-pre-line text-tenue">{p.condiciones}</p>
          </details>
        )}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 text-xs text-tenue">
          <span>{p.vigenteHasta ? `Hasta el ${formatearFecha(p.vigenteHasta)}` : "Vigencia: ver banco"}</span>
          <span className="flex gap-4">
            <a href={enlaceMapa(p, ciudad)} target="_blank" rel="noreferrer" className="enlace">
              Locales en Maps ↗
            </a>
            {p.url && (
              <a href={p.url} target="_blank" rel="noreferrer" className="enlace">
                Ver en {p.banco} ↗
              </a>
            )}
          </span>
        </div>
      </div>
    </li>
  );
});

function formatearFecha(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}
