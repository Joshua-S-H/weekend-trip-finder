<script lang="ts">
  import { untrack } from 'svelte';
  import { loadData, type TripData } from './lib/data';
  import { filters, type View } from './lib/filters.svelte';
  import { match } from './lib/match';
  import { live, hourWindow } from './lib/live.svelte';
  import { weather, cost } from './lib/extras.svelte';
  import MapView from './components/MapView.svelte';
  import FlightsCard from './components/FlightsCard.svelte';
  import CitiesCard from './components/CitiesCard.svelte';
  import PairsTable from './components/PairsTable.svelte';

  let data = $state<TripData | null>(null);
  let error = $state('');
  let hovered = $state<string | null>(null);
  let drawer = $state<'flights' | 'cities' | null>(null);
  let copied = $state(false);

  loadData().then((d) => (data = d)).catch((e) => (error = String(e.message ?? e)));
  live.refreshStatus();
  cost.load();

  // When the airports or dates change, pick up saved live results for free (never spends a search).
  $effect(() => {
    const from = filters.originCodes;
    const out = filters.leaveFrom.slice(0, 10);
    const back = filters.returnFrom.slice(0, 10);
    const direct = filters.direct;
    if (live.status === 'ready' && out && back) untrack(() => live.search(from, out, back, direct, true));
  });
  const liveNow = $derived(
    live.results && live.searchKey === `${filters.originCodes.join(',')}|${filters.leaveFrom.slice(0, 10)}|${filters.returnFrom.slice(0, 10)}|${filters.direct ? 'd' : 'a'}`
      ? live.results
      : null,
  );

  const result = $derived(
    data
      ? match(data, {
          originCodes: filters.originCodes,
          maxFlightH: filters.maxFlightH,
          popMin: filters.popMin,
          popMax: filters.popMax,
          maxTaxi: filters.maxTaxi,
          countryMode: filters.countryMode,
          countries: filters.countries,
          live: liveNow,
          maxPrice: filters.maxPrice,
          direct: filters.direct,
          maxTrain: filters.maxTrain,
          weather: weather.byCity,
          minTemp: filters.minTemp,
          maxRain: filters.maxRain,
          costRel: cost.relative,
          maxCost: filters.maxCost,
          timeCheck: (iata) => {
            const c = live.times.get(live.timesKey(`${windows}|${filters.direct ? 'd' : 'a'}`, iata));
            return c && c !== 'busy' && !('error' in c) ? c : undefined;
          },
        })
      : null,
  );

  // "leave Fri 25 Dec 17:00 to Sat 26 Dec 10:00, home Sun 27 Dec 15:00 to Mon 28 Dec 09:00"
  const when = (iso: string) =>
    iso ? `${new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${iso.slice(11, 16)}` : '';
  const tripLabel = $derived(
    `from ${filters.origins.map((o) => (o === 'LON' ? 'London' : o)).join('/')}, leave ${when(filters.leaveFrom)} to ${when(filters.leaveTo)}, home ${when(filters.returnFrom)} to ${when(filters.returnTo)}`,
  );

  // Hour windows for exact-time checks, from the leave and return date-times.
  const windows = $derived(`${hourWindow(filters.leaveFrom, filters.leaveTo)}|${hourWindow(filters.returnFrom, filters.returnTo)}`);
  function checkMany(iatas: string[]) {
    const [ot, rt] = windows.split('|');
    return live.checkBatch(filters.originCodes, iatas, filters.leaveFrom.slice(0, 10), filters.returnFrom.slice(0, 10), ot, rt, filters.direct);
  }
  const checkTimes = (iata: string) => checkMany([iata]);

  // Load weather for the cities that pass every other filter (debounced, only what's missing).
  let weatherTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const cands = result?.weatherCandidates ?? [];
    const start = filters.leaveFrom.slice(0, 10);
    const end = filters.returnTo.slice(0, 10);
    clearTimeout(weatherTimer);
    weatherTimer = setTimeout(() => untrack(() => weather.load(cands, start, end)), 600);
  });
  const routesReady = $derived(data ? new Set([...data.routes.keys()].map((k) => k.split('|')[0])).size : 0);

  const ukAirports = $derived(data ? data.airports.filter((a) => a.cc === 'GB').sort((a, b) => (a.town || a.name).localeCompare(b.town || b.name)) : []);
  const countryCodes = $derived(data ? [...new Set(data.cities.map((c) => c.cc))] : []);

  // Keep the address bar in step with the filters so it can be shared.
  $effect(() => {
    const q = filters.toQuery();
    try {
      history.replaceState(null, '', `${location.pathname}?${q}`);
    } catch {
      // Some embedded previews don't allow changing the address; sharing still works where it's hosted.
    }
  });

  async function share() {
    try {
      await navigator.clipboard.writeText(location.href);
      copied = true;
    } catch {
      return;
    }
    setTimeout(() => (copied = false), 2000);
  }

  const views: [View, string][] = [
    ['airports', 'Airports'],
    ['cities', 'Cities'],
    ['pairs', 'Pairs'],
  ];
</script>

