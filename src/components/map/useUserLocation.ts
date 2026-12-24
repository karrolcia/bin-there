import { useCallback, useEffect, useRef, useState } from 'react';
import type { LngLat } from '@/lib/geo';
import { trackAppOpened, trackLocationEvent } from '@/utils/activityTracker';

export type LocationStatus = 'locating' | 'found' | 'unavailable';

/** Good enough to say which bin is nearest. */
const PRECISE_WITHIN_M = 100;
/** Indoors GPS may never get there, so don't hold the visitor up for long. */
const PRECISE_WAIT_MS = 4000;

/**
 * Where the visitor is, kept up to date while they walk. A rough position is
 * enough to open the map, so take that first; precise GPS follows.
 */
export function useUserLocation() {
  const [location, setLocation] = useState<LngLat | null>(null);
  const [status, setStatus] = useState<LocationStatus>('locating');
  /** True once the position is precise, or as precise as it will get soon. */
  const [isSettled, setIsSettled] = useState(false);
  const watchId = useRef<number | null>(null);
  const active = useRef(false);

  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      setStatus('unavailable');
      return;
    }

    const update = ({ coords }: GeolocationPosition) => {
      if (!active.current) return;
      setLocation([coords.longitude, coords.latitude]);
      if (coords.accuracy <= PRECISE_WITHIN_M) setIsSettled(true);
    };

    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!active.current) return;
        trackLocationEvent(true);
        trackAppOpened();
        update(position);
        setStatus('found');
        watchId.current ??= navigator.geolocation.watchPosition(
          update,
          (error) => console.warn('Location update failed:', error.message),
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 10_000 },
        );
      },
      () => {
        if (!active.current) return;
        trackLocationEvent(false);
        setStatus('unavailable');
      },
      { enableHighAccuracy: false, maximumAge: 10_000, timeout: 10_000 },
    );
  }, []);

  useEffect(() => {
    active.current = true;
    locate();
    return () => {
      active.current = false;
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    };
  }, [locate]);

  useEffect(() => {
    if (status !== 'found') return;
    const timer = setTimeout(() => setIsSettled(true), PRECISE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [status]);

  return { location, status, isSettled, locate };
}
