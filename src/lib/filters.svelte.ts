// Filter state, kept in the URL so any view can be shared as a link.

export const LONDON = ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN'];
export const LONDON_ANY = 'LON';

export type View = 'airports' | 'cities' | 'pairs';
export type CountryMode = 'block' | 'only';

export const POP_MIN = 20_000;
export const POP_MAX = 40_000_000;
export const FLIGHT_MIN_H = 1;
export const FLIGHT_MAX_H = 16;

function localIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Next Friday 17:00 – Saturday 10:00 out, Sunday 15:00 – Monday 09:00 back. */
function defaultWindows() {
  const now = new Date();
  const fri = new Date(now);
  fri.setDate(now.getDate() + ((5 - now.getDay() + 7) % 7 || 7));
  const at = (days: number, h: number) => {
    const d = new Date(fri);
    d.setDate(fri.getDate() + days);
    d.setHours(h, 0, 0, 0);
    return localIso(d);
  };
  return { leaveFrom: at(0, 17), leaveTo: at(1, 10), returnFrom: at(2, 15), returnTo: at(3, 9) };
}

class Filters {
  origins = $state<string[]>([LONDON_ANY]);
  leaveFrom = $state('');
  leaveTo = $state('');
  returnFrom = $state('');
  returnTo = $state('');
  maxFlightH = $state(3);
  maxPrice = $state(150);
  /** Only direct flights (applies to live prices and time checks). */
  direct = $state(true);
  popMin = $state(100_000);
  popMax = $state(POP_MAX);
  maxTaxi = $state(45);
  maxTrain = $state(125);
  minTemp = $state(-10);
  maxRain = $state(20);
  maxCost = $state<1 | 2 | 3>(3);
  countryMode = $state<CountryMode>('block');
  countries = $state<string[]>([]);
  view = $state<View>('airports');
  world = $state(false);

  constructor() {
    Object.assign(this, defaultWindows());
    this.fromUrl();
  }

  /** IATA codes of the airports we fly from. */
  originCodes = $derived(this.origins.flatMap((o) => (o === LONDON_ANY ? LONDON : [o])));

  fromUrl() {
    const q = new URLSearchParams(location.search);
    const num = (k: string, lo: number, hi: number) => {
      const v = Number(q.get(k));
      return q.has(k) && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
    };
    const list = (k: string) => (q.get(k) || '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{2,3}$/.test(s));
    if (q.has('from')) {
      const o = list('from');
      if (o.length) this.origins = o;
    }
    for (const k of ['leaveFrom', 'leaveTo', 'returnFrom', 'returnTo'] as const) {
      const v = q.get(k);
      if (v && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v)) this[k] = v;
    }
    this.maxFlightH = num('flight', FLIGHT_MIN_H, FLIGHT_MAX_H) ?? this.maxFlightH;
    this.maxPrice = num('price', 20, 2000) ?? this.maxPrice;
    this.popMin = num('popMin', POP_MIN, POP_MAX) ?? this.popMin;
    this.popMax = num('popMax', POP_MIN, POP_MAX) ?? this.popMax;
    this.maxTaxi = num('taxi', 5, 180) ?? this.maxTaxi;
    this.maxTrain = num('train', 10, 125) ?? this.maxTrain;
    this.minTemp = num('temp', -10, 35) ?? this.minTemp;
    this.maxRain = num('rain', 0, 20) ?? this.maxRain;
    const cost = num('cost', 1, 3);
    if (cost) this.maxCost = Math.round(cost) as 1 | 2 | 3;
    const mode = q.get('countryMode');
    if (mode === 'only' || mode === 'block') this.countryMode = mode;
    if (q.has('countries')) this.countries = list('countries').filter((c) => c.length === 2);
    const view = q.get('view');
    if (view === 'airports' || view === 'cities' || view === 'pairs') this.view = view;
    this.world = q.get('world') === '1';
    this.direct = q.get('direct') !== '0';
  }

  toQuery(): string {
    const q = new URLSearchParams();
    q.set('from', this.origins.join(','));
    q.set('leaveFrom', this.leaveFrom);
    q.set('leaveTo', this.leaveTo);
    q.set('returnFrom', this.returnFrom);
    q.set('returnTo', this.returnTo);
    q.set('flight', String(this.maxFlightH));
    q.set('price', String(this.maxPrice));
    q.set('popMin', String(this.popMin));
    q.set('popMax', String(this.popMax));
    q.set('taxi', String(this.maxTaxi));
    if (this.maxTrain < 125) q.set('train', String(this.maxTrain));
    if (this.minTemp > -10) q.set('temp', String(this.minTemp));
    if (this.maxRain < 20) q.set('rain', String(this.maxRain));
    if (this.maxCost < 3) q.set('cost', String(this.maxCost));
    q.set('countryMode', this.countryMode);
    if (this.countries.length) q.set('countries', this.countries.join(','));
    q.set('view', this.view);
    if (this.world) q.set('world', '1');
    if (!this.direct) q.set('direct', '0');
    return q.toString();
  }
}

export const filters = new Filters();
