# Weekend Trip Finder: plan (draft v1)

Status: draft, waiting on answers to the open questions at the bottom. Anything marked **(assumed)** is a guess to be confirmed.

## 1. What we're building

A one-page website for picking a weekend away from the UK. You pick your home airport(s), drag a handful of sliders, and a stylised map of Europe reacts instantly: airports and cities that fit glow, the rest fade out.

Success looks like: from opening the page to a shortlist of 3 to 5 places in under a minute.

## 2. Core user flow

1. **Choose origin.** Chip picker: LHR, LGW, STN, LTN, LCY, SEN, or "All London" (selects all six). Other UK airports later **(assumed)**.
2. **Choose the weekend.** Default to next weekend; let people pick another one.
3. **Filter flights**
   - Max price (return, per person)
   - Max flight time (one way)
   - Outbound departure window (e.g. Fri 17:00 to 22:00)
   - Return departure window (e.g. Sun 15:00 to 21:00)
4. **Filter destinations**
   - City population range (small towns to big capitals)
   - Max ground travel time from the arrival airport to the city
5. **Choose what the map shows** (toggle): valid airports, valid cities, or valid airport-to-city pairs (drawn as short connecting lines).
6. **Click anything** for a card: cheapest flight, times, city blurb, onward travel time, and a link out to book.

## 3. Data

| Data | Source | Notes |
|---|---|---|
| Airports (location, codes) | [OurAirports](https://ourairports.com/data/) (public domain) | Filter to scheduled-service airports |
| Cities and population | [GeoNames](https://www.geonames.org/) `cities15000` (CC BY) | Need attribution in footer |
| Airport to city ground time | Pre-computed once | Start with distance-based estimate, upgrade to real road/rail times later |
| Flight prices and times | See below | The hard part |
| Base map shapes | [Natural Earth](https://www.naturalearthdata.com/) 1:50m (public domain) | Simplified further for the look |

### Flight data: the main risk

There's no fully free, real-time flight price API any more. Amadeus closed its free Self-Service API in July 2026. Options:

- **Travelpayouts / Aviasales Data API (recommended to try first).** Free with an affiliate account. Returns cached prices found by real users in the last few days, including departure dates and times. Not live, but good enough for "what's roughly cheap this weekend". Booking links earn a small commission, which could cover any future costs.
- **Paid search APIs** (SerpApi Google Flights, Duffel, etc.). Live and accurate, but cost money per search.
- **Schedules only, no prices.** Free-ish, but loses the price slider.

Approach: a nightly GitHub Action fetches cached prices for each origin airport to every destination for the next few weekends, and writes one compact JSON file per weekend into the site. The browser filters everything locally, so sliders feel instant and there's no server to pay for.

## 4. Architecture

- **Static site**, no backend. Built with Vite + Svelte + TypeScript **(assumed)**: small bundles, simple reactive state for the sliders.
- **Map**: SVG drawn with d3-geo from Natural Earth shapes, not a tile map. This gives full control over the look (flat colours, hand-drawn feel, chunky outlines) and makes the glow/fade animations easy. Zoom and pan limited to Europe and North Africa.
- **Data pipeline**: Node scripts in `scripts/` that build `public/data/*.json` (airports, cities, airport-city pairs, flights per weekend). Run by GitHub Actions on a schedule.
- **Filtering**: all in the browser. A few thousand airport-city pairs and a few thousand flights filter in milliseconds.

## 5. Hosting (free)

- **Cloudflare Pages (recommended)** or GitHub Pages. Both free for a static site. Cloudflare Pages works with a private repo on the free plan and gives preview links for each branch; GitHub Pages needs the repo to be public on a free account.
- **GitHub Actions** runs the nightly data refresh for free (well within the free minutes).
- The Travelpayouts API key lives in GitHub Actions secrets and never reaches the browser.

## 6. Look and feel (direction to confirm)

Aim: feels like a travel poster or a board game map, not a dashboard.

- Flat, slightly textured sea and land with a limited palette (3 to 5 colours), countries without heavy borders.
- Airports as chunky pins or stamps; valid ones pop and bounce in, invalid ones shrink to faint dots.
- Characterful display font for headings, clean readable font for numbers.
- Sliders styled like physical controls (luggage tags, ticket stubs, or dials), not default range inputs.
- Avoid the generic look: no purple gradients, no glassy cards, no emoji icons, no centred hero with a big call-to-action.

## 7. Milestones

1. **Skeleton**: repo, Vite app, deploy to hosting, CI. Empty map on screen.
2. **Map style**: base map in the chosen style, airports plotted. Review the look before building on it.
3. **Static data**: airports, cities, airport-city pairs with ground times; population and ground-time sliders working.
4. **Flight data**: pipeline fetching cached prices; origin picker, price, duration and time-window filters.
5. **View modes and detail cards**: airports / cities / pairs toggle, click-through cards, booking links.
6. **Polish**: animations, mobile layout, performance, attribution footer, nicer domain if wanted.

## 8. Open questions

Tracked in the project thread; answers will be folded back into this plan.
