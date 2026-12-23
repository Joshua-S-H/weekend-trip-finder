<script lang="ts">
  import Card from './Card.svelte';
  import Slider from './Slider.svelte';
  import type { Airport } from '../lib/data';
  import { filters, LONDON, LONDON_ANY, FLIGHT_MIN_H, FLIGHT_MAX_H } from '../lib/filters.svelte';
  import { formatHours } from '../lib/geo';
  import { live } from '../lib/live.svelte';
  import LivePanel from './LivePanel.svelte';

  let { ukAirports }: { ukAirports: Airport[] } = $props();

  const label = (code: string) =>
    code === LONDON_ANY ? 'London (any)' : (ukAirports.find((a) => a.iata === code)?.town || code);
  const addable = $derived(
    ukAirports.filter((a) => !filters.origins.includes(a.iata) && !(filters.origins.includes(LONDON_ANY) && LONDON.includes(a.iata))),
  );

  function add(e: Event) {
    const sel = e.target as HTMLSelectElement;
    if (sel.value) filters.origins = [...filters.origins, sel.value];
    sel.value = '';
  }
  function remove(code: string) {
    const next = filters.origins.filter((o) => o !== code);
    filters.origins = next.length ? next : [LONDON_ANY];
  }
</script>

<Card title="Flights" kind="flights">
  <fieldset>
    <legend>Flying from</legend>
    <div class="chips">
      {#each filters.origins as code (code)}
        <button type="button" class="chip on" onclick={() => remove(code)} aria-label="Remove {label(code)}">
          {label(code)}{#if filters.origins.length > 1}<span aria-hidden="true"> ×</span>{/if}
        </button>
      {/each}
      <select class="chip add" onchange={add} aria-label="Add a UK airport">
        <option value="">+ airport</option>
        {#if !filters.origins.includes(LONDON_ANY)}<option value={LONDON_ANY}>London (any)</option>{/if}
        {#each addable as a (a.iata)}
          <option value={a.iata}>{a.town || a.name} ({a.iata})</option>
        {/each}
      </select>
    </div>
  </fieldset>

  <fieldset>
    <legend>Leave between</legend>
    <div class="dates">
      <label><span>From</span><input type="datetime-local" bind:value={filters.leaveFrom} /></label>
      <label><span>To</span><input type="datetime-local" bind:value={filters.leaveTo} min={filters.leaveFrom} /></label>
    </div>
  </fieldset>

  <fieldset>
    <legend>Arrive back home between</legend>
    <div class="dates">
      <label><span>From</span><input type="datetime-local" bind:value={filters.returnFrom} min={filters.leaveFrom} /></label>
      <label><span>To</span><input type="datetime-local" bind:value={filters.returnTo} min={filters.returnFrom} /></label>
    </div>
  </fieldset>

  <LivePanel from={filters.originCodes} out={filters.leaveFrom.slice(0, 10)} back={filters.returnFrom.slice(0, 10)} direct={filters.direct} />

  <Slider
    label="Max flight time"
    display="{live.results ? '' : '≈ '}{formatHours(filters.maxFlightH)}"
    min={FLIGHT_MIN_H}
    max={FLIGHT_MAX_H}
    step={0.25}
    bind:value={filters.maxFlightH}
  />

  <label class="tick"><input type="checkbox" bind:checked={filters.direct} /> Direct flights only</label>

  {#if live.results}
    <Slider label="Max return price" display="£{filters.maxPrice}" min={20} max={1000} step={10} bind:value={filters.maxPrice} />
    <p class="small">Prices are per person, return, from Google Flights: the cheapest at any time of day on the first day of each window. Press “Check times” in the table to find flights inside your times.</p>
  {:else}
    <Slider label="Max return price" display="—" min={20} max={1000} value={filters.maxPrice} disabled note="Get live prices above to use this." />
    <p class="small">Flight times are estimates from distance until live prices are loaded.</p>
  {/if}
</Card>

<style>
  .tick {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 700;
    font-size: 14px;
    cursor: pointer;
  }
  .tick input {
    width: 18px;
    height: 18px;
    accent-color: var(--ink);
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  legend {
    font-size: 13px;
    padding: 0;
    margin-bottom: 6px;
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
  .chip.on {
    background: var(--ochre);
    font-weight: 700;
  }
  .chip.add {
    max-width: 150px;
    border-style: dashed;
  }
  .dates {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 13px;
  }
  .dates label {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr);
    align-items: center;
  }
  .dates input {
    width: 100%;
    min-height: 36px;
    padding: 4px 6px;
    border: 2px solid var(--ink);
    background: var(--paper);
    font-size: 13px;
  }
  .small {
    margin: 0;
    font-size: 12px;
    color: var(--ink-soft);
  }
</style>
