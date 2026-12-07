"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { ciudadesDe, describirDias, diaEnLima, enlaceMapa, filtrar, FILTRO_INICIAL, NOMBRES_DIA } from "@comecuenta/core/filtros";
import type { Banco, Promo } from "@comecuenta/core/tipos";

type EleccionDia = "hoy" | "cualquiera" | number;

const sinSuscripcion = () => () => {};

/** Dia de hoy en Lima solo en el cliente; en el HTML estatico no filtramos por dia. */
function useHoy(): number | null {
  return useSyncExternalStore(sinSuscripcion, () => diaEnLima(), () => null);
}

export function Buscador({ promos }: { promos: Promo[] }) {
  const hoy = useHoy();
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

  return (
    <div className="space-y-6">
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
        {resultado.length} {resultado.length === 1 ? "promoción" : "promociones"}
      </p>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {resultado.map((p) => (
          <Tarjeta key={p.id} promo={p} ciudad={ciudad} />
        ))}
      </ul>
    </div>
  );
}

function Tarjeta({ promo: p, ciudad }: { promo: Promo; ciudad: string }) {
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
