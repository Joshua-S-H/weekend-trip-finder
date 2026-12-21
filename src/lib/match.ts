// Works out which airports, cities and pairs pass the filters.
import { routeKey, type Airport, type City, type Pair, type TripData } from './data';
import type { Weather } from './extras.svelte';
import { costLevel, type CostLevel } from './extras.svelte';
import type { FlightCheck } from './live.svelte';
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
  /** Drop live destinations whose cheapest flight has stops. */
  direct: boolean;
  /** Max train minutes; TRAIN_ANY switches the filter off. */
  maxTrain: number;
  weather: Map<number, Weather>;
  minTemp: number;
  maxRain: number;
  costRel: Record<string, number> | null;
  maxCost: CostLevel;
  /** Exact-time check results for an airport, if any were run. */
  timeCheck: (iata: string) => FlightCheck | undefined;
}

export const TRAIN_ANY = 125;
export const TEMP_ANY = -10;
export const RAIN_ANY = 20;

export interface PairResult {
  key: string;
  airport: Airport;
  city: City;
  flightH: number;
  taxiMin: number;
  /** True when taxiMin is a real routed time, not an estimate. */
  taxiReal: boolean;
  trainMin: number | null;
  km: number;
  live: LiveDestination | null;
  weather: Weather | undefined;
  cost: CostLevel | undefined;
  check: FlightCheck | undefined;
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
  /** Cities passing every filter except weather, so weather can be loaded for them. */
  weatherCandidates: City[];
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
      if (!l || (f.direct && l.stops > 0)) continue;
      flightH[a.i] = l.minutes ? l.minutes / 60 : estFlightHours(best);
      const check = f.timeCheck(a.iata);
      if (flightH[a.i] <= f.maxFlightH && l.price <= f.maxPrice && check?.ok !== false) flightOk[a.i] = 1;
    } else {
      flightH[a.i] = estFlightHours(best);
      if (flightH[a.i] <= f.maxFlightH) flightOk[a.i] = 1;
    }
  }

  const countrySet = new Set(f.countries);
  const countryAllowed = (cc: string) =>
    countrySet.size === 0 ? true : f.countryMode === 'only' ? countrySet.has(cc) : !countrySet.has(cc);
  const costOf = (cc: string) => costLevel(f.costRel?.[cc]);
  const cityPass = (c: City) => {
    if (c.pop < f.popMin || c.pop > f.popMax || !countryAllowed(c.cc)) return false;
    const lvl = costOf(c.cc);
    return lvl === undefined || lvl <= f.maxCost;
  };
  const weatherPass = (w: Weather | undefined) =>
    !w || ((f.minTemp <= TEMP_ANY || w.high >= f.minTemp) && (f.maxRain >= RAIN_ANY || w.rain <= f.maxRain));

  const airportOk = new Uint8Array(airports.length);
  const cityOk = new Uint8Array(cities.length);
  const out: PairResult[] = [];
  const candidates = new Set<number>();
  for (const p of pairs as Pair[]) {
    if (!flightOk[p.airport]) continue;
    const city = cities[p.city];
    if (!cityPass(city)) continue;
    const airport = airports[p.airport];
    const route = data.routes.get(routeKey(airport.iata, city));
    const taxiReal = route?.[0] != null;
    const taxiMin = taxiReal ? route![0]! : estTaxiMinutes(p.km);
    if (taxiMin > f.maxTaxi) continue;
    const trainMin = route?.[1] ?? null;
    if (f.maxTrain < TRAIN_ANY && (trainMin === null || trainMin > f.maxTrain)) continue;
    candidates.add(p.city);
    const w = f.weather.get(p.city);
    if (!weatherPass(w)) continue;
    airportOk[p.airport] = 1;
    cityOk[p.city] = 1;
    out.push({
      key: `${p.airport}-${p.city}`,
      airport,
      city,
      flightH: flightH[p.airport],
      taxiMin,
      taxiReal,
      trainMin,
      km: p.km,
      live: f.live?.get(airport.iata) ?? null,
      weather: w,
      cost: costOf(city.cc),
      check: f.timeCheck(airport.iata),
    });
  }

  let airportCount = 0;
  let cityCount = 0;
  for (const v of airportOk) airportCount += v;
  for (const v of cityOk) cityCount += v;
  const weatherCandidates = [...candidates].map((i) => cities[i]).sort((a, b) => b.pop - a.pop);
  return { origins, flightH, airportOk, cityOk, pairs: out, airportCount, cityCount, weatherCandidates };
}
