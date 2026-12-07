"use client";

// Mapa de locales con MapLibre GL y teselas de OpenFreeMap. Se carga bajo demanda (vease buscador.tsx),
// solo cuando el usuario abre la vista de mapa.
import { describirDias } from "@comecuenta/core/filtros";
import { enlaceGoogleMaps, type Punto } from "@comecuenta/core/geo";
import type { Local, Promo } from "@comecuenta/core/tipos";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, type RefObject } from "react";
import { MAPA } from "@/lib/mapa";

export type PuntoMapa = Local & { promo: Promo; distanciaKm: number | null };

const FUENTE = "locales";
type LngLat = [number, number];

const aGeoJSON = (puntos: PuntoMapa[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: puntos.map((p) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] as LngLat },
    properties: {
      nombre: p.promo.nombre,
      descuento: p.promo.porcentaje !== null ? `${p.promo.porcentaje}%` : p.promo.descuento,
      dias: describirDias(p.promo.dias),
      direccion: p.direccion,
      enlace: enlaceGoogleMaps(p),
    },
  })),
});

const escapar = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

function htmlPopup(p: GeoJSON.GeoJsonProperties): string {
  return (
    `<div class="mapa-popup">` +
    `<strong>${escapar(p?.nombre ?? "")} <span class="mapa-popup-descuento">${escapar(p?.descuento ?? "")}</span></strong>` +
    `<div>${escapar(p?.dias ?? "")}</div>` +
    (p?.direccion ? `<div class="mapa-popup-tenue">${escapar(p.direccion)}</div>` : "") +
    `<a href="${escapar(p?.enlace ?? "")}" target="_blank" rel="noreferrer">Abrir en Google Maps ↗</a>` +
    `</div>`
  );
}

const mismoPunto = (a: Punto | null, b: Punto | null): boolean => a?.lat === b?.lat && a?.lng === b?.lng;

/** True si al menos un pin cae dentro de lo que se ve ahora. */
function hayPinesALaVista(m: maplibregl.Map, puntos: PuntoMapa[]): boolean {
  if (puntos.length === 0) return true;
  const caja = m.getBounds();
  return puntos.some((p) => caja.contains([p.lng, p.lat]));
}

/** Rectangulo que contiene todos los puntos, como lo pide fitBounds. */
function limites(puntos: LngLat[]): [LngLat, LngLat] | null {
  if (puntos.length === 0) return null;
  const xs = puntos.map((p) => p[0]);
  const ys = puntos.map((p) => p[1]);
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
}

const CAPAS: maplibregl.LayerSpecification[] = [
  {
    id: "grupos",
    source: FUENTE,
    type: "circle",
    filter: ["has", "point_count"] as const,
    paint: { "circle-color": MAPA.colorPin, "circle-radius": ["step", ["get", "point_count"], 14, 10, 19, 50, 24] as const, "circle-opacity": 0.85 },
  },
  {
    id: "grupos-texto",
    source: FUENTE,
    type: "symbol",
    filter: ["has", "point_count"] as const,
    layout: { "text-field": ["get", "point_count"] as const, "text-size": 12, "text-allow-overlap": true },
    paint: { "text-color": MAPA.colorSobrePin },
  },
  {
    id: "locales",
    source: FUENTE,
    type: "circle",
    filter: ["!", ["has", "point_count"]] as const,
    paint: { "circle-color": MAPA.colorPin, "circle-radius": 7, "circle-stroke-color": MAPA.colorSobrePin, "circle-stroke-width": 2 },
  },
];

/** Actualiza los pines y encuadra lo visible; no hace nada hasta que el estilo cargo. */
function repintar(
  m: maplibregl.Map,
  popup: RefObject<maplibregl.Popup | null>,
  puntos: PuntoMapa[],
  origen: Punto | null,
  reencuadrar: boolean,
): void {
  // El popup abierto puede quedar obsoleto con los datos nuevos.
  popup.current?.remove();
  popup.current = null;
  if (!m.getSource(FUENTE)) return;
  const datos = aGeoJSON(puntos);
  (m.getSource(FUENTE) as maplibregl.GeoJSONSource).setData(datos);
  if (!reencuadrar) return;
  const coordenadas = datos.features.map((f) => (f.geometry as GeoJSON.Point).coordinates as LngLat);
  const caja = limites(origen ? [...coordenadas, [origen.lng, origen.lat]] : coordenadas);
  if (caja) m.fitBounds(caja, { padding: 40, maxZoom: 14, duration: 0 });
}

