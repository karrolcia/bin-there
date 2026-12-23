import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { fetchPopularBins } from '@/lib/binApi';
import { covers, MAX_SEARCH_RADIUS_M, searchRadius, type Area } from '@/lib/geo';
import { fetchBins, type Bin } from '@/lib/overpass';
import { trackBinSearched } from '@/utils/activityTracker';

/** How long to live with the fallback list before trying OpenStreetMap again. */
const FALLBACK_FOR_MS = 60_000;

export type SearchStatus = 'idle' | 'searching' | 'done' | 'failed';

interface Found {
  area: Area | null;
  bins: Bin[];
  /** After this moment the same area is searched again. */
  validUntil: number;
}

interface Request {
  area: Area;
  controller: AbortController;
  result: Promise<Bin[] | null>;
}

/** Finds bins, and remembers the searched area so small moves cost nothing. */
export function useBinSearch() {
  const [bins, setBins] = useState<Bin[]>([]);
  const [searchStatus, setSearchStatus] = useState<SearchStatus>('idle');
  const found = useRef<Found>({ area: null, bins: [], validUntil: 0 });
  const request = useRef<Request | null>(null);

  useEffect(() => () => request.current?.controller.abort(), []);

  const load = useCallback(async (view: Area, area: Area, signal: AbortSignal): Promise<Bin[] | null> => {
    const finish = (result: Found) => {
      found.current = result;
      setBins(result.bins);
      setSearchStatus('done');
      return result.bins;
    };

    trackBinSearched(Math.round(area.radius));
    setSearchStatus('searching');
    try {
      const result = await fetchBins(area, signal);
      return signal.aborted ? null : finish({ area, bins: result, validUntil: Infinity });
    } catch (error) {
      if (signal.aborted) return null;
      console.warn('OpenStreetMap search failed:', error);
    }

    // Overpass is down or slow: show nearby bins other visitors have used.
    const popular = await fetchPopularBins(view.center, MAX_SEARCH_RADIUS_M / 1000).catch(() => []);
    if (signal.aborted) return null;
    if (popular.length > 0) {
      toast.info('OpenStreetMap is slow right now. Showing bins other people have used.');
      return finish({
        area: { center: view.center, radius: MAX_SEARCH_RADIUS_M },
        bins: popular.map((bin) => ({ id: bin.osmId, coordinates: [bin.lng, bin.lat], name: 'Public Bin' })),
        validUntil: Date.now() + FALLBACK_FOR_MS,
      });
    }
    setSearchStatus('failed');
    toast.error("Couldn't load bins", { action: { label: 'Retry', onClick: () => void retry.current(view) } });
    return null;
  }, []);

  /** Bins covering `view`, or null if they couldn't be loaded or a newer search took over. */
  const search = useCallback(
    (view: Area): Promise<Bin[] | null> => {
      const running = request.current;
      if (running && covers(running.area, view)) return running.result;
      running?.controller.abort();
      request.current = null;

      const { area: known, bins: knownBins, validUntil } = found.current;
      if (Date.now() < validUntil && covers(known, view)) {
        setSearchStatus('done');
        return Promise.resolve(knownBins);
      }

      const controller = new AbortController();
      const area = { center: view.center, radius: searchRadius(view.radius) };
      const result = load(view, area, controller.signal).finally(() => {
        if (request.current?.controller === controller) request.current = null;
      });
      request.current = { area, controller, result };
      return result;
    },
    [load],
  );

  const retry = useRef(search);

  return { bins, searchStatus, search };
}
