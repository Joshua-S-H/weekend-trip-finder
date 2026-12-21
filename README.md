# Weekend Trip Finder

Pick a trip away without the overwhelm. Choose where you fly from, set your leave and return windows, slide the flight and city filters, and a screenprint-style world map lights up the airports and cities that fit. A table under the map lists every airport and city pair.

Plan: [docs/PLAN.md](docs/PLAN.md) · Going live: [docs/SETUP.md](docs/SETUP.md)

## What works in this first version

- World map (Natural Earth) that zooms out automatically as max flight time grows, plus a "Whole world" switch, scroll/pinch zoom and numbered bubbles that group nearby places
- 3,200+ airports with scheduled flights (OurAirports) and 5,400+ cities over 20k people (Natural Earth)
- Flights card: fly from London (any) or any UK airport, leave and return date-time windows, max flight time
- Cities card: city size, max taxi time, country block list or allow list
- Airports / Cities / Pairs views, and a sortable pairs table that highlights the pair on the map
- Every filter is kept in the URL, so links can be shared
- Phone layout with Flights and Cities tabs

Flight and taxi times are **estimates from distance** for now. Live prices and exact flight times (SerpApi), train times, weather and cost level are next.

## Run it

```bash
npm install
npm run dev      # local dev server
npm run build    # static site in dist/
npm run check    # type check
npm run data     # rebuild public/data from OurAirports and Natural Earth
```
