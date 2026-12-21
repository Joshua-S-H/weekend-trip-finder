// Cloudflare Worker: serves the static site and a small API for live prices.
//
// Live searches cost SerpApi quota (250 a month on the free plan), so they are
// guarded by a shared passcode, a shared cache and monthly / per-device limits.
//
// Secrets (Cloudflare dashboard → Worker → Settings → Variables and Secrets):
//   SITE_PASSCODE  the word friends type once per device
//   SERPAPI_KEY    SerpApi API key

interface Env {
  ASSETS: Fetcher;
  CACHE?: KVNamespace;
  SITE_PASSCODE?: string;
  SERPAPI_KEY?: string;
  MONTHLY_LIMIT?: string;
  DEVICE_DAILY_LIMIT?: string;
}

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

const PASS_COOKIE = 'wtf_pass';
const DEVICE_COOKIE = 'wtf_device';
const YEAR = 60 * 60 * 24 * 365;
const EXPLORE_TTL = 60 * 60 * 12; // 12 hours

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      switch (url.pathname) {
        case '/api/status':
          return await status(req, env);
        case '/api/unlock':
          return await unlock(req, env);
        case '/api/explore':
          return await explore(req, env, url);
        default:
          return json({ error: 'not-found' }, 404);
      }
    } catch (e) {
      console.error(e);
      return json({ error: 'server', message: 'Something went wrong on the server.' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

// ---------- helpers

function json(body: unknown, status = 200, extra?: Headers): Response {
  const headers = new Headers(extra);
  headers.set('content-type', 'application/json');
  headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers });
}

function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookie(name: string, value: string): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Lax`;
}

/** The cookie holds a hash of the passcode, so changing the passcode logs everyone out. */
async function passToken(passcode: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('weekend-trip-finder'));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' })[c]!);
}

async function isUnlocked(req: Request, env: Env): Promise<boolean> {
  if (!env.SITE_PASSCODE) return false;
  return cookies(req)[PASS_COOKIE] === (await passToken(env.SITE_PASSCODE));
}

const month = () => new Date().toISOString().slice(0, 7);
const day = () => new Date().toISOString().slice(0, 10);
const limits = (env: Env) => ({
  monthly: Number(env.MONTHLY_LIMIT) || 225,
  daily: Number(env.DEVICE_DAILY_LIMIT) || 15,
});

async function counts(env: Env, device: string | undefined) {
  if (!env.CACHE) return { used: 0, deviceToday: 0 };
  const [used, deviceToday] = await Promise.all([
    env.CACHE.get(`count:${month()}`),
    device ? env.CACHE.get(`device:${device}:${day()}`) : null,
  ]);
  return { used: Number(used) || 0, deviceToday: Number(deviceToday) || 0 };
}

async function bump(env: Env, device: string) {
  if (!env.CACHE) return;
  const c = await counts(env, device);
  await Promise.all([
    env.CACHE.put(`count:${month()}`, String(c.used + 1), { expirationTtl: 60 * 60 * 24 * 40 }),
    env.CACHE.put(`device:${device}:${day()}`, String(c.deviceToday + 1), { expirationTtl: 60 * 60 * 26 }),
  ]);
}

// ---------- routes

async function status(req: Request, env: Env): Promise<Response> {
  const unlocked = await isUnlocked(req, env);
  const c = await counts(env, cookies(req)[DEVICE_COOKIE]);
  const l = limits(env);
  return json({
    unlocked,
    configured: !!env.SERPAPI_KEY && !!env.SITE_PASSCODE,
    left: Math.max(0, l.monthly - c.used),
    deviceLeft: Math.max(0, l.daily - c.deviceToday),
  });
}

async function unlock(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!env.SITE_PASSCODE) return json({ error: 'not-configured', message: 'No passcode has been set up yet.' }, 503);
  const body = (await req.json().catch(() => ({}))) as { passcode?: string };
  const given = String(body.passcode || '').trim().toLowerCase();
  if (given !== env.SITE_PASSCODE.trim().toLowerCase()) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return json({ error: 'wrong', message: "That passcode isn't right." }, 401);
  }
  const headers = new Headers();
  headers.append('set-cookie', cookie(PASS_COOKIE, await passToken(env.SITE_PASSCODE)));
  if (!cookies(req)[DEVICE_COOKIE]) headers.append('set-cookie', cookie(DEVICE_COOKIE, crypto.randomUUID()));
  return json({ ok: true }, 200, headers);
}

async function explore(req: Request, env: Env, url: URL): Promise<Response> {
  if (!(await isUnlocked(req, env))) return json({ error: 'locked', message: 'Enter the passcode to use live prices.' }, 401);

  const from = (url.searchParams.get('from') || '').toUpperCase().split(',').filter((c) => /^[A-Z]{3}$/.test(c)).slice(0, 8);
  const out = url.searchParams.get('out') || '';
  const back = url.searchParams.get('back') || '';
  const cacheOnly = url.searchParams.get('cacheOnly') === '1';
  const isDate = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d);
  if (!from.length || !isDate(out) || !isDate(back) || back < out) return json({ error: 'bad-request', message: 'Pick an airport and valid dates.' }, 400);
  if (out < day()) return json({ error: 'bad-request', message: 'The leave date is in the past.' }, 400);

  const key = `explore:${[...from].sort().join(',')}:${out}:${back}`;
  const hit = env.CACHE ? await env.CACHE.get(key, 'json') : null;
  if (hit) return json({ cached: true, ...(hit as object) });
  if (cacheOnly) return json({ cached: false, destinations: null });

  if (!env.SERPAPI_KEY) return json({ error: 'not-configured', message: 'Live prices are not set up yet.' }, 503);
  let device = cookies(req)[DEVICE_COOKIE];
  const headers = new Headers();
  if (!device) {
    device = crypto.randomUUID();
    headers.append('set-cookie', cookie(DEVICE_COOKIE, device));
  }
  const c = await counts(env, device);
  const l = limits(env);
  if (c.used >= l.monthly) return json({ error: 'monthly-limit', message: 'This month’s live searches are used up. Saved results still work.' }, 429);
  if (c.deviceToday >= l.daily) return json({ error: 'daily-limit', message: `You’ve used today’s ${l.daily} live searches on this device.` }, 429);

  const q = new URLSearchParams({
    engine: 'google_travel_explore',
    departure_id: from.join(','),
    outbound_date: out,
    return_date: back,
    currency: 'GBP',
    gl: 'uk',
    hl: 'en-GB',
    travel_mode: '1',
    api_key: env.SERPAPI_KEY,
  });
  let res: Response;
  try {
    res = await fetch(`https://serpapi.com/search?${q}`);
  } catch (e) {
    console.error('SerpApi unreachable', e);
    return json({ error: 'upstream', message: 'Couldn’t reach Google Flights. Try again in a bit.' }, 502, headers);
  }
  await bump(env, device); // SerpApi counts the search even if it fails
  const data = (await res.json().catch(() => ({}))) as { error?: string; destinations?: Record<string, any>[] };
  if (!res.ok || data.error) {
    console.error('SerpApi error', res.status, data.error);
    return json({ error: 'upstream', message: 'Google Flights didn’t answer. Try again in a bit.' }, 502, headers);
  }

  const destinations: LiveDestination[] = (data.destinations || [])
    .filter((d) => d.destination_airport?.code && typeof d.flight_price === 'number')
    .map((d) => ({
      code: String(d.destination_airport.code),
      name: String(d.name || ''),
      country: String(d.country || ''),
      price: d.flight_price,
      minutes: Number(d.flight_duration) || 0,
      stops: Number(d.number_of_stops) || 0,
      airline: String(d.airline || ''),
      start: String(d.start_date || out),
      end: String(d.end_date || back),
      link: typeof d.link === 'string' && d.link.startsWith('https://') ? d.link : '',
    }));
  const payload = { destinations, fetchedAt: new Date().toISOString() };
  if (env.CACHE) await env.CACHE.put(key, JSON.stringify(payload), { expirationTtl: EXPLORE_TTL });
  return json({ cached: false, ...payload }, 200, headers);
}
