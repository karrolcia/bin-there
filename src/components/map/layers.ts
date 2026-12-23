// Everything drawn on the map: bins (clustered when zoomed out), the walking
// route and the "you are here" marker. No React here.
import mapboxgl from 'mapbox-gl';
import type { LngLat } from '@/lib/geo';
import type { Bin } from '@/lib/overpass';

const OUTLINE = 'rgb(31, 41, 55)';
const ROUTE_COLOR = '#4A7C6F';

const BIN_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`;
const USER_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>`;

/** Mapbox can't read CSS variables, so let the browser turn one into rgb(). */
function cssColor(variable: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  if (!value) return fallback;
  const probe = document.createElement('span');
  probe.style.color = `hsl(${value})`;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color || fallback;
}

const emptyCollection = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });

const geojsonSource = (map: mapboxgl.Map, id: string) => map.getSource(id) as mapboxgl.GeoJSONSource | undefined;

/** Adds the (still empty) route and bin layers. Call once, when the style is ready. */
export function addLayers(map: mapboxgl.Map, onBinClick: (binId: number) => void) {
  const primary = cssColor('--primary', '#5E8773');

  map.addSource('route', { type: 'geojson', data: emptyCollection() });
  map.addSource('bins', {
    type: 'geojson',
    data: emptyCollection(),
    cluster: true,
    clusterMaxZoom: 14,
    clusterRadius: 50,
  });

  // The route comes first so bins stay visible on top of it.
  map.addLayer({
    id: 'route',
    type: 'line',
    source: 'route',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ROUTE_COLOR, 'line-width': 5, 'line-opacity': 0.9 },
  });
  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'bins',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': ['step', ['get', 'point_count'], primary, 10, '#3b82f6', 50, '#8b5cf6'],
      'circle-radius': ['step', ['get', 'point_count'], 20, 10, 25, 50, 30],
      'circle-stroke-width': 3,
      'circle-stroke-color': OUTLINE,
    },
  });
  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'bins',
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
      'text-size': 12,
    },
    paint: { 'text-color': '#ffffff' },
  });
  map.addLayer({
    id: 'bin',
    type: 'circle',
    source: 'bins',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': primary,
      'circle-radius': 18,
      'circle-stroke-width': 3,
      'circle-stroke-color': OUTLINE,
    },
  });

  // The icon loads on its own; the green circles are usable without it.
  let removed = false;
  map.once('remove', () => (removed = true));
  const icon = new Image(48, 48);
  icon.onload = () => {
    if (removed) return;
    map.addImage('bin-icon', icon, { pixelRatio: 4 });
    map.addLayer({
      id: 'bin-icon',
      type: 'symbol',
      source: 'bins',
      filter: ['!', ['has', 'point_count']],
      layout: { 'icon-image': 'bin-icon', 'icon-allow-overlap': true },
    });
  };
  icon.src = `data:image/svg+xml,${encodeURIComponent(BIN_ICON)}`;

  map.on('click', 'bin', (event) => {
    const id = event.features?.[0]?.properties?.id;
    if (id !== undefined) onBinClick(Number(id));
  });
  map.on('click', 'clusters', (event) => {
    const cluster = event.features?.[0];
    if (cluster?.geometry.type !== 'Point') return;
    const center = cluster.geometry.coordinates as LngLat;
    geojsonSource(map, 'bins')?.getClusterExpansionZoom(cluster.properties?.cluster_id, (error, zoom) => {
      if (!error && zoom != null) map.easeTo({ center, zoom, duration: 500 });
    });
  });
  for (const layer of ['clusters', 'bin']) {
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }
}

export function drawBins(map: mapboxgl.Map, bins: Bin[]) {
  geojsonSource(map, 'bins')?.setData({
    type: 'FeatureCollection',
    features: bins.map((bin) => ({
      type: 'Feature',
      properties: { id: bin.id },
      geometry: { type: 'Point', coordinates: bin.coordinates },
    })),
  });
}

export function drawRoute(map: mapboxgl.Map, line: GeoJSON.LineString) {
  geojsonSource(map, 'route')?.setData({ type: 'Feature', properties: {}, geometry: line });
  const bounds = new mapboxgl.LngLatBounds();
  for (const point of line.coordinates) bounds.extend(point as LngLat);
  map.fitBounds(bounds, { padding: 80, maxZoom: 18, duration: 1000 });
}

export function clearRoute(map: mapboxgl.Map) {
  geojsonSource(map, 'route')?.setData(emptyCollection());
}

export function createUserMarker(map: mapboxgl.Map, position: LngLat): mapboxgl.Marker {
  const element = document.createElement('div');
  element.className =
    'w-10 h-10 bg-accent rounded-full flex items-center justify-center shadow-xl';
  element.innerHTML = USER_ICON;
  return new mapboxgl.Marker({ element })
    .setLngLat(position)
    .setPopup(new mapboxgl.Popup().setText('You are here'))
    .addTo(map);
}
