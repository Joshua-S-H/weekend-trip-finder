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
  async search(from: string[], out: string, back: string, cacheOnly: boolean) {
    const key = `${from.join(',')}|${out}|${back}`;
    if (this.status !== 'ready') return;
    if (cacheOnly && this.searchKey === key && this.results) return;
    this.busy = true;
    this.message = '';
    try {
      const q = new URLSearchParams({ from: from.join(','), out, back });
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
}

export const live = new Live();
