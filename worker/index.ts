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
const FLIGHTS_TTL = 60 * 60 * 6; // 6 hours
const COSTS_TTL = 60 * 60 * 24 * 30; // 30 days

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
        case '/api/flights':
          return await flights(req, env, url);
        case '/api/batch':
          return await batch(req, env, url);
        case '/api/costs':
          return await costs(env);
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

/** Checks the passcode and limits before spending a SerpApi search. Returns an error response, or the device id. */
async function canSpend(req: Request, env: Env, headers: Headers): Promise<Response | string> {
  if (!env.SERPAPI_KEY) return json({ error: 'not-configured', message: 'Live prices are not set up yet.' }, 503);
  let device = cookies(req)[DEVICE_COOKIE];
  if (!device) {
    device = crypto.randomUUID();
    headers.append('set-cookie', cookie(DEVICE_COOKIE, device));
  }
  const c = await counts(env, device);
  const l = limits(env);
  if (c.used >= l.monthly) return json({ error: 'monthly-limit', message: 'This month’s live searches are used up. Saved results still work.' }, 429);
  if (c.deviceToday >= l.daily) return json({ error: 'daily-limit', message: `You’ve used today’s ${l.daily} live searches on this device.` }, 429);
  return device;
}

async function serpapi(env: Env, device: string, params: Record<string, string>): Promise<Record<string, any> | null> {
  const q = new URLSearchParams({ currency: 'GBP', gl: 'uk', hl: 'en-GB', ...params, api_key: env.SERPAPI_KEY! });
  let res: Response;
  try {
    res = await fetch(`https://serpapi.com/search?${q}`);
  } catch (e) {
    console.error('SerpApi unreachable', e);
    return null;
  }
  await bump(env, device); // SerpApi counts the search even if it fails
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  // "Google Flights hasn't returned any results for this query." just means no flights.
  if (typeof data.error === 'string' && /returned any results/i.test(data.error)) return { best_flights: [], other_flights: [] };
  if (!res.ok || data.error) {
    console.error('SerpApi error', res.status, data.error);
    return null;
  }
  return data;
}

async function explore(req: Request, env: Env, url: URL): Promise<Response> {
  if (!(await isUnlocked(req, env))) return json({ error: 'locked', message: 'Enter the passcode to use live prices.' }, 401);

  const from = (url.searchParams.get('from') || '').toUpperCase().split(',').filter((c) => /^[A-Z]{3}$/.test(c)).slice(0, 8);
  const out = url.searchParams.get('out') || '';
  const back = url.searchParams.get('back') || '';
  const cacheOnly = url.searchParams.get('cacheOnly') === '1';
  const direct = url.searchParams.get('direct') === '1';
  const isDate = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d);
  if (!from.length || !isDate(out) || !isDate(back) || back < out) return json({ error: 'bad-request', message: 'Pick an airport and valid dates.' }, 400);
  if (out < day()) return json({ error: 'bad-request', message: 'The leave date is in the past.' }, 400);

  const key = `explore:${[...from].sort().join(',')}:${out}:${back}${direct ? ':direct' : ''}`;
  const hit = env.CACHE ? await env.CACHE.get(key, 'json') : null;
  if (hit) return json({ cached: true, ...(hit as object) });
  if (cacheOnly) return json({ cached: false, destinations: null });

  const headers = new Headers();
  const device = await canSpend(req, env, headers);
  if (typeof device !== 'string') return device;
  const data = await serpapi(env, device, {
    engine: 'google_travel_explore',
    departure_id: from.join(','),
    outbound_date: out,
    return_date: back,
    travel_mode: '1',
    ...(direct ? { stops: '1' } : {}), // 1 = nonstop only
  });
  if (!data) return json({ error: 'upstream', message: 'Google Flights didn’t answer. Try again in a bit.' }, 502, headers);

  const destinations: LiveDestination[] = ((data.destinations as Record<string, any>[]) || [])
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

// ---------- exact flight times

export interface FlightOption {
  depart: string; // "YYYY-MM-DD HH:MM", local time at the departure airport
  arrive: string; // local time at the arrival airport
  from: string; // airport codes
  to: string;
  stops: number;
  airline: string;
  minutes: number;
  price: number;
  link?: string; // Google Flights page where this flight can be picked and booked
}

export interface FlightCheck {
  ok: boolean;
  /** Round-trip price of the cheapest option. */
  price?: number;
  /** Cheapest outbound flights inside the leave window (up to 3). */
  outbound?: FlightOption[];
  /** Return flights that pair with the cheapest outbound, inside the arrive-home window (up to 3). */
  returns?: FlightOption[];
  link?: string;
}

function options(data: Record<string, any>): FlightOption[] {
  const all = [...((data.best_flights as any[]) || []), ...((data.other_flights as any[]) || [])].filter(
    (f) => typeof f.price === 'number' && Array.isArray(f.flights) && f.flights.length,
  );
  all.sort((a, b) => a.price - b.price);
  return all.map((f) => {
    const first = f.flights[0];
    const last = f.flights[f.flights.length - 1];
    return {
      depart: String(first.departure_airport?.time || ''),
      arrive: String(last.arrival_airport?.time || ''),
      from: String(first.departure_airport?.id || ''),
      to: String(last.arrival_airport?.id || ''),
      stops: f.flights.length - 1,
      airline: String(first.airline || ''),
      minutes: Number(f.total_duration) || 0,
      price: f.price,
      token: typeof f.departure_token === 'string' ? f.departure_token : undefined,
    } as FlightOption & { token?: string };
  });
}

