import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Compass, Flag, Heart, MapPin, Navigation, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import logo from '@/assets/logo.svg';
import { BinSuccessModal } from '@/components/BinSuccessModal';
import { ReportBinDialog } from '@/components/ReportBinDialog';
import { Button } from '@/components/ui/button';
import { reportBinned } from '@/lib/binApi';
import { fetchWalkingRoute, NoRouteError } from '@/lib/directions';
import {
  distanceMeters,
  formatDistance,
  MAX_SEARCH_RADIUS_M,
  nearest,
  type Area,
  type LngLat,
} from '@/lib/geo';
import { recordBin, type LocalStats } from '@/lib/localStats';
import type { Bin } from '@/lib/overpass';
import { trackBinMarked, trackRouteCalculated } from '@/utils/activityTracker';
import { celebrateBinning } from '@/utils/confetti';
import { addLayers, clearRoute, createUserMarker, drawBins, drawRoute } from './layers';
import { useBinSearch } from './useBinSearch';
import { useUserLocation } from './useUserLocation';

// Public Mapbox token (pk.), baked in at build time. It is visible in the
// browser by design; it is protected by the URL restriction set on the token
// in the Mapbox dashboard, not by being secret.
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;

const STREET_ZOOM = 16;
const ARRIVED_WITHIN_M = 30;
/** Re-centre on the visitor once they are this far from the middle of the map. */
const FOLLOW_AFTER_M = 150;
/** The area around the visitor that must be searched before picking the nearest bin. */
const NEARBY_M = 500;
const SEARCH_DELAY_MS = 400;

interface Start {
  center: LngLat;
  zoom: number;
  /** False for the London default, where the visitor probably isn't. */
  search: boolean;
}

/** Where the map opens when we don't know where the visitor is: London. */
const DEFAULT_START: Start = { center: [-0.1276, 51.5074], zoom: 12, search: false };

interface ActiveRoute {
  bin: Bin;
  distance: number;
  duration: number;
}

function visibleArea(map: mapboxgl.Map): Area {
  const center = map.getCenter().toArray() as LngLat;
  const corner = map.getBounds()?.getNorthEast().toArray() as LngLat | undefined;
  return { center, radius: corner ? distanceMeters(center, corner) : NEARBY_M };
}

/** Mapbox also sets originalEvent when the window is resized or the phone turned. */
const movedByVisitor = ({ originalEvent }: { originalEvent?: Event }) =>
  originalEvent !== undefined && !['resize', 'orientationchange'].includes(originalEvent.type);

interface BinMapProps {
  /** Open the map here (city pages link this way) instead of at the visitor. */
  initialCenter?: LngLat;
}

