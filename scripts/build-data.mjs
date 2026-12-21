// Builds the static data files in public/data from free, open sources.
//   Airports: OurAirports (public domain)            https://ourairports.com/data/
//   Cities:   Natural Earth populated places (PD)    https://www.naturalearthdata.com/
//   Map:      Natural Earth via world-atlas (PD)
// Run: npm run data
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'data');
fs.mkdirSync(out, { recursive: true });

const AIRPORTS_URL = 'https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv';
const PLACES_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson';

const MIN_CITY_POP = 20000;
const MAX_PAIR_KM = 120; // cities further than this from an airport are not paired with it

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

// Minimal CSV parser that handles quoted fields.
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
function km(lat1, lon1, lat2, lon2) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
const r3 = (n) => Math.round(n * 1000) / 1000;

console.log('Downloading airports…');
const airportsRaw = parseCsv(await get(AIRPORTS_URL));
const airports = airportsRaw
  .filter((a) => (a.type === 'large_airport' || a.type === 'medium_airport') && a.scheduled_service === 'yes' && /^[A-Z]{3}$/.test(a.iata_code || ''))
  .map((a) => ({
    iata: a.iata_code,
    name: a.name,
    town: a.municipality || '',
    cc: a.iso_country,
    lat: r3(+a.latitude_deg),
    lon: r3(+a.longitude_deg),
    big: a.type === 'large_airport' ? 1 : 0,
  }))
  .sort((a, b) => a.iata.localeCompare(b.iata));
console.log(`  ${airports.length} airports with scheduled flights`);

console.log('Downloading cities…');
const places = JSON.parse(await get(PLACES_URL)).features.map((f) => f.properties);
const cities = places
  .filter((p) => p.pop_max >= MIN_CITY_POP && p.iso_a2 && p.iso_a2 !== '-99')
  .map((p) => ({ name: p.nameascii === p.name ? p.name : p.name || p.nameascii, cc: p.iso_a2, lat: r3(p.latitude), lon: r3(p.longitude), pop: p.pop_max }))
  .sort((a, b) => b.pop - a.pop);
console.log(`  ${cities.length} cities over ${MIN_CITY_POP.toLocaleString()} people`);

console.log('Pairing cities with nearby airports…');
// Bucket airports by 1-degree cells to keep this fast.
const grid = new Map();
airports.forEach((a, i) => {
  const k = `${Math.floor(a.lat)},${Math.floor(a.lon)}`;
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(i);
});
const pairs = [];
cities.forEach((c, ci) => {
  const la = Math.floor(c.lat), lo = Math.floor(c.lon);
  const dLon = Math.min(10, Math.ceil(2 / Math.max(0.15, Math.cos(rad(c.lat)))));
  for (let y = la - 2; y <= la + 2; y++)
    for (let x = lo - dLon; x <= lo + dLon; x++) {
      const wrapped = ((x + 180) % 360 + 360) % 360 - 180;
      for (const ai of grid.get(`${y},${wrapped}`) || []) {
        const a = airports[ai];
        const d = km(c.lat, c.lon, a.lat, a.lon);
        if (d <= MAX_PAIR_KM) pairs.push([ci, ai, Math.round(d)]);
      }
    }
});
console.log(`  ${pairs.length} airport–city pairs`);

// Compact column format keeps the files small.
fs.writeFileSync(path.join(out, 'airports.json'), JSON.stringify({
  cols: ['iata', 'name', 'town', 'cc', 'lat', 'lon', 'big'],
  rows: airports.map((a) => [a.iata, a.name, a.town, a.cc, a.lat, a.lon, a.big]),
}));
fs.writeFileSync(path.join(out, 'cities.json'), JSON.stringify({
  cols: ['name', 'cc', 'lat', 'lon', 'pop'],
  rows: cities.map((c) => [c.name, c.cc, c.lat, c.lon, c.pop]),
}));
fs.writeFileSync(path.join(out, 'pairs.json'), JSON.stringify(pairs));
fs.copyFileSync(path.join(root, 'node_modules', 'world-atlas', 'countries-110m.json'), path.join(out, 'world-110m.json'));

for (const f of fs.readdirSync(out)) console.log(`  ${f}: ${(fs.statSync(path.join(out, f)).size / 1024).toFixed(0)} KB`);
