// Talks to the Worker's /api routes for the passcode and live prices.

export interface LiveDestination {
  code: string;
  name: string;
  country: string;
  price: number;
  minutes: number;
  stops: number;
  airline: string;
  start: string;
  end: string;
  link: string;
}

export interface FlightOption {
  depart: string;
  arrive: string;
  from: string;
  to: string;
  stops: number;
  airline: string;
  minutes: number;
  price: number;
  link?: string;
}

export interface FlightCheck {
  ok: boolean;
  price?: number;
  outbound?: FlightOption[];
  returns?: FlightOption[];
  link?: string;
}

/** Hour windows for SerpApi's outbound_times / return_times: "from,to" where "to" is the last starting hour. */
export function hourWindow(fromIso: string, toIso: string): string {
  const a = Number(fromIso.slice(11, 13)) || 0;
  if (fromIso.slice(0, 10) !== toIso.slice(0, 10)) return `${a},23`;
  const h = Number(toIso.slice(11, 13)) || 0;
  const m = Number(toIso.slice(14, 16)) || 0;
  const b = Math.max(a, m === 0 ? h - 1 : h);
  return `${a},${Math.min(23, b)}`;
}

type Status = 'unknown' | 'offline' | 'not-configured' | 'locked' | 'ready';

async function api<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: T }> {
  const res = await fetch(new URL(path, document.baseURI), { credentials: 'same-origin', ...init });
  const body = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, body };
}

class Live {
  status = $state<Status>('unknown');
  left = $state(0);
  deviceLeft = $state(0);
  busy = $state(false);
  message = $state('');
  /** Results for the search in `searchKey`, by destination airport code. */
  results = $state<Map<string, LiveDestination> | null>(null);
  searchKey = $state('');
  fetchedAt = $state('');
  cached = $state(false);

  async refreshStatus() {
    try {
      const r = await api<{ unlocked: boolean; configured: boolean; left: number; deviceLeft: number }>('api/status');
      if (!r.ok || typeof r.body.unlocked !== 'boolean') throw new Error();
      this.left = r.body.left;
      this.deviceLeft = r.body.deviceLeft;
      this.status = !r.body.configured ? 'not-configured' : r.body.unlocked ? 'ready' : 'locked';
    } catch {
      this.status = 'offline';
    }
  }

  async unlock(passcode: string): Promise<boolean> {
    this.busy = true;
    this.message = '';
    try {
      const r = await api<{ message?: string }>('api/unlock', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      if (!r.ok) {
        this.message = r.body.message || 'That didn’t work.';
        return false;
      }
      await this.refreshStatus();
      return true;
    } finally {
      this.busy = false;
    }
  }

  /** Loads prices. With cacheOnly, only uses saved results and spends nothing. */
  async search(from: string[], out: string, back: string, direct: boolean, cacheOnly: boolean) {
    const key = `${from.join(',')}|${out}|${back}|${direct ? 'd' : 'a'}`;
    if (this.status !== 'ready') return;
    if (cacheOnly && this.searchKey === key && this.results) return;
    this.busy = true;
    this.message = '';
    try {
      const q = new URLSearchParams({ from: from.join(','), out, back });
      if (direct) q.set('direct', '1');
      if (cacheOnly) q.set('cacheOnly', '1');
      const r = await api<{ destinations?: LiveDestination[] | null; fetchedAt?: string; cached?: boolean; message?: string; error?: string }>(`api/explore?${q}`);
      if (!r.ok) {
        if (r.body.error === 'locked') this.status = 'locked';
        this.message = r.body.message || 'Live prices aren’t available right now.';
        return;
      }
      if (!r.body.destinations) {
        if (this.searchKey !== key) this.clear();
        return;
      }
      this.results = new Map(r.body.destinations.map((d) => [d.code, d]));
      this.searchKey = key;
      this.fetchedAt = r.body.fetchedAt || '';
      this.cached = !!r.body.cached;
    } catch {
      this.message = 'Couldn’t reach the server.';
    } finally {
      this.busy = false;
      if (!cacheOnly) void this.refreshStatus();
    }
  }

  clear() {
    this.results = null;
    this.searchKey = '';
    this.fetchedAt = '';
  }

  /** Exact-time checks, by "searchKey|windows|IATA". */
  times = $state(new Map<string, FlightCheck | 'busy' | { error: string }>());

  timesKey(windows: string, iata: string) {
    return `${this.searchKey}|${windows}|${iata}`;
  }

  /** Places one batch search covers (Google Flights takes up to 7 destination airports). */
  static BATCH = 7;

  /**
   * Flight times for many places: 2 searches for every 7 places (flights out, flights home).
   * Runs the batches one after another so a failure stops before spending more.
   */
  async checkBatch(from: string[], places: string[], out: string, back: string, ot: string, rt: string, direct: boolean) {
    const windows = `${ot}|${rt}|${direct ? 'd' : 'a'}`;
    const setMany = (codes: string[], v: (c: string) => FlightCheck | 'busy' | { error: string }) => {
      const next = new Map(this.times);
      for (const c of codes) next.set(this.timesKey(windows, c), v(c));
      this.times = next;
    };
    const chunks: string[][] = [];
    for (let i = 0; i < places.length; i += Live.BATCH) chunks.push(places.slice(i, i + Live.BATCH));
    setMany(places, () => 'busy');
    try {
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        let failed = '';
        try {
          const q = new URLSearchParams({ from: from.join(','), to: chunk.join(','), out, back, ot, rt });
          if (direct) q.set('direct', '1');
          const r = await api<{ results?: Record<string, FlightCheck>; message?: string; error?: string }>(`api/batch?${q}`);
          if (!r.ok || !r.body.results) {
            if (r.body.error === 'locked') this.status = 'locked';
            failed = r.body.message || 'Couldn’t check times.';
          } else {
            const res = r.body.results;
            setMany(chunk, (c) => res[c] ?? { ok: false });
          }
        } catch {
          failed = 'Couldn’t reach the server.';
        }
        if (failed) {
          // Leave the rest unchecked so they can be tried again.
          setMany(chunk, () => ({ error: failed }));
          const rest = chunks.slice(i + 1).flat();
          const next = new Map(this.times);
          for (const c of rest) next.delete(this.timesKey(windows, c));
          this.times = next;
          break;
        }
      }
    } finally {
      void this.refreshStatus();
    }
  }
}

export const live = new Live();
