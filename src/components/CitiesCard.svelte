<script lang="ts">
  import Card from './Card.svelte';
  import Slider from './Slider.svelte';
  import { countryName } from '../lib/data';
  import { filters, POP_MIN, POP_MAX } from '../lib/filters.svelte';
  import { formatPop } from '../lib/geo';

  let { countryCodes }: { countryCodes: string[] } = $props();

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
  <Slider label="Max taxi from airport" display="≈ {filters.maxTaxi} min" min={10} max={120} step={5} bind:value={filters.maxTaxi} />
  <Slider label="Max train from airport" display="—" min={0} max={120} value={40} disabled />
  <Slider label="Weather" display="—" min={0} max={30} value={12} disabled note="Train times, weather and cost level are coming in later versions." />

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
