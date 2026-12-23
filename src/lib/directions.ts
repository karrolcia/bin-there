import type { LngLat } from './geo';
import { fetchText } from './http';

const TIMEOUT_MS = 10_000;

export interface WalkingRoute {
  geometry: GeoJSON.LineString;
  /** Metres. */
  distance: number;
  /** Seconds. */
  duration: number;
}

/** Mapbox answered, but you can't walk there. Trying again won't help. */
export class NoRouteError extends Error {}

export async function fetchWalkingRoute(
  from: LngLat,
  to: LngLat,
  token: string,
  signal: AbortSignal,
): Promise<WalkingRoute> {
  const params = new URLSearchParams({ geometries: 'geojson', access_token: token });
  const { status, body } = await fetchText(
    `https://api.mapbox.com/directions/v5/mapbox/walking/${from.join(',')};${to.join(',')}?${params}`,
    {},
    signal,
    TIMEOUT_MS,
  );
  if (status !== 200) throw new Error(`Directions ${status}`);
  const data: { routes?: WalkingRoute[] } = JSON.parse(body);
  const route = data.routes?.[0];
  if (!route) throw new NoRouteError('No walking route found');
  return route;
}
