<script lang="ts">
  import Card from './Card.svelte';
  import Slider from './Slider.svelte';
  import { countryName } from '../lib/data';
  import { filters, POP_MIN, POP_MAX } from '../lib/filters.svelte';
  import { formatPop } from '../lib/geo';

  import { weather, cost, COST_LABEL } from '../lib/extras.svelte';
  import { TRAIN_ANY, TEMP_ANY, RAIN_ANY } from '../lib/match';

  let { countryCodes, routesReady }: { countryCodes: string[]; routesReady: number } = $props();
  const costOptions: [1 | 2 | 3, string][] = [
    [1, 'Cheaper than UK'],
    [2, 'Up to UK prices'],
    [3, 'Any'],
  ];

  // Population uses a log scale so small towns and megacities both fit on one slider.
  const STEPS = 100;
  const toStep = (pop: number) => Math.round((Math.log(pop / POP_MIN) / Math.log(POP_MAX / POP_MIN)) * STEPS);
  const fromStep = (s: number) => {
    const raw = POP_MIN * Math.pow(POP_MAX / POP_MIN, s / STEPS);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1);
    return Math.round(raw / mag) * mag;
  };
  let lo = $state(toStep(filters.popMin));
  let hi = $state(toStep(filters.popMax));
  // Only write back when a thumb actually moved, so values from a shared link stay exact.
  $effect(() => {
    if (lo !== toStep(filters.popMin)) filters.popMin = lo === 0 ? POP_MIN : fromStep(lo);
    if (hi !== toStep(filters.popMax)) filters.popMax = hi === STEPS ? POP_MAX : fromStep(hi);
  });
  const popLabel = $derived(`${formatPop(filters.popMin)} – ${hi === STEPS ? 'any' : formatPop(filters.popMax)}`);

  const options = $derived(
    countryCodes
      .filter((c) => !filters.countries.includes(c))
      .map((c) => ({ c, name: countryName(c) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
  function add(e: Event) {
    const sel = e.target as HTMLSelectElement;
    if (sel.value) filters.countries = [...filters.countries, sel.value];
    sel.value = '';
  }
</script>

<Card title="Cities" kind="cities">
  <Slider label="City size" display={popLabel} min={0} max={STEPS} bind:value={lo} bind:high={hi} />
  <Slider label="Max taxi from airport" display="{filters.maxTaxi} min" min={10} max={120} step={5} bind:value={filters.maxTaxi} />
  {#if routesReady > 0}
    <Slider
      label="Max train or bus from airport"
      display={filters.maxTrain >= TRAIN_ANY ? 'any' : `${filters.maxTrain} min`}
      min={10}
      max={TRAIN_ANY}
      step={5}
      bind:value={filters.maxTrain}
      note={filters.maxTrain < TRAIN_ANY ? 'Hides cities with no public transport from the airport.' : undefined}
    />
  {:else}
    <Slider label="Max train or bus from airport" display="—" min={10} max={TRAIN_ANY} value={TRAIN_ANY} disabled note="Train times are still being worked out in the background." />
  {/if}
  <p class="small">{routesReady > 0 ? `Real taxi and train times for ${routesReady.toLocaleString()} airports so far; the rest are estimates.` : 'Taxi times are estimates from distance for now.'}</p>

  <Slider label="Warmest part of the day at least" display={filters.minTemp <= TEMP_ANY ? 'any' : `${filters.minTemp}°C`} min={TEMP_ANY} max={35} bind:value={filters.minTemp} />
  <Slider
    label="Rain at most"
    display={filters.maxRain >= RAIN_ANY ? 'any' : `${filters.maxRain} mm a day`}
    min={0}
    max={RAIN_ANY}
    bind:value={filters.maxRain}
    note={weather.failed
      ? 'Couldn’t load the weather just now.'
      : weather.busy
        ? 'Loading weather…'
        : weather.typical
          ? 'Too far ahead for a forecast, so this uses the same dates last year.'
          : 'Forecast for your dates, from Open-Meteo.'}
  />

  <fieldset>
    <legend>Cost of a trip there</legend>
    <div class="mode" role="radiogroup" aria-label="Cost level">
      {#each costOptions as [v, label] (v)}
        <label class={{ on: filters.maxCost === v }}><input type="radio" value={v} bind:group={filters.maxCost} /> {label}</label>
      {/each}
    </div>
    <p class="small">{cost.failed ? 'Cost levels aren’t available right now.' : `Country price levels vs the UK (${COST_LABEL[1]} cheaper, ${COST_LABEL[2]} similar, ${COST_LABEL[3]} pricier), from the World Bank.`}</p>
  </fieldset>

  <fieldset>
    <legend>Countries</legend>
    <div class="mode" role="radiogroup" aria-label="How the country list works">
      <label class={{ on: filters.countryMode === 'block' }}><input type="radio" value="block" bind:group={filters.countryMode} /> Block these</label>
      <label class={{ on: filters.countryMode === 'only' }}><input type="radio" value="only" bind:group={filters.countryMode} /> Only these</label>
    </div>
    <div class="chips">
      {#each filters.countries as c (c)}
        <button type="button" class="chip" onclick={() => (filters.countries = filters.countries.filter((x) => x !== c))} aria-label="Remove {countryName(c)}">
          {countryName(c)}<span aria-hidden="true"> ×</span>
        </button>
      {/each}
      <select class="chip add" onchange={add} aria-label="Add a country">
        <option value="">+ country</option>
        {#each options as o (o.c)}<option value={o.c}>{o.name}</option>{/each}
      </select>
    </div>
    {#if filters.countryMode === 'only' && filters.countries.length === 0}
      <p class="small">Add at least one country, or every country counts.</p>
    {/if}
  </fieldset>
</Card>

<style>
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  legend {
    font-size: 13px;
    padding: 0;
    margin-bottom: 6px;
  }
  .mode {
    display: flex;
    border: 2px solid var(--ink);
    align-self: flex-start;
  }
  .mode label {
    padding: 6px 10px;
    font-size: 13px;
    cursor: pointer;
  }
  .mode label.on {
    background: var(--ink);
    color: var(--paper);
    font-weight: 700;
  }
  .mode input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  .mode label:has(input:focus-visible) {
    outline: 3px solid var(--red);
    outline-offset: 2px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chip {
    min-height: 34px;
    padding: 4px 10px;
    font-size: 13px;
    border: 2px solid var(--ink);
    background: transparent;
    cursor: pointer;
  }
  .chip.add {
    max-width: 150px;
    border-style: dashed;
  }
  .small {
    margin: 0;
    font-size: 12px;
    color: var(--ink-soft);
  }
</style>
