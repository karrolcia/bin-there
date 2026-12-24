import citiesData from '../../data/cities.json';
import cityStatsData from '../../data/city-stats.json';

export interface City {
  slug: string;
  name: string;
  country: string;
  countryName: string;
  lat: number;
  lng: number;
}

export interface CityStats {
  totalBins: number;
  dogBins: number;
  densityPerKm2: number;
  nearbyCities: string[];
}

export const cities: City[] = citiesData;
export const cityStats: Record<string, CityStats | undefined> = cityStatsData;
