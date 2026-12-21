# Weekend Trip Finder: plan (draft v3)

Status: draft v3, updated with Joshua's answers. Not building yet: waiting for Joshua's go. Anything marked **(assumed)** is a guess to be confirmed.

## 1. What we're building

A one-page website for picking a trip away from the UK: a weekend, a long weekend or a couple of weeks. You pick your home airport(s), drag a handful of sliders, and a stylised map of Europe reacts instantly: airports and cities that fit glow, the rest fade out.

Success looks like: from opening the page to a shortlist of 3 to 5 places in under a minute.

## 2. Decisions so far (from Joshua, 21 Dec 2026)

- Prices must be **fresh**, and the site must **not add anything on top** (no affiliate markup; links go to Google Flights / the airline).
- **Just for Joshua and friends**, not public. Repo stays private.
- Origins: **any UK airport**, with **"London (any)" as the default**.
- **No fixed trip length.** The user sets a leave window (date and time from / to) and a return window (date and time from / to). Weekends, long weekends and multi-week trips all work the same way.
- Ground travel from airport to city: **taxi time and train time**, both shown.
- Must **work on phones**; filters can collapse into an open/close drawer.
- **Shareable links** that carry the filters.
- **Weather is a should-have**, as a city filter.
- Cities also need a **price filter** and a **country block list / allow list**.
- Look: **screenprint travel poster** (Poster 3 on https://claude.ai/artifact/5NScTdDiXwmBbjxpFH72ud, page "Round 2"): four flat inks, halftone sea, Alfa Slab One + Archivo.
- **Whole world, not just Europe.** The map zooms out automatically as the max flight time goes up (see section 7).
- **Protect the 250 free searches** (see section 6a).
- Flight filters and city filters are **clearly split** (separate Flights and Cities cards).
- Pairs also shown in a **results table under the map** (one row per airport + city, sortable, hover lights the map, copy link, CSV).
- When zoomed far out, matching airports **group into numbered bubbles**; labels hide until zoomed in.

## 3. Core user flow

1. **Choose origin.** Chip picker, default "London (any)" (LHR, LGW, STN, LTN, LCY, SEN). Add any other UK airport.
2. **Set the windows:** leave between a date-time and a date-time (e.g. Fri 9 Jan 17:00 to Sat 10 Jan 10:00), and arrive back home between a date-time and a date-time (e.g. Sun 11 Jan 15:00 to Mon 12 Jan 09:00). Windows can span several days. Quick presets: this weekend, next weekend, long weekend.
3. **Filter flights:** max return price, max flight time.
4. **Filter cities:** population range, max taxi time and/or max train time from the airport, cost level, weather (min temperature, rain), country allow list or block list.
5. **Choose what the map shows:** valid airports, valid cities, or valid airport-to-city pairs.
6. **Results table** under the map lists every valid airport-city pair.
7. **Click anything** for a card: cheapest flight and times, taxi and train time, weather, cost level, link to book.
8. **Share:** the URL always holds the current filters, plus a copy-link button.

On phones the map fills the screen and filters live in a bottom drawer that opens and closes.

## 4. Data

| Data | Source | Cost | Notes |
|---|---|---|---|
| Airports | [OurAirports](https://ourairports.com/data/) | Free, public domain | Scheduled-service airports only |
| Cities, population, country | [GeoNames](https://www.geonames.org/) `cities15000` | Free, CC BY | Attribution in footer |
| Taxi time airport to city | [OpenRouteService](https://openrouteservice.org/) driving matrix | Free tier | Pre-computed once, stored as JSON |
| Train time airport to city | Google Routes API (transit), or [Transitous](https://transitous.org/api/) if the repo becomes open source | Free within monthly caps | Pre-computed once. Transitous only allows open-source, non-commercial projects |
| Weather | [Open-Meteo](https://open-meteo.com/) | Free for non-commercial use | Forecast up to 16 days ahead; past that, typical weather for the month |
| City cost level | See section 5 | Free | Eurostat for Europe, World Bank price levels elsewhere |
| Base map | [Natural Earth](https://www.naturalearthdata.com/) 1:110m | Free, public domain | Already very simplified, suits the fun style |
| Flight prices and times | See section 6 | Free tier, then paid | |

## 5. City price filter: options

Joshua wasn't sure what to measure city prices by. Options:

1. **Country price level (recommended to start).** Eurostat (and the World Bank, for outside Europe) publishes how expensive each European country is compared with the EU average, free and official. Shown as £ / ££ / £££. Downside: one value per country, so Paris and Lyon look the same.
2. **Typical hotel price for those dates.** The most useful number for a short trip, but it needs live hotel searches, which use API calls (SerpApi Google Hotels shares the same free quota as flights). Good as a "check hotels" button on the city card later.
3. **City cost-of-living index** (beer, coffee, meal prices). Fun and city-specific, but the good datasets (e.g. Numbeo) aren't free to reuse.

Plan: ship option 1, add option 2 on the city card if the quota allows.

## 6. Flight data: fresh prices, no markup

Amadeus closed its free Self-Service API in July 2026, and cached sources (like Travelpayouts) are days old, so they're out. Plan:

- **SerpApi Google Flights + Google Travel Explore.** Google's own prices, so nothing is added on top; booking goes through Google Flights to the airline. Free plan: 250 searches a month; Starter is $25/month for 1,000 if we outgrow it.
- **Two-step search to save quota:**
  1. *Explore:* one search per origin per date pair returns prices and flight lengths to many destinations at once. This paints the map.
  2. *Exact times:* a normal Google Flights search per destination, only for places that pass the price and duration filters, to check the leave/return windows. Done when the user opens a destination, or for the top few automatically.
- **Caching:** results kept for a few hours, so friends looking at the same dates share searches.
- **Fallback:** Duffel (airline prices, no markup) if SerpApi doesn't work out. Searches cost about $0.005 each past its free allowance.
- To test early: whether "London (any)" can be one Explore search or needs one per airport (6 searches), and how far Explore reaches (it can cover the whole world in one search, which makes worldwide coverage cheap).

## 6a. Protecting the 250 free searches

250 a month is about 8 a day, so searches must only happen when they add something.

**When a search happens**
- **Sliders never search.** Price, flight time, windows and all city filters work on data already loaded.
- **Explore** (paints the map) runs only when the origin or dates change and that combination isn't already cached.
- **Exact flight times** run only when someone presses "Check times" on a destination card or table row. Rows that haven't been checked show "times not checked yet" instead of being hidden by the time-window filter.

**Sharing and caching**
- One shared cache for everyone, keyed by origin + dates. Explore results kept 12 hours, exact times 6 hours. If a friend already looked at those dates, it costs nothing.
- **Windows that span several days** multiply the possible date pairs (e.g. leave Fri or Sat, return Sun or Mon = 4 pairs). Google Flights searches by date, so each date pair is a separate search. To keep this cheap: Explore uses the single most likely pair first (earliest leave day, latest return day) to paint the map, and the other pairs are only searched on "Check times". The search box shows how many searches a window will cost before it runs.
- **London (any)** is treated as one origin in the cache.
- Optional: a scheduled job each Thursday morning fetches next weekend (Fri to Sun) from London (any), so the most common view is always ready. Costs 1 to 6 searches a week.

**Hard limits** (enforced in the serverless function, stored in Workers KV)
- A monthly counter. The site shows "x of 250 searches left this month".
- Per device: 15 searches a day (device remembered by a cookie).
- Below 25 left: only cached results, no new searches until the month resets.
- Live searches need the shared passcode.

**Rough monthly budget**

| Use | Searches |
|---|---|
| Thursday pre-fetch, London (any) | up to 24 |
| Other origins or dates (Explore) | about 60 |
| "Check times" presses | about 140 |
| Kept spare | 25 |

If that's regularly too tight, SerpApi Starter is $25/month for 1,000.

## 7. Architecture

- **Static site** built with Vite + Svelte + TypeScript **(assumed)**.
- **Map:** SVG drawn with d3-geo from Natural Earth shapes (as in the style templates), so the look is fully ours and glow/fade animations are easy.
- **Worldwide, automatic:** the map's view follows the max flight time slider. Up to about 4 hours it shows Europe and North Africa; past that it eases out to a world view. A "whole world" switch overrides it. Far out, matching airports group into numbered bubbles.
- **Loading data by region:** airports and map shapes for the whole world are small (well under 1 MB), so they load up front. City data is split into region files (Europe, Americas, Asia, Africa, Oceania) and a region loads only when the view or flight time reaches it. Worldwide coverage costs no extra searches, because one Explore search already returns destinations everywhere.
- **One small Cloudflare Worker** (worker/index.ts, same Worker that serves the site) holds the SerpApi key, calls SerpApi and caches results in Workers KV. The key never reaches the browser.
- **Static data** (airports, cities, taxi/train times, cost levels) built by scripts in `scripts/` into `public/data/*.json`; rebuilt rarely. Taxi and train times are worked out for each airport and its nearby cities: Europe first, then the rest of the world, spread over a few runs to stay inside the free route-planner limits.
- **Filtering** happens in the browser, so sliders are instant.
- **Filters in the URL** (query string), which gives shareable links for free.

## 8. Hosting (free)

- **Cloudflare Workers** (static assets + API in one Worker), deployed by Workers Builds on every push to main.
- **Shared passcode** (Joshua found email login too much): the site is open, but live searches need one passcode word, typed once per device and remembered for a year. Stored as the `SITE_PASSCODE` Worker secret.
- Workers KV free tier covers the caching.

## 9. Look and feel

**Chosen: screenprint travel poster.** Inks: cream #EFE4CC, ink green #2E3B30, ochre #E3B448, poster red #B83A2B, halftone sea #6E9FB3. Type: Alfa Slab One for headings, Archivo for everything else. Flights and Cities filters in separate cards with coloured header bands. Whatever the pick: limited palette, characterful display font, custom sliders, no purple gradients, glassy cards or emoji.

## 10. Milestones

1. **Skeleton:** Vite app, Cloudflare Pages deploy behind Cloudflare Access, empty map on screen.
2. **Map style:** screenprint style, world map with auto zoom by flight time, airports plotted, mobile drawer layout.
3. **Static city data:** cities, population, taxi and train times, cost level, country allow/block list.
4. **Live flights:** serverless function, SerpApi Explore + "Check times", shared cache, search limits and counter, origin picker and flight filters.
5. **Weather** filter.
6. **View modes, detail cards, shareable links.**
7. **Polish:** animations, performance, attribution footer.

## 11. Still open

- OK to sign up for SerpApi (free plan) and Cloudflare (free) when we reach milestones 1 and 4?
