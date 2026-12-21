// Works out real taxi (car) and public-transport times from each airport to its
// nearby cities, using Transitous (https://transitous.org), the free and open
// public transport router. Results go to public/data/routes.json.
//
// Transitous asks API users to stay under about 720 routing requests a day, so
// this script is resumable: each run handles up to ROUTES_LIMIT airports (one
// request per airport), nearest to the UK first, and keeps what it already has.
// The GitHub Action in .github/workflows/routes.yml runs it once a day.
//
// Run: npm run routes            (ROUTES_LIMIT=300 by default)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'public', 'data');
const outFile = path.join(dataDir, 'routes.json');

const API = 'https://api.transitous.org/api/experimental/one-to-many-intermodal';
const USER_AGENT = 'weekend-trip-finder/0.3 (+https://github.com/Joshua-S-H/weekend-trip-finder)';
const LIMIT = Number(process.env.ROUTES_LIMIT) || 300;
const PAUSE_MS = 2000;
const MAX_TRAVEL_MIN = 180;

const read = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
const airports = read('airports.json').rows; // [iata, name, town, cc, lat, lon, big]
const cities = read('cities.json').rows; // [name, cc, lat, lon, pop]
const pairs = read('pairs.json'); // [cityIdx, airportIdx, km]

// routes.json: { done: { IATA: isoDate }, routes: { "IATA|City|CC": [carMin|null, transitMin|null] } }
const store = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : { done: {}, routes: {} };

const byAirport = new Map();
for (const [ci, ai] of pairs) {
  if (!byAirport.has(ai)) byAirport.set(ai, []);
  byAirport.get(ai).push(ci);
}

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
const km = (a, b) => {
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const LONDON = [51.5, -0.1];

const todo = [...byAirport.keys()]
  .filter((ai) => !store.done[airports[ai][0]])
  .sort((a, b) => km(LONDON, [airports[a][4], airports[a][5]]) - km(LONDON, [airports[b][4], airports[b][5]]))
  .slice(0, LIMIT);

// A typical Friday evening arrival, a couple of weeks out.
const when = new Date();
when.setUTCDate(when.getUTCDate() + 14 + ((5 - when.getUTCDay() + 7) % 7));
when.setUTCHours(18, 0, 0, 0);

console.log(`${Object.keys(store.done).length} airports done, ${todo.length} to do this run.`);
let ok = 0;
for (const ai of todo) {
  const [iata, , , , lat, lon] = airports[ai];
  // Big cities can have many neighbours; keep each request to a modest size.
  const cs = byAirport.get(ai).slice(0, 60);
  const q = new URLSearchParams({
    one: `${lat};${lon}`,
    many: cs.map((ci) => `${cities[ci][2]};${cities[ci][3]}`).join(','),
    time: when.toISOString(),
    maxTravelTime: String(MAX_TRAVEL_MIN),
    maxMatchingDistance: '1000',
    directMode: 'CAR',
    maxDirectTime: String(MAX_TRAVEL_MIN * 60),
    maxPreTransitTime: '1200',
    maxPostTransitTime: '1200',
  });
  try {
    const res = await fetch(`${API}?${q}`, { headers: { 'user-agent': USER_AGENT } });
    if (res.status === 429) {
      console.log('Rate limited; stopping for today.');
      break;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    cs.forEach((ci, i) => {
      const car = body.street_durations?.[i]?.duration;
      const transit = (body.transit_durations?.[i] || []).reduce((m, e) => Math.min(m, e.duration), Infinity);
      store.routes[`${iata}|${cities[ci][0]}|${cities[ci][1]}`] = [
        Number.isFinite(car) ? Math.round(car / 60) : null,
        Number.isFinite(transit) ? Math.round(transit / 60) : null,
      ];
    });
    store.done[iata] = new Date().toISOString().slice(0, 10);
    ok++;
  } catch (e) {
    console.log(`${iata}: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, PAUSE_MS));
}

fs.writeFileSync(outFile, JSON.stringify(store));
console.log(`Done ${ok} airports this run. ${Object.keys(store.done).length} of ${byAirport.size} airports have route times.`);
