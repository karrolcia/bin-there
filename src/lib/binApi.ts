// Client for the tiny binthere API (server/ in this repo, served on the same
// origin). It sends public bin data and, only when OpenStreetMap is down, the
// rough area to look in. Never the visitor's own position.
import type { LngLat } from './geo';

export interface PopularBin {
  osmId: number;
  lat: number;
  lng: number;
  count: number;
}

/** Two decimals is about 1 km: enough to look around, too little to say where someone is. */
export const roughly = (degrees: number) => Math.round(degrees * 100) / 100;

export async function fetchPopularBins([lng, lat]: LngLat, radiusKm: number): Promise<PopularBin[]> {
  const params = new URLSearchParams({
    lat: String(roughly(lat)),
    lng: String(roughly(lng)),
    radiusKm: String(radiusKm),
  });
  const res = await fetch(`/api/popular-bins?${params}`);
  if (!res.ok) throw new Error(`popular-bins ${res.status}`);
  return res.json();
}

export async function reportBinned(bin: { osmId: number; lat: number; lng: number }) {
  try {
    await fetch('/api/binned', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bin),
      keepalive: true,
    });
  } catch {
    // Counting is best-effort; the visitor's own stats are already saved locally.
  }
}
