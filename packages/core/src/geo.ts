// Distancias y orden por cercania. Puro para probarlo; lo usa el buscador de apps/web.
import type { Local, Promo } from "./tipos";

export interface Punto {
  lat: number;
  lng: number;
}

export interface PromoCercana {
  promo: Promo;
  /** El local de la promo mas cercano al origen. */
  local: Local;
  distanciaKm: number;
}

const RADIO_TIERRA_KM = 6371;

/** Distancia great-circle (Haversine) entre dos puntos, en km. */
export function distanciaKm(a: Punto, b: Punto): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.sqrt(h));
}

/**
 * Promos con algun local a lo sumo a `radioKm` del origen, de la mas cercana a la mas lejana, cada una
 * con su local mas cercano. Las promos sin locales no aparecen.
 */
export function promosCercanas(promos: Promo[], locales: Local[], origen: Punto, radioKm: number): PromoCercana[] {
  const porPromo = new Map<string, Local[]>();
  for (const l of locales) porPromo.set(l.promoId, [...(porPromo.get(l.promoId) ?? []), l]);
  return promos
    .flatMap((promo) => {
      const masCercano = (porPromo.get(promo.id) ?? [])
        .map((local) => ({ promo, local, distanciaKm: distanciaKm(origen, local) }))
        .sort((a, b) => a.distanciaKm - b.distanciaKm)[0];
      return masCercano && masCercano.distanciaKm <= radioKm ? [masCercano] : [];
    })
    .sort((a, b) => a.distanciaKm - b.distanciaKm);
}

/** Todos los locales de las promos dadas, de la mas cercana a la mas lejana; con radio y origen, solo los locales dentro. */
export function localesDePromos(
  promos: Promo[],
  locales: Local[],
  origen: Punto | null,
  radioKm: number | null = null,
): (Local & { promo: Promo; distanciaKm: number | null })[] {
  const conPromo = new Map(promos.map((p) => [p.id, p] as const));
  return locales
    .filter((l) => conPromo.has(l.promoId))
    .map((local) => ({ ...local, promo: conPromo.get(local.promoId) as Promo, distanciaKm: origen ? distanciaKm(origen, local) : null }))
    .filter((l) => radioKm === null || l.distanciaKm === null || l.distanciaKm <= radioKm)
    .sort((a, b) => (a.distanciaKm ?? 0) - (b.distanciaKm ?? 0));
}

/** 0.85 -> "850 m", 2.34 -> "2,3 km". */
export function formatearDistancia(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1).replace(".", ",")} km`;
}

/** Enlace sin llave a la ubicacion exacta de un local en Google Maps. */
export function enlaceGoogleMaps(local: Punto): string {
  return `https://www.google.com/maps/search/?api=1&query=${local.lat},${local.lng}`;
}