const strip = ({ token: _t, ...o }: FlightOption & { token?: string }): FlightOption => o;

/** Most flights we keep each way (the first search already returns every flight in the window). */
const MAX_OPTIONS = 40;

/** A free Google Flights search for one airport pair and dates (no SerpApi search used). */
function gfLink(from: string, to: string, out: string, back: string): string {
  const q = `Flights from ${from} to ${to} on ${out} through ${back}`;
  return `https://www.google.com/travel/flights?hl=en-GB&curr=GBP&q=${encodeURIComponent(q)}`;
}

const metaLink = (data: Record<string, any> | null | undefined) => {
  const u = data?.search_metadata?.google_flights_url;
  return typeof u === 'string' && u.startsWith('https://') ? u : '';
};

/**
 * Cheapest round trip that leaves, and gets home, inside the given hour windows.
 * Uses two searches: the outbound list, then the returns that pair with the cheapest outbound.
 */
async function flights(req: Request, env: Env, url: URL): Promise<Response> {
  if (!(await isUnlocked(req, env))) return json({ error: 'locked', message: 'Enter the passcode to use live prices.' }, 401);
  const p = url.searchParams;
  const from = (p.get('from') || '').toUpperCase().split(',').filter((c) => /^[A-Z]{3}$/.test(c)).slice(0, 8);
  const to = (p.get('to') || '').toUpperCase();
  const out = p.get('out') || '';
  const back = p.get('back') || '';
  const ot = p.get('ot') || ''; // "dep_from,dep_to"
  const rt = p.get('rt') || ''; // "arr_from,arr_to"
  const direct = p.get('direct') === '1';
  const isDate = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d);
  const isHours = (h: string) => /^\d{1,2},\d{1,2}$/.test(h) && h.split(',').every((n) => +n >= 0 && +n <= 23);
  if (!from.length || !/^[A-Z]{3}$/.test(to) || !isDate(out) || !isDate(back) || back < out || !isHours(ot) || !isHours(rt))
    return json({ error: 'bad-request', message: 'Missing airports, dates or times.' }, 400);

  const key = `flights2:${[...from].sort().join(',')}:${to}:${out}:${back}:${ot}:${rt}${direct ? ':direct' : ''}`;
  const hit = env.CACHE ? await env.CACHE.get(key, 'json') : null;
  if (hit) return json({ cached: true, result: hit });

  const headers = new Headers();
  const device = await canSpend(req, env, headers);
  if (typeof device !== 'string') return device;
  const params = {
    engine: 'google_flights',
    type: '1',
    departure_id: from.join(','),
    arrival_id: to,
    outbound_date: out,
    return_date: back,
    outbound_times: ot,
    return_times: `0,23,${rt}`,
    ...(direct ? { stops: '1' } : {}), // 1 = nonstop only
  };
  const data = await serpapi(env, device, params);
  if (!data) return json({ error: 'upstream', message: 'Google Flights didn’t answer. Try again in a bit.' }, 502, headers);
  const link = metaLink(data);
  const outs = options(data);

  let result: FlightCheck = { ok: false, link };
  if (outs.length) {
    let returns: FlightOption[] = [];
    const token = (outs[0] as { token?: string }).token;
    if (token) {
      const back2 = await serpapi(env, device, { ...params, departure_token: token });
      if (back2) {
        // This page already has the cheapest outbound picked, so it lists these returns.
        const retLink = metaLink(back2) || gfLink(outs[0].from, outs[0].to, out, back);
        returns = options(back2).slice(0, MAX_OPTIONS).map((o) => ({ ...strip(o), link: retLink }));
      }
    }
    const outbound = outs.slice(0, MAX_OPTIONS).map((o) => ({ ...strip(o), link: gfLink(o.from, o.to, out, back) }));
    result = { ok: true, price: returns[0]?.price ?? outs[0].price, outbound, returns, link };
  }
  if (env.CACHE) await env.CACHE.put(key, JSON.stringify(result), { expirationTtl: FLIGHTS_TTL });
  return json({ cached: false, result }, 200, headers);
}

/** Most destination airports Google Flights takes in one search. */
const BATCH_SIZE = 7;

function gfOneWay(from: string, to: string, date: string): string {
  const q = `One way flights from ${from} to ${to} on ${date}`;
  return `https://www.google.com/travel/flights?hl=en-GB&curr=GBP&q=${encodeURIComponent(q)}`;
}

/**
 * Flight times for up to 7 places at once, as one-way legs: one search for every flight out
 * (London to all the places, inside the leave window) and one for every flight home
 * (all the places to London, landing inside the home window). Results are saved per place.
 */
