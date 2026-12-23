// Product analytics go to PostHog (EU cloud), which index.html already loads.
// Privacy rule for every event below: never send the visitor's own location.
// Not a bin's position either: it is usually where the visitor is standing.

type PostHog = { capture: (event: string, properties?: Record<string, unknown>) => void };

const capture = (event: string, properties?: Record<string, unknown>) => {
  try {
    (window as unknown as { posthog?: PostHog }).posthog?.capture(event, properties);
  } catch {
    // Analytics must never break the app.
  }
};

export const trackAppOpened = () => capture('app_opened');

export const trackBinSearched = (radius: number) => capture('bin_searched', { radius });

export const trackBinMarked = () => capture('bin_marked');

export const trackRouteCalculated = (distance: number, duration: number) =>
  capture('route_calculated', { distance, duration });

export const trackLocationEvent = (granted: boolean) =>
  capture(granted ? 'location_enabled' : 'location_denied');

export const trackBinReported = (problem: string) => capture('bin_reported', { problem });
