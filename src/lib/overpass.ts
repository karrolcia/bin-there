// Bin locations come straight from OpenStreetMap's Overpass service.
import type { Area, LngLat } from './geo';

export interface Bin {
  /** OpenStreetMap node id. */
  id: number;
  coordinates: LngLat;
  name: string;
}

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const ATTEMPT_TIMEOUT_MS = 12_000;
const ATTEMPTS = 3;

interface OverpassNode {
  id: number;
  lat: number;
  lon: number;
  tags?: { name?: string };
}

/** Busy or temporarily broken: worth another try. Anything else is not. */
const isRetryable = (status: number) => status === 429 || status >= 500;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });

/** One request that gives up after a while, or as soon as `signal` aborts. */
async function attempt(query: string, signal: AbortSignal): Promise<{ status: number; body: string }> {
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('Overpass timed out')), ATTEMPT_TIMEOUT_MS);
  try {
    const response = await fetch(OVERPASS_URL, { method: 'POST', body: query, signal: controller.signal });
    // Read the body inside the timeout too: a stalled download is just as stuck.
    return { status: response.status, body: await response.text() };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export async function fetchBins({ center, radius }: Area, signal: AbortSignal, retryDelayMs = 1000): Promise<Bin[]> {
  const [lng, lat] = center;
  const query = `[out:json][timeout:10];node["amenity"="waste_basket"](around:${Math.round(radius)},${lat},${lng});out body;`;

  for (let i = 1; ; i++) {
    let failure: Error;
    let retry = true;
    try {
      const { status, body } = await attempt(query, signal);
      if (status === 200) {
        const data: { elements: OverpassNode[] } = JSON.parse(body);
        return data.elements.map((node) => ({
          id: node.id,
          coordinates: [node.lon, node.lat],
          name: node.tags?.name || 'Public Bin',
        }));
      }
      failure = new Error(`Overpass ${status}`);
      retry = isRetryable(status);
    } catch (error) {
      if (signal.aborted) throw error;
      failure = error instanceof Error ? error : new Error(String(error));
    }
    if (!retry || i === ATTEMPTS) throw failure;
    await wait(retryDelayMs * i, signal);
  }
}