async function batch(req: Request, env: Env, url: URL): Promise<Response> {
  if (!(await isUnlocked(req, env))) return json({ error: 'locked', message: 'Enter the passcode to use live prices.' }, 401);
  const p = url.searchParams;
  const codes = (s: string | null) => (s || '').toUpperCase().split(',').filter((c) => /^[A-Z]{3}$/.test(c));
  const from = codes(p.get('from')).slice(0, 7);
  const to = [...new Set(codes(p.get('to')))].slice(0, BATCH_SIZE);
  const out = p.get('out') || '';
  const back = p.get('back') || '';
  const ot = p.get('ot') || '';
  const rt = p.get('rt') || '';
  const direct = p.get('direct') === '1';
  const isDate = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d);
  const isHours = (h: string) => /^\d{1,2},\d{1,2}$/.test(h) && h.split(',').every((n) => +n >= 0 && +n <= 23);
  if (!from.length || !to.length || !isDate(out) || !isDate(back) || back < out || !isHours(ot) || !isHours(rt))
    return json({ error: 'bad-request', message: 'Missing airports, dates or times.' }, 400);

  const base = `oneway:${[...from].sort().join(',')}:${out}:${back}:${ot}:${rt}${direct ? ':direct' : ''}`;
  const results: Record<string, FlightCheck> = {};
  if (env.CACHE) {
    const hits = await Promise.all(to.map((c) => env.CACHE!.get(`${base}:${c}`, 'json') as Promise<FlightCheck | null>));
    to.forEach((c, i) => hits[i] && (results[c] = hits[i]!));
  }
  const todo = to.filter((c) => !results[c]);
  if (!todo.length) return json({ cached: true, results });

  const headers = new Headers();
  const device = await canSpend(req, env, headers);
  if (typeof device !== 'string') return device;
  const common = { engine: 'google_flights', type: '2', show_hidden: 'true', ...(direct ? { stops: '1' } : {}) };
  const [outData, backData] = await Promise.all([
    serpapi(env, device, { ...common, departure_id: from.join(','), arrival_id: todo.join(','), outbound_date: out, outbound_times: ot }),
    serpapi(env, device, { ...common, departure_id: todo.join(','), arrival_id: from.join(','), outbound_date: back, outbound_times: `0,23,${rt}` }),
  ]);
  if (!outData || !backData) return json({ error: 'upstream', message: 'Google Flights didn’t answer. Try again in a bit.' }, 502, headers);

  const outs = options(outData).map(strip);
  const backs = options(backData).map(strip);
  let thin = 0;
  for (const c of todo) {
    const o = outs.filter((f) => f.to === c).slice(0, MAX_OPTIONS).map((f) => ({ ...f, link: gfOneWay(f.from, f.to, out) }));
    const b = backs.filter((f) => f.from === c).slice(0, MAX_OPTIONS).map((f) => ({ ...f, link: gfOneWay(f.from, f.to, back) }));
    if (!o.length || !b.length) thin++;
    const price = o.length && b.length ? o[0].price + b[0].price : undefined;
    results[c] = { ok: o.length > 0, price, outbound: o, returns: b, link: o[0]?.link };
    if (env.CACHE) await env.CACHE.put(`${base}:${c}`, JSON.stringify(results[c]), { expirationTtl: FLIGHTS_TTL });
  }
  console.log('batch', { places: todo.length, outFlights: outs.length, backFlights: backs.length, thin });
  return json({ cached: false, results, found: { out: outs.length, back: backs.length } }, 200, headers);
}

// ---------- cost level

/**
 * How expensive each country is compared with the UK, from World Bank data:
 * PPP conversion factor (local currency per international $) divided by the
 * exchange rate (local currency per US$) gives the price level; we divide by the UK's.
 */
async function costs(env: Env): Promise<Response> {
  const hit = env.CACHE ? await env.CACHE.get('costs:v1', 'json') : null;
  if (hit) return json(hit, 200, new Headers({ 'x-cache': 'hit' }));
  const get = async (indicator: string) => {
    const res = await fetch(`https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&mrnev=1&per_page=400`);
    const body = (await res.json()) as [unknown, { country: { id: string }; value: number | null }[] | null];
    const out = new Map<string, number>();
    for (const r of body?.[1] || []) if (r.value && /^[A-Z]{2}$/.test(r.country.id)) out.set(r.country.id, r.value);
    return out;
  };
  const [ppp, fx] = await Promise.all([get('PA.NUS.PPP'), get('PA.NUS.FCRF')]);
  const level = new Map<string, number>();
  for (const [cc, v] of ppp) {
    const rate = fx.get(cc);
    if (rate) level.set(cc, v / rate);
  }
  const uk = level.get('GB');
  if (!uk) return json({ error: 'upstream', message: 'Cost data isn’t available right now.' }, 502);
  const relative: Record<string, number> = {};
  for (const [cc, v] of level) relative[cc] = Math.round((v / uk) * 100) / 100;
  const payload = { relative, source: 'World Bank', fetchedAt: new Date().toISOString() };
  if (env.CACHE) await env.CACHE.put('costs:v1', JSON.stringify(payload), { expirationTtl: COSTS_TTL });
  return json(payload);
}
