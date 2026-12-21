// Weather (Open-Meteo, free, no key) and cost level (World Bank, via the Worker).
import type { City } from './data';

export interface Weather {
  /** Average daily high, °C. */
  high: number;
  /** Average rain per day, mm. */
  rain: number;
  /** True when it's last year's weather for the same dates, not a forecast. */
  typical: boolean;
}

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const BATCH = 50;
export const WEATHER_MAX_CITIES = 300;

function shiftYear(date: string, years: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
}

function todayLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

class WeatherStore {
  byCity = $state(new Map<number, Weather>());
  key = $state('');
  busy = $state(false);
  failed = $state(false);
  typical = $state(false);
  private seq = 0;

  /** Loads weather for these cities over the trip dates. Cities already loaded for these dates are skipped. */
  async load(cities: City[], start: string, end: string) {
    if (!start || !end || end < start) return;
    // Cap the trip at 14 days so requests stay small.
    const days = (Date.parse(end) - Date.parse(start)) / 864e5;
    const endCapped = days > 14 ? new Date(Date.parse(start) + 14 * 864e5).toISOString().slice(0, 10) : end;
    const key = `${start}|${endCapped}`;
    if (key !== this.key) {
      this.byCity = new Map();
      this.key = key;
    }
    const need = cities.filter((c) => !this.byCity.has(c.i)).slice(0, WEATHER_MAX_CITIES);
    if (!need.length) return;

    // Forecasts reach 16 days ahead; past that use the same dates last year.
    const horizon = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10);
    const typical = endCapped > horizon || start < todayLocal();
    const base = typical ? ARCHIVE : FORECAST;
    const s = typical ? shiftYear(start, -1) : start;
    const e = typical ? shiftYear(endCapped, -1) : endCapped;

    const seq = ++this.seq;
    this.busy = true;
    this.failed = false;
    try {
      for (let i = 0; i < need.length; i += BATCH) {
        const batch = need.slice(i, i + BATCH);
        const q = new URLSearchParams({
          latitude: batch.map((c) => c.lat).join(','),
          longitude: batch.map((c) => c.lon).join(','),
          daily: 'temperature_2m_max,precipitation_sum',
          timezone: 'auto',
          start_date: s,
          end_date: e,
        });
        const res = await fetch(`${base}?${q}`);
        if (!res.ok) throw new Error(`weather ${res.status}`);
        const body = await res.json();
        const list = Array.isArray(body) ? body : [body];
        if (seq !== this.seq) return; // dates changed meanwhile
        const next = new Map(this.byCity);
        list.forEach((loc: { daily?: { temperature_2m_max?: (number | null)[]; precipitation_sum?: (number | null)[] } }, j: number) => {
          const t = (loc.daily?.temperature_2m_max || []).filter((v): v is number => v != null);
          const r = (loc.daily?.precipitation_sum || []).filter((v): v is number => v != null);
          if (!t.length) return;
          next.set(batch[j].i, {
            high: Math.round(t.reduce((a, b) => a + b, 0) / t.length),
            rain: Math.round((r.reduce((a, b) => a + b, 0) / Math.max(1, r.length)) * 10) / 10,
            typical,
          });
        });
        this.byCity = next;
        this.typical = typical;
      }
    } catch {
      this.failed = true;
    } finally {
      if (seq === this.seq) this.busy = false;
    }
  }
}

export const weather = new WeatherStore();

// ---------- cost level

/** 1 = cheaper than the UK, 2 = about the same, 3 = pricier. */
export type CostLevel = 1 | 2 | 3;
export const COST_LABEL = ['', '£', '££', '£££'] as const;

export function costLevel(relativeToUk: number | undefined): CostLevel | undefined {
  if (relativeToUk === undefined) return undefined;
  if (relativeToUk < 0.8) return 1;
  if (relativeToUk <= 1.15) return 2;
  return 3;
}

class CostStore {
  relative = $state<Record<string, number> | null>(null);
  failed = $state(false);

  async load() {
    try {
      const cached = localStorage.getItem('wtf-costs-v1');
      if (cached) {
        const c = JSON.parse(cached);
        if (c && Date.now() - c.at < 7 * 864e5) {
          this.relative = c.relative;
          return;
        }
      }
    } catch {
      // storage unavailable: just fetch
    }
    try {
      const res = await fetch(new URL('api/costs', document.baseURI));
      const body = await res.json();
      if (!res.ok || !body.relative) throw new Error();
      this.relative = body.relative;
      try {
        localStorage.setItem('wtf-costs-v1', JSON.stringify({ at: Date.now(), relative: body.relative }));
      } catch {
        // ignore
      }
    } catch {
      this.failed = true;
    }
  }
}

export const cost = new CostStore();