const BinMap = ({ initialCenter }: BinMapProps) => {
  const container = useRef<HTMLDivElement>(null);
  const userMarker = useRef<mapboxgl.Marker | null>(null);
  /** The search or route the visitor asked for last. Starting or ending one cancels it. */
  const task = useRef<AbortController | null>(null);
  /** Bins passed over with "Find Another" on this walk. */
  const skipped = useRef(new Set<number>());
  const arrivedAt = useRef<number | null>(null);
  /** Keep the map on the visitor until they move it or pick a bin. */
  const follow = useRef(!initialCenter);

  const { location, status, isSettled, locate } = useUserLocation();
  const { bins, searchStatus, search } = useBinSearch();

  const [start, setStart] = useState<Start | null>(
    initialCenter ? { center: initialCenter, zoom: 14, search: true } : null,
  );
  /** Set once the map can be drawn on. */
  const [map, setMap] = useState<mapboxgl.Map | null>(null);
  const [mapFailed, setMapFailed] = useState(!MAPBOX_TOKEN);
  const [route, setRoute] = useState<ActiveRoute | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [celebration, setCelebration] = useState<LocalStats | null>(null);

  const isSearching = searchStatus === 'searching';
  const metersToBin = route && location ? distanceMeters(location, route.bin.coordinates) : null;
  const hasArrived = metersToBin !== null && metersToBin <= ARRIVED_WITHIN_M;

  const run = async (job: (signal: AbortSignal) => Promise<void>) => {
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    setIsBusy(true);
    try {
      await job(controller.signal);
    } finally {
      if (task.current === controller) {
        task.current = null;
        setIsBusy(false);
      }
    }
  };

  const routeTo = async (from: LngLat, bin: Bin, signal: AbortSignal) => {
    if (!map || !MAPBOX_TOKEN) return;
    try {
      const { geometry, distance, duration } = await fetchWalkingRoute(from, bin.coordinates, MAPBOX_TOKEN, signal);
      if (signal.aborted) return;
      follow.current = false;
      arrivedAt.current = null;
      drawRoute(map, geometry);
      setRoute({ bin, distance, duration });
      trackRouteCalculated(distance, duration);
      toast.success(`Route to ${bin.name} ready!`);
    } catch (error) {
      if (signal.aborted) return;
      console.warn('Walking route failed:', error);
      if (error instanceof NoRouteError) {
        skipped.current.add(bin.id);
        toast.error("You can't walk to that bin. Try another one.");
      } else {
        toast.error("Couldn't load the walking route. Please try again.");
      }
    }
  };

  const selectBin = (bin: Bin) => {
    if (!location) {
      toast.info('Turn on location to get walking directions');
      return;
    }
    skipped.current.clear();
    void run((signal) => routeTo(location, bin, signal));
  };

  /** The nearest bin not passed over yet, or null if there is none within reach. */
  const nearestTo = async (from: LngLat, signal: AbortSignal): Promise<Bin | null | 'failed'> => {
    const pick = (candidates: Bin[]) => nearest(from, candidates.filter(({ id }) => !skipped.current.has(id)));

    const nearby = await search({ center: from, radius: NEARBY_M });
    if (!nearby || signal.aborted) return 'failed';
    const bin = pick(nearby);
    const reach = bin ? distanceMeters(from, bin.coordinates) : MAX_SEARCH_RADIUS_M;
    if (reach <= NEARBY_M) return bin;

    // An even closer one could lie just outside the area searched so far.
    const wider = await search({ center: from, radius: Math.min(reach, MAX_SEARCH_RADIUS_M) });
    // If that search fails or only has the fallback list, the bin we knew may still win.
    const known = [bin, wider && pick(wider)].filter((candidate) => candidate !== null);
    return nearest(from, known) ?? (wider ? null : 'failed');
  };

  const findNearestBin = () => {
    if (!location) return;
    if (route) skipped.current.add(route.bin.id);
    void run(async (signal) => {
      const bin = await nearestTo(location, signal);
      if (signal.aborted || bin === 'failed') return; // the search itself reports failures
      if (bin) return routeTo(location, bin, signal);
      toast.info(route ? 'No other bins within walking distance.' : 'No bins here just yet. Keep walking!');
      skipped.current.clear();
    });
  };

  const endRoute = () => {
    task.current?.abort();
    task.current = null;
    setIsBusy(false);
    skipped.current.clear();
    if (map) clearRoute(map);
    setRoute(null);
  };

  const cancelRoute = () => {
    endRoute();
    toast.info('Route cancelled');
  };

  const markBinned = () => {
    if (!route) return;
    const { bin } = route;
    celebrateBinning();
    trackBinMarked();
    // Totals and streaks live only in this browser.
    setCelebration(recordBin());
    // Community count: only the bin's public OpenStreetMap data is sent,
    // never the visitor's location.
    void reportBinned({
      osmId: bin.id,
      lat: bin.coordinates[1],
      lng: bin.coordinates[0],
    });
    endRoute();
  };

  const closeCelebration = () => {
    setCelebration(null);
    if (map && location) {
      follow.current = true;
      map.flyTo({ center: location, zoom: STREET_ZOOM, duration: 1000 });
    }
  };

  const enableLocation = () => {
    follow.current = true;
    locate();
  };

  // Map events are registered once, so they go through this ref to always
  // reach the handlers of the latest render (and its location, bins, route).
  const handlers = useRef({ selectBin: (_id: number) => {}, viewMoved: (_view: Area) => {} });
  useEffect(() => {
    handlers.current = {
      selectBin: (id) => {
        const bin = bins.find((candidate) => candidate.id === id);
        if (bin) selectBin(bin);
      },
      viewMoved: (view) => {
        if (!route && !isBusy) void search(view);
      },
    };
  });

  useEffect(() => () => task.current?.abort(), []);

  // Decide where the map opens, once.
  useEffect(() => {
    if (start) return;
    if (location) setStart({ center: location, zoom: STREET_ZOOM, search: true });
    else if (status === 'unavailable') setStart(DEFAULT_START);
  }, [start, location, status]);

  useEffect(() => {
    if (status !== 'unavailable') return;
    toast.error('Turn on location to find bins near you.', { id: 'location', duration: 5000 });
  }, [status]);

  // Create the map. Bins are searched at the same time, not afterwards.
  useEffect(() => {
    if (!start || !container.current || !MAPBOX_TOKEN) return;

    let created: mapboxgl.Map;
    try {
      created = new mapboxgl.Map({
        accessToken: MAPBOX_TOKEN,
        container: container.current,
        style: 'mapbox://styles/mapbox/light-v11',
        center: start.center,
        zoom: start.zoom,
      });
    } catch (error) {
      console.error('Map could not start:', error);
      setMapFailed(true);
      return;
    }

    let ready = false;
    let searchTimer: ReturnType<typeof setTimeout>;
    created.addControl(new mapboxgl.NavigationControl(), 'top-right');
    // 'style.load', not 'load': the latter also waits for every tile and label.
    created.once('style.load', () => {
      ready = true;
      addLayers(created, (id) => handlers.current.selectBin(id));
      setMapFailed(false);
      setMap(created);
    });
    created.on('error', ({ error }) => {
      console.warn('Map error:', error?.message);
      if (!ready) setMapFailed(true);
    });
    created.on('movestart', (event) => {
      if (movedByVisitor(event)) follow.current = false;
    });
    created.on('moveend', (event) => {
      if (!movedByVisitor(event)) return;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => handlers.current.viewMoved(visibleArea(created)), SEARCH_DELAY_MS);
    });
    if (start.search) void search(visibleArea(created));

    return () => {
      clearTimeout(searchTimer);
      userMarker.current = null;
      setMap(null);
      created.remove();
    };
  }, [start, search]);

  useEffect(() => {
    if (map) drawBins(map, bins);
  }, [map, bins]);

  useEffect(() => {
    if (!map || !location) return;
    if (userMarker.current) userMarker.current.setLngLat(location);
    else userMarker.current = createUserMarker(map, location);

    const center = map.getCenter().toArray() as LngLat;
    // Not while a search or route is running: this would cancel it.
    if (!isBusy && follow.current && distanceMeters(center, location) > FOLLOW_AFTER_M) {
      map.easeTo({ center: location, zoom: Math.max(map.getZoom(), STREET_ZOOM) });
      void search({ center: location, radius: NEARBY_M });
    }
  }, [map, location, search, isBusy]);

  useEffect(() => {
    if (!route || !hasArrived || arrivedAt.current === route.bin.id) return;
    arrivedAt.current = route.bin.id;
    toast.success('🎉 You\'ve arrived! Tap "Binned It!" to complete.', { duration: 5000 });
  }, [route, hasArrived]);

  return (
    <div className="relative w-full h-dvh">
      {/* h-full w-full, not just inset-0: mapbox-gl.css sets position: relative on
          this element and loads after our CSS, so inset-0 alone gives it no height. */}
      <div ref={container} className="absolute inset-0 h-full w-full" />

      {!map && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm z-50">
          <div className="text-center space-y-4 px-6" role="status">
            {mapFailed ? (
              <>
                <p className="text-muted-foreground">Couldn't load the map. Check your connection and try again.</p>
                <Button onClick={() => window.location.reload()}>Reload</Button>
              </>
            ) : (
              <>
                <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary border-t-transparent mx-auto" />
                <p className="text-muted-foreground">
                  {start ? 'Loading map...' : 'Finding you... Allow location to see bins near you.'}
                </p>
                {!start && (
                  <Button variant="ghost" onClick={() => setStart(DEFAULT_START)}>
                    Browse the map instead
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {map && !location && (status === 'unavailable' || start === DEFAULT_START) && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-20">
          <Button
            onClick={enableLocation}
            className="bg-primary text-primary-foreground shadow-lg hover:shadow-xl transition-all"
            size="lg"
          >
            <MapPin className="mr-2 h-5 w-5" />
            Enable Location
          </Button>
        </div>
      )}

      {isBusy && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-card/90 backdrop-blur-xl px-6 py-4 rounded-2xl shadow-lg border border-border/50 z-50">
          <div className="text-center space-y-2" role="status">
            <div className="animate-spin rounded-full h-8 w-8 border-4 border-primary border-t-transparent mx-auto" />
            <p className="text-sm text-muted-foreground">Finding your route...</p>
          </div>
        </div>
      )}

      <div className="absolute top-6 left-6 z-10 bg-card/90 backdrop-blur-xl rounded-2xl p-3 shadow-lg border border-border/50">
        <img src={logo} alt="bin there" className="h-10 w-auto" />
      </div>

      {searchStatus !== 'idle' && (
        <div className="absolute top-6 right-6 z-10 bg-card/90 backdrop-blur-xl px-4 py-3 rounded-full shadow-lg border border-border/50">
          <p className="text-sm font-medium text-foreground flex items-center gap-2" aria-live="polite">
            <Trash2 className="w-4 h-4 text-primary" />
            {isSearching && 'Finding bins...'}
            {searchStatus === 'failed' && "Bins didn't load"}
            {searchStatus === 'done' && `${bins.length || 'No'} ${bins.length === 1 ? 'bin' : 'bins'} nearby`}
          </p>
        </div>
      )}

      {route && (
        <div className="absolute top-24 left-6 z-10 max-w-[calc(100%-6rem)] bg-card/90 backdrop-blur-xl px-5 py-4 rounded-2xl shadow-lg border border-border/50 bounce-enter">
          <p className="text-sm font-medium text-primary flex items-center gap-2 mb-2">
            <Navigation className="w-4 h-4 shrink-0" />
            {hasArrived
              ? `You've arrived at ${route.bin.name}!`
              : `${formatDistance(metersToBin ?? route.distance)} to ${route.bin.name}`}
          </p>
          <p className="text-sm text-muted-foreground">
            {formatDistance(route.distance)} route, about {Math.ceil(route.duration / 60)} min walk
          </p>
          <button
            type="button"
            onClick={() => setShowReport(true)}
            className="mt-2 text-xs text-muted-foreground hover:text-foreground underline-offset-2 hover:underline flex items-center gap-1"
          >
            <Flag className="w-3 h-3" />
            Bin missing? Report it
          </button>
        </div>
      )}

      <div className="absolute bottom-12 sm:bottom-6 left-1/2 -translate-x-1/2 z-10 flex gap-2 sm:gap-3 w-max max-w-full items-center">
        {route ? (
          <>
            <Button
              onClick={findNearestBin}
              disabled={isBusy}
              className="bg-white/90 hover:bg-white text-gray-900 hover:text-gray-900 shadow-lg px-4 sm:px-6 py-4 sm:py-6 h-auto text-base font-medium border border-border"
            >
              Find Another
            </Button>
            <Button
              onClick={cancelRoute}
              variant="ghost"
              aria-label="Cancel route"
              className="bg-white/90 hover:bg-white text-gray-900 shadow-lg px-4 py-4 h-auto text-sm border border-border"
            >
              <X className="w-4 h-4" />
            </Button>
            <Button
              onClick={markBinned}
              className="pulse-hover bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg hover:shadow-xl px-5 sm:px-8 py-4 sm:py-6 h-auto text-base font-medium transition-all duration-300 flex items-center gap-2"
            >
              <Heart className="w-5 h-5" />
              Binned It!
            </Button>
          </>
        ) : (
          <Button
            onClick={findNearestBin}
            disabled={!map || !location || !isSettled || isBusy}
            className="pulse-hover bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg hover:shadow-xl px-8 py-6 h-auto text-base font-medium transition-all duration-300 flex items-center gap-2"
          >
            <Compass className="w-5 h-5" />
            {location && !isSettled ? 'Pinpointing you…' : 'Find Nearest Bin'}
          </Button>
        )}
      </div>

      <ReportBinDialog open={showReport} onClose={() => setShowReport(false)} bin={route?.bin ?? null} />

      <BinSuccessModal
        open={celebration !== null}
        onClose={closeCelebration}
        totalBins={celebration?.totalBins}
        streakDays={celebration?.streakDays}
      />
    </div>
  );
};

export default BinMap;