// El bundler no resuelve el worker que MapLibre deduce de import.meta.url: se le da una URL propia.
maplibregl.setWorkerUrl(MAPA.workerUrl);

export default function Mapa({ puntos, origen, radioKm }: { puntos: PuntoMapa[]; origen: Punto | null; radioKm: number | null }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const marcador = useRef<maplibregl.Marker | null>(null);
  const popup = useRef<maplibregl.Popup | null>(null);
  // Lo ultimo que se quiere ver en el mapa, para cuando el estilo recien termina de cargar.
  const pendiente = useRef<{ puntos: PuntoMapa[]; origen: Punto | null; radioKm: number | null }>({ puntos, origen, radioKm });
  // Lo ultimo que se encuadro. Se reencuadra al cambiar la ubicacion o el radio, y con un filtro que
  // deja todos los pines fuera de la vista; no con cada letra del buscador.
  const encuadradoCon = useRef<{ origen: Punto | null; radioKm: number | null } | undefined>(undefined);

  // Se crea una sola vez; las capas se agregan cuando el estilo termino de cargar.
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: MAPA.estilo,
      center: [MAPA.centroInicial.lng, MAPA.centroInicial.lat],
      zoom: MAPA.zoomInicial,
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapa.current = m;

    const pintar = () => {
      if (m.getSource(FUENTE)) return;
      m.addSource(FUENTE, {
        type: "geojson",
        data: aGeoJSON(pendiente.current.puntos),
        cluster: true,
        clusterRadius: MAPA.radioGrupoPx,
      });
      for (const capa of CAPAS) m.addLayer(capa);
      m.on("click", "locales", (e) => {
        const f = e.features?.[0];
        if (f?.geometry?.type !== "Point") return;
        popup.current?.remove();
        popup.current = new maplibregl.Popup({ closeButton: true }).setLngLat(e.lngLat).setHTML(htmlPopup(f.properties)).addTo(m);
      });
      m.on("click", "grupos", (e) => {
        if (e.features?.[0]?.geometry?.type === "Point") m.easeTo({ center: e.lngLat, zoom: m.getZoom() + 2 });
      });
      m.on("mouseenter", "locales", () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", "locales", () => (m.getCanvas().style.cursor = ""));
      repintar(m, popup, pendiente.current.puntos, pendiente.current.origen, true);
    };
    if (m.isStyleLoaded()) pintar();
    else m.once("load", pintar);

    return () => {
      m.remove();
      mapa.current = null;
      marcador.current = null;
      popup.current = null;
    };
  }, []);

  // Cada cambio de filtro o de ubicacion repinta y reencuadra.
  useEffect(() => {
    const anterior = encuadradoCon.current;
    encuadradoCon.current = { origen, radioKm };
    pendiente.current = { puntos, origen, radioKm };
    if (!mapa.current) return;
    const cambioVista =
      anterior === undefined || !mismoPunto(anterior.origen, origen) || anterior.radioKm !== radioKm;
    repintar(mapa.current, popup, puntos, origen, cambioVista || !hayPinesALaVista(mapa.current, puntos));
  }, [puntos, origen, radioKm]);

  // Marca la ubicacion del usuario cuando se conoce.
  useEffect(() => {
    marcador.current?.remove();
    const m = mapa.current;
    if (!m || !origen) return;
    const elemento = document.createElement("div");
    elemento.className = "mapa-ubicacion";
    marcador.current = new maplibregl.Marker({ element: elemento }).setLngLat([origen.lng, origen.lat]).addTo(m);
  }, [origen]);

  return (
    <>
    <div
      ref={contenedor}
      className="h-[70vh] min-h-[420px] w-full overflow-hidden rounded-2xl border border-borde"
      role="application"
      aria-label="Mapa de locales con descuento"
    />
    <ul className="sr-only" aria-label="Locales en el mapa">
      {puntos.map((p) => (
        <li key={p.placeId}>
          <a href={enlaceGoogleMaps(p)} target="_blank" rel="noreferrer">
            {p.promo.nombre}
            {p.direccion ? `, ${p.direccion}` : ""}
          </a>
        </li>
      ))}
    </ul>
    </>
  );
}
