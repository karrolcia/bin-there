import type { LngLat } from './geo';

export interface WalkingRoute {
  geometry: GeoJSON.LineString;
  /** Metres. */
  distance: number;
  /** Seconds. */
  duration: number;
}

export async function fetchWalkingRoute(
  from: LngLat,
  to: LngLat,
  token: string,
  signal: AbortSignal,
): Promise<WalkingRoute> {
  const params = new URLSearchParams({ geometries: 'geojson', access_token: token });
  const response = await fetch(
    `https://api.mapbox.com/directions/v5/mapbox/walking/${from.join(',')};${to.join(',')}?${params}`,
    { signal },
  );
  if (!response.ok) throw new Error(`Directions ${response.status}`);
  const data: { routes?: WalkingRoute[] } = await response.json();
  const route = data.routes?.[0];
  if (!route) throw new Error('No walking route found');
  return route;
}
