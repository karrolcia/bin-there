import { useCallback, useEffect, useRef, useState } from 'react';
import type { LngLat } from '@/lib/geo';
import { trackLocationEvent } from '@/utils/activityTracker';

export type LocationStatus = 'locating' | 'found' | 'unavailable';

/**
 * Where the visitor is, kept up to date while they walk. A rough position is
 * enough to open the map, so take that first; precise GPS follows.
 */
export function useUserLocation() {
  const [location, setLocation] = useState<LngLat | null>(null);
  const [status, setStatus] = useState<LocationStatus>('locating');
  const watchId = useRef<number | null>(null);
  const active = useRef(false);

  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      setStatus('unavailable');
      return;
    }

    const update = ({ coords }: GeolocationPosition) => {
      if (active.current) setLocation([coords.longitude, coords.latitude]);
    };

    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!active.current) return;
        trackLocationEvent(true);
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
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 10_000 },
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

  return { location, status, locate };
}
