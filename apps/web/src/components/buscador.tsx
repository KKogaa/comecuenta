"use client";

import { ciudadesDe, describirDias, diaEnLima, enlaceMapa, filtrar, FILTRO_INICIAL, NOMBRES_DIA } from "@comecuenta/core/filtros";
import { formatearDistancia, localesDePromos, promosCercanas, type Punto } from "@comecuenta/core/geo";
import type { Banco, Local, Promo } from "@comecuenta/core/tipos";
import dynamic from "next/dynamic";
import { useMemo, useState, useSyncExternalStore } from "react";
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
    () => filtrar(promos, { texto, banco, dia, ciudad, nivelQore, minimoPorcentaje: minimo, ocultarSoloCredito }),
    [promos, texto, banco, dia, ciudad, nivelQore, minimo, ocultarSoloCredito],
  );

  // Con ubicacion: promos con un local dentro del radio, de la mas cercana a la mas lejana.
  const cercanas = useMemo(
    () => (origen ? promosCercanas(resultado, locales, origen, radioKm) : null),
    [resultado, locales, origen, radioKm],
  );
  const visibles: { promo: Promo; distanciaKm: number | null }[] =
    cercanas ?? resultado.map((promo) => ({ promo, distanciaKm: null }));
  const puntosMapa = useMemo(
    () => localesDePromos(cercanas ? cercanas.map((c) => c.promo) : resultado, locales, origen, cercanas ? radioKm : null),
    [cercanas, resultado, locales, origen, radioKm],
  );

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
    <div className="space-y-6">
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-borde bg-panel p-4">
        {ubicacion === "listo" ? (
          <>
            <span className="text-sm font-medium">Cerca de ti</span>
            <label className="sr-only" htmlFor="radio">
              Radio de busqueda
            </label>
            <select id="radio" value={radioKm} onChange={(e) => setRadioKm(Number(e.target.value))}>
              {RADIOS_KM.map((r) => (
                <option key={r} value={r}>
                  A {r} km
                </option>
              ))}
            </select>
            <button type="button" onClick={quitarUbicacion} className="boton">
              Quitar ubicación
            </button>
          </>
        ) : (
          <button type="button" onClick={pedirUbicacion} disabled={ubicacion === "solicitando"} className="boton">
            {ubicacion === "solicitando" ? "Buscando tu ubicación…" : "Cerca de mí"}
          </button>
        )}
        {ubicacion === "no-disponible" && (
          <p className="text-sm text-tenue" role="status">
            No pudimos usar tu ubicación. Puedes seguir filtrando por ciudad.
          </p>
        )}
        <div className="ml-auto flex gap-1" role="group" aria-label="Vista">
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

      <section className="grid gap-3 rounded-2xl border border-borde bg-panel p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="campo sm:col-span-2 lg:col-span-3">
          <span>Restaurante</span>
          <input
            type="search"
            placeholder="Busca por nombre…"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>

        <label className="campo">
          <span>Día</span>
          <select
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
          <select value={banco} onChange={(e) => setBanco(e.target.value as Banco | "todos")}>
            <option value="todos">BCP y Scotiabank</option>
            <option value="BCP">BCP</option>
            <option value="Scotiabank">Scotiabank</option>
          </select>
        </label>

        <label className="campo">
          <span>Ciudad</span>
          <select value={ciudad} onChange={(e) => setCiudad(e.target.value)}>
            <option value="todas">Todas</option>
            {ciudades.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>

        <label className="campo">
          <span>Mi nivel QORE (BCP)</span>
          <select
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
          <select value={minimo} onChange={(e) => setMinimo(Number(e.target.value))}>
            {[0, 20, 30, 40, 50].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? "Cualquiera" : `${n}% o más`}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-acento"
            checked={ocultarSoloCredito}
            onChange={(e) => setOcultarSoloCredito(e.target.checked)}
          />
          Ocultar las que exigen tarjeta de crédito
        </label>
      </section>

      <p className="text-sm text-tenue" aria-live="polite">
        {visibles.length} {visibles.length === 1 ? "promoción" : "promociones"}
        {cercanas && ` con un local a lo sumo a ${radioKm} km`}
        {cercanas && visibles.length < resultado.length && `. Otras ${resultado.length - visibles.length} no tienen un local conocido dentro del radio.`}
      </p>

      {vista === "mapa" ? (
        puntosMapa.length > 0 ? (
          <Mapa puntos={puntosMapa} origen={origen} radioKm={cercanas ? radioKm : null} />
        ) : (
          <p className="rounded-2xl border border-borde bg-panel p-8 text-center text-sm text-tenue">
            No hay locales que mostrar en el mapa con estos filtros.
          </p>
        )
      ) : visibles.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibles.map(({ promo, distanciaKm }) => (
            <Tarjeta key={promo.id} promo={promo} ciudad={ciudad} distanciaKm={distanciaKm} />
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-borde bg-panel p-8 text-center text-sm text-tenue">
          {cercanas
            ? `No encontramos promociones con un local a menos de ${radioKm} km. Prueba con un radio mayor o quita la ubicación.`
            : "No hay promociones con estos filtros."}
        </p>
      )}
    </div>
  );
}

function Tarjeta({ promo: p, ciudad, distanciaKm }: { promo: Promo; ciudad: string; distanciaKm: number | null }) {
  const usoUnico = /un solo uso/i.test(p.condiciones);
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
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-semibold leading-snug">{p.nombre}</h2>
          <span className="shrink-0 rounded-lg bg-acento px-2 py-1 text-sm font-bold text-sobre-acento">
            {p.porcentaje !== null ? `${p.porcentaje}%` : p.descuento}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {distanciaKm !== null && <span className="rounded-full bg-acento px-2 py-0.5 font-semibold text-sobre-acento">a {formatearDistancia(distanciaKm)}</span>}
          <Etiqueta>{p.programa}</Etiqueta>
          <Etiqueta>{describirDias(p.dias)}</Etiqueta>
          {p.topeSoles !== null && <Etiqueta>Tope S/{p.topeSoles}</Etiqueta>}
          {p.nivelesQore?.length ? (
            <Etiqueta>
              {p.nivelesQore.length === 5 ? "Todo nivel QORE" : `QORE nivel ${p.nivelesQore.join(", ")}`}
            </Etiqueta>
          ) : null}
          {usoUnico && <Etiqueta>Un solo uso</Etiqueta>}
          {p.soloCredito && <Etiqueta>Solo crédito</Etiqueta>}
          {p.ciudades.length > 0 && <Etiqueta>{p.ciudades.join(", ")}</Etiqueta>}
        </div>

        <p className="text-sm text-tenue">{p.requisito}</p>

        {p.condiciones && (
          <details className="text-sm">
            <summary className="cursor-pointer text-tenue hover:text-texto">Condiciones</summary>
            <p className="mt-2 whitespace-pre-line text-tenue">{p.condiciones}</p>
          </details>
        )}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 text-xs text-tenue">
          <span>{p.vigenteHasta ? `Hasta el ${formatearFecha(p.vigenteHasta)}` : "Vigencia: ver banco"}</span>
          <span className="flex gap-3">
            <a
              href={enlaceMapa(p, ciudad)}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-acento hover:underline"
            >
              Locales en Maps ↗
            </a>
            {p.url && (
              <a href={p.url} target="_blank" rel="noreferrer" className="font-medium text-acento hover:underline">
                Ver en {p.banco} ↗
              </a>
            )}
          </span>
        </div>
      </div>
    </li>
  );
}

function Etiqueta({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-borde px-2 py-0.5 text-tenue">{children}</span>;
}

function formatearFecha(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}
