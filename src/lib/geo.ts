/** [longitude, latitude], the order Mapbox and GeoJSON use. */
export type LngLat = [number, number];

/** A circle on the map, in metres. */
export interface Area {
  center: LngLat;
  radius: number;
}

const EARTH_RADIUS_M = 6371e3;
const MIN_SEARCH_RADIUS_M = 1000;
export const MAX_SEARCH_RADIUS_M = 5000;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export function distanceMeters(a: LngLat, b: LngLat): number {
  const lat1 = toRadians(a[1]);
  const lat2 = toRadians(b[1]);
  const dLat = lat2 - lat1;
  const dLng = toRadians(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * How far to search for a view of this size: a bit past the edges, so small
 * pans need no new request, and never more than OpenStreetMap can answer fast.
 */
export function searchRadius(viewRadius: number): number {
  return Math.min(Math.max(viewRadius * 1.5, MIN_SEARCH_RADIUS_M), MAX_SEARCH_RADIUS_M);
}

/** True when `inner` lies completely inside the area already searched. */
export function covers(searched: Area | null, inner: Area): boolean {
  if (!searched) return false;
  return distanceMeters(searched.center, inner.center) + inner.radius <= searched.radius;
}

export function nearest<T extends { coordinates: LngLat }>(from: LngLat, items: T[]): T | null {
  let best: T | null = null;
  let bestDistance = Infinity;
  for (const item of items) {
    const distance = distanceMeters(from, item.coordinates);
    if (distance < bestDistance) {
      best = item;
      bestDistance = distance;
    }
  }
  return best;
}

export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)}m` : `${(meters / 1000).toFixed(1)}km`;
}