<div class="page">
  <header class="top">
    <div class="title">
      <h1>See the world by the weekend</h1>
      <p>Set your flights and the kind of city you want. The map keeps only what fits.</p>
    </div>
    <div class="actions">
      {#if result}
        <p class="count" aria-live="polite">{result.airportCount.toLocaleString()} airports · {result.cityCount.toLocaleString()} cities</p>
      {/if}
      <div class="views" role="group" aria-label="Show on map">
        {#each views as [v, label] (v)}
          <button type="button" aria-pressed={filters.view === v} onclick={() => (filters.view = v)}>{label}</button>
        {/each}
      </div>
      <button type="button" class="share" onclick={share}>{copied ? 'Link copied' : 'Copy share link'}</button>
    </div>
  </header>

  {#if error}
    <p class="status">Couldn't load the map data: {error}</p>
  {:else if !data || !result}
    <p class="status">Loading airports and cities…</p>
  {:else}
    <main class="layout">
      <div class="mapwrap">
        <MapView {data} {result} view={filters.view} maxFlightH={filters.maxFlightH} bind:world={filters.world} {hovered} />
      </div>

      <div class="drawer-tabs" role="group" aria-label="Filters">
        <button type="button" aria-expanded={drawer === 'flights'} onclick={() => (drawer = drawer === 'flights' ? null : 'flights')}>Flights</button>
        <button type="button" aria-expanded={drawer === 'cities'} onclick={() => (drawer = drawer === 'cities' ? null : 'cities')}>Cities</button>
      </div>
      <div class={['filters', { 'open-flights': drawer === 'flights', 'open-cities': drawer === 'cities' }]}>
        <div class="f-flights"><FlightsCard {ukAirports} /></div>
        <div class="f-cities"><CitiesCard {countryCodes} {routesReady} /></div>
      </div>
    </main>

    <PairsTable
      pairs={result.pairs}
      live={!!liveNow}
      bind:hovered
      checkState={(iata) => live.times.get(live.timesKey(`${windows}|${filters.direct ? 'd' : 'a'}`, iata))}
      onCheck={checkTimes}
      onCheckMany={checkMany}
      searchesLeft={Math.min(live.left, live.deviceLeft)}
      canCheck={live.status === 'ready' && live.left > 1 && live.deviceLeft > 1}
      {tripLabel}
      blockedNote={live.status === 'locked'
        ? 'Enter the passcode in the Flights panel to check flight times.'
        : live.left === 0
          ? 'This month’s searches are used up. They reset on the 1st; saved results still work.'
          : live.deviceLeft === 0
            ? 'You’ve used today’s searches on this device. They reset at midnight; saved results still work.'
            : live.left + live.deviceLeft > 0 && Math.min(live.left, live.deviceLeft) < 2
              ? 'Only 1 search left, and a check needs 2.'
              : ''}
    />
  {/if}

  <footer>
    <p>
      Without live prices, flight times are estimates from distance; taxi times marked ≈ are estimates too. Prices from Google Flights via SerpApi; weather from Open-Meteo; cost levels from the World Bank; taxi and train times from Transitous.
      Airports from <a href="https://ourairports.com/data/">OurAirports</a>; cities and map from <a href="https://www.naturalearthdata.com/">Natural Earth</a>.
    </p>
  </footer>
</div>

<style>
  .page {
    max-width: 1440px;
    margin: 0 auto;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px 24px;
  }
  .title {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  h1 {
    font-size: clamp(28px, 4vw, 44px);
    line-height: 1;
    color: var(--red);
  }
  .title p {
    margin: 0;
    color: var(--ink-soft);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .count {
    margin: 0 6px 0 0;
    font-weight: 700;
  }
  .views {
    display: flex;
  }
  .views button,
  .share,
  .drawer-tabs button {
    min-height: 44px;
    padding: 0 14px;
    border: 3px solid var(--ink);
    background: transparent;
    font-weight: 700;
    cursor: pointer;
  }
  .views button + button {
    border-left: 0;
  }
  .views button[aria-pressed='true'] {
    background: var(--ink);
    color: var(--paper);
  }
  .share {
    background: var(--ochre);
  }
  .status {
    padding: 40px;
    border: 4px dashed var(--ink);
    font-size: 18px;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px 300px;
    gap: 20px;
    align-items: start;
  }
  .mapwrap {
    height: min(78vh, 760px);
    position: sticky;
    top: 20px;
  }
  .filters {
    display: contents;
  }
  .drawer-tabs {
    display: none;
  }
  footer p {
    margin: 0;
    font-size: 12px;
    color: var(--ink-soft);
  }

  @media (max-width: 1100px) {
    .layout {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }
    .mapwrap {
      grid-column: 1 / -1;
      position: static;
      height: 62vh;
    }
  }

  /* Phones: map first, filters tucked into open/close tabs. */
  @media (max-width: 700px) {
    .page {
      padding: 12px;
      gap: 14px;
    }
    .layout {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 0;
    }
    .mapwrap {
      height: 58vh;
    }
    .drawer-tabs {
      display: flex;
      gap: 8px;
      position: sticky;
      bottom: 0;
      z-index: 2;
      padding: 10px 0;
      background: var(--paper);
    }
    .drawer-tabs button {
      flex: 1;
    }
    .drawer-tabs button[aria-expanded='true'] {
      background: var(--ink);
      color: var(--paper);
    }
    .filters {
      display: block;
    }
    .f-flights,
    .f-cities {
      display: none;
    }
    .open-flights .f-flights,
    .open-cities .f-cities {
      display: block;
    }
  }
</style>
