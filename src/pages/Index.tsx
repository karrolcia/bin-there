import { useEffect, useState, lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Footer } from '@/components/Footer';
import { useSEO } from '@/hooks/useSEO';
import type { LngLat } from '@/lib/geo';
import logo from '@/assets/logo.svg';

const loadMap = () => import('@/components/map/BinMap');
const BinMap = lazy(loadMap);

/** City pages link here with ?lat=&lng=. Ignores anything that isn't a real place. */
function centerFromUrl(params: URLSearchParams): LngLat | undefined {
  const lat = parseFloat(params.get('lat') ?? '');
  const lng = parseFloat(params.get('lng') ?? '');
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : undefined;
}

const Index = () => {
  const [searchParams] = useSearchParams();
  const initialCenter = centerFromUrl(searchParams);

  const [showMap, setShowMap] = useState(!!initialCenter);

  // The map is by far the biggest download. Fetch it while the visitor reads
  // the home page, so "Bin It" opens right away. Not on data-saver.
  useEffect(() => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (connection?.saveData) return;
    const timer = setTimeout(() => void loadMap().catch(() => {}), 300);
    return () => clearTimeout(timer);
  }, []);

  useSEO({
    title: "bin there - Find the Nearest Trash Can",
    description: "Find the nearest public trash can instantly with bin there. Never walk around with a poop bag again! Simple, fast, and free bin locator for responsible waste disposal.",
    path: "/"
  });

  if (showMap) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="animate-pulse text-muted-foreground">Loading map...</div></div>}>
        <BinMap initialCenter={initialCenter} />
      </Suspense>
    );
  }

  return (
    <>
      <div className="min-h-screen bg-gradient-to-br from-background via-background to-secondary/20 flex flex-col">
        <div className="flex-1 flex items-center justify-center pb-16">
          <div className="max-w-2xl mx-auto px-6 text-center space-y-12">
          <div className="space-y-8 fade-up-enter">
            <img
              src={logo}
              alt="bin there"
              className="h-28 md:h-36 mx-auto"
              style={{ animationDelay: '0s' }}
            />
          <p className="text-2xl md:text-3xl font-medium text-foreground leading-relaxed" style={{ animationDelay: '0.1s' }}>
            Find a bin. Walk on happy.
          </p>
        </div>

        <Button
          onClick={() => setShowMap(true)}
          className="pulse-hover bg-primary hover:bg-primary/90 text-primary-foreground px-8 py-6 text-base font-medium h-auto shadow-lg hover:shadow-xl transition-all duration-300 fade-up-enter"
          style={{ animationDelay: '0.2s' }}
          aria-label="Start finding nearby trash cans"
        >
          Bin It
        </Button>
        </div>
      </div>

      </div>
      <Footer />
    </>
  );
};

export default Index;
