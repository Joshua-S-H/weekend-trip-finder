// Loads the static data built by scripts/build-data.mjs.
import type { Topology } from 'topojson-specification';

export interface Airport {
  i: number;
  iata: string;
  name: string;
  town: string;
  cc: string;
  lat: number;
  lon: number;
  big: boolean;
}

export interface City {
  i: number;
  name: string;
  cc: string;
  lat: number;
  lon: number;
  pop: number;
}

/** A city reachable from an airport by road. */
export interface Pair {
  city: number;
  airport: number;
  km: number;
}

/** Real door-to-door minutes from an airport to a city: [car, public transport]. */
export type Route = [number | null, number | null];

export interface TripData {
  airports: Airport[];
  cities: City[];
  pairs: Pair[];
  world: Topology;
  /** Keyed by routeKey(). Empty until the route-times job has run. */
  routes: Map<string, Route>;
}

export const routeKey = (iata: string, city: City) => `${iata}|${city.name}|${city.cc}`;

type Columnar = { cols: string[]; rows: unknown[][] };

async function getJson<T>(file: string): Promise<T> {
  const res = await fetch(new URL(`data/${file}`, document.baseURI));
  if (!res.ok) throw new Error(`Could not load ${file} (HTTP ${res.status})`);
  return res.json() as Promise<T>;
}

export async function loadData(): Promise<TripData> {
  const [a, c, p, world, r] = await Promise.all([
    getJson<Columnar>('airports.json'),
    getJson<Columnar>('cities.json'),
    getJson<[number, number, number][]>('pairs.json'),
    getJson<Topology>('world-110m.json'),
    getJson<{ routes: Record<string, Route> }>('routes.json').catch(() => ({ routes: {} })),
  ]);
  const airports: Airport[] = a.rows.map((r, i) => ({
    i,
    iata: r[0] as string,
    name: r[1] as string,
    town: r[2] as string,
    cc: r[3] as string,
    lat: r[4] as number,
    lon: r[5] as number,
    big: r[6] === 1,
  }));
  const cities: City[] = c.rows.map((r, i) => ({
    i,
    name: r[0] as string,
    cc: r[1] as string,
    lat: r[2] as number,
    lon: r[3] as number,
    pop: r[4] as number,
  }));
  const pairs: Pair[] = p.map(([city, airport, km]) => ({ city, airport, km }));
  return { airports, cities, pairs, world, routes: new Map(Object.entries(r.routes || {})) };
}

const regionNames = new Intl.DisplayNames(['en-GB'], { type: 'region' });
export function countryName(cc: string): string {
  try {
    return regionNames.of(cc) ?? cc;
  } catch {
    return cc;
  }
}
