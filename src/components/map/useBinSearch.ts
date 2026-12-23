import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { fetchPopularBins } from '@/lib/binApi';
import { covers, searchRadius, type Area } from '@/lib/geo';
import { fetchBins, type Bin } from '@/lib/overpass';
import { trackBinSearched } from '@/utils/activityTracker';

/** Finds bins, and remembers the searched area so small moves cost nothing. */
export function useBinSearch() {
  const [bins, setBins] = useState<Bin[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const found = useRef<{ area: Area | null; bins: Bin[] }>({ area: null, bins: [] });
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  /** Bins covering `view`, or null if they couldn't be loaded or a newer search took over. */
  const search = useCallback(async (view: Area): Promise<Bin[] | null> => {
    request.current?.abort();
    if (covers(found.current.area, view)) {
      setIsSearching(false);
      return found.current.bins;
    }

    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const show = (area: Area | null, result: Bin[]) => {
      found.current = { area, bins: result };
      setBins(result);
      return result;
    };

    const area = { center: view.center, radius: searchRadius(view.radius) };
    trackBinSearched(Math.round(area.radius));
    setIsSearching(true);
    try {
      const result = await fetchBins(area, signal);
      return signal.aborted ? null : show(area, result);
    } catch (error) {
      if (signal.aborted) return null;
      console.warn('OpenStreetMap search failed:', error);

      // Overpass is down or slow: show nearby bins other visitors have used.
      const [lng, lat] = view.center;
      const popular = await fetchPopularBins(lat, lng).catch(() => []);
      if (signal.aborted) return null;
      if (popular.length > 0) {
        toast.info('Showing popular bins from community data');
        // No area: this list is partial, so the next move searches again.
        return show(null, popular.map((bin) => ({ id: bin.osmId, coordinates: [bin.lng, bin.lat], name: bin.name })));
      }
      toast.error("Couldn't load bins", { action: { label: 'Retry', onClick: () => void search(view) } });
      return null;
    } finally {
      if (request.current === controller) setIsSearching(false);
    }
  }, []);

  return { bins, isSearching, search };
}
