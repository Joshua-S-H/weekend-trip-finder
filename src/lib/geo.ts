// Distance and rough travel-time estimates.
// These stand in for real data until live flights (SerpApi) and route
// times (OpenRouteService / Google Routes) are wired up.

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Taxi out, climb and landing take about 35 minutes; cruise is roughly 800 km/h. */
const FLIGHT_OVERHEAD_H = 0.6;
const CRUISE_KMH = 800;

export function estFlightHours(km: number): number {
  return FLIGHT_OVERHEAD_H + km / CRUISE_KMH;
}

/** How far a flight of `hours` reaches. */
export function reachKm(hours: number): number {
  return Math.max(0, (hours - FLIGHT_OVERHEAD_H) * CRUISE_KMH);
}

/** Roads are about 1.3x the straight line; average 55 km/h plus 8 minutes to get going. */
export function estTaxiMinutes(km: number): number {
  return Math.round(8 + ((km * 1.3) / 55) * 60);
}

export function formatHours(h: number): string {
  const total = Math.round(h * 12) * 5; // nearest 5 minutes
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  if (hh === 0) return `${mm}m`;
  return mm ? `${hh}h ${String(mm).padStart(2, '0')}m` : `${hh}h`;
}

export function formatPop(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '')}m`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(n);
}
