// Works out which airports, cities and pairs pass the filters.
import type { Airport, City, Pair, TripData } from './data';
import { distanceKm, estFlightHours, estTaxiMinutes } from './geo';
import type { LiveDestination } from './live.svelte';

export interface MatchInput {
  originCodes: string[];
  maxFlightH: number;
  popMin: number;
  popMax: number;
  maxTaxi: number;
  countryMode: 'block' | 'only';
  countries: string[];
  /** Live prices by destination airport code. When set, only priced airports count. */
  live: Map<string, LiveDestination> | null;
  maxPrice: number;
}

export interface PairResult {
  key: string;
  airport: Airport;
  city: City;
  flightH: number;
  taxiMin: number;
  km: number;
  live: LiveDestination | null;
}

export interface MatchResult {
  origins: Airport[];
  /** Estimated flight hours from the nearest chosen origin, by airport index. NaN = not a destination. */
  flightH: Float32Array;
  airportOk: Uint8Array;
  cityOk: Uint8Array;
  pairs: PairResult[];
  airportCount: number;
  cityCount: number;
}

/** Destinations closer than this to an origin aren't worth flying to. */
const MIN_FLIGHT_KM = 250;

export function match(data: TripData, f: MatchInput): MatchResult {
  const { airports, cities, pairs } = data;
  const byCode = new Map(airports.map((a) => [a.iata, a]));
  const origins = f.originCodes.map((c) => byCode.get(c)).filter((a): a is Airport => !!a);

  const flightH = new Float32Array(airports.length).fill(NaN);
  const flightOk = new Uint8Array(airports.length);
  for (const a of airports) {
    let best = Infinity;
    for (const o of origins) best = Math.min(best, distanceKm(o.lat, o.lon, a.lat, a.lon));
    if (best < MIN_FLIGHT_KM) continue;
    if (f.live) {
      const l = f.live.get(a.iata);
      if (!l) continue;
      flightH[a.i] = l.minutes ? l.minutes / 60 : estFlightHours(best);
      if (flightH[a.i] <= f.maxFlightH && l.price <= f.maxPrice) flightOk[a.i] = 1;
    } else {
      flightH[a.i] = estFlightHours(best);
      if (flightH[a.i] <= f.maxFlightH) flightOk[a.i] = 1;
    }
  }

  const countrySet = new Set(f.countries);
  const countryAllowed = (cc: string) =>
    countrySet.size === 0 ? true : f.countryMode === 'only' ? countrySet.has(cc) : !countrySet.has(cc);
  const cityPass = (c: City) => c.pop >= f.popMin && c.pop <= f.popMax && countryAllowed(c.cc);

  const airportOk = new Uint8Array(airports.length);
  const cityOk = new Uint8Array(cities.length);
  const out: PairResult[] = [];
  for (const p of pairs as Pair[]) {
    if (!flightOk[p.airport]) continue;
    const city = cities[p.city];
    if (!cityPass(city)) continue;
    const taxiMin = estTaxiMinutes(p.km);
    if (taxiMin > f.maxTaxi) continue;
    airportOk[p.airport] = 1;
    cityOk[p.city] = 1;
    const airport = airports[p.airport];
    out.push({ key: `${p.airport}-${p.city}`, airport, city, flightH: flightH[p.airport], taxiMin, km: p.km, live: f.live?.get(airport.iata) ?? null });
  }

  let airportCount = 0;
  let cityCount = 0;
  for (const v of airportOk) airportCount += v;
  for (const v of cityOk) cityCount += v;
  return { origins, flightH, airportOk, cityOk, pairs: out, airportCount, cityCount };
}
