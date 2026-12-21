<script lang="ts">
  // One- or two-thumb slider styled like the screenprint posters.
  // With `high` bound, it shows two thumbs (a range).
  interface Props {
    label: string;
    display: string;
    min: number;
    max: number;
    step?: number;
    value: number;
    high?: number;
    disabled?: boolean;
    note?: string;
  }
  let { label, display, min, max, step = 1, value = $bindable(), high = $bindable(), disabled = false, note }: Props = $props();

  const id = $props.id();
  const isRange = $derived(high !== undefined);
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  const left = $derived(isRange ? pct(value) : 0);
  const right = $derived(isRange ? pct(high!) : pct(value));

  function onLow(e: Event) {
    const v = Number((e.target as HTMLInputElement).value);
    value = isRange ? Math.min(v, high!) : v;
  }
  function onHigh(e: Event) {
    high = Math.max(Number((e.target as HTMLInputElement).value), value);
  }
</script>

<div class={["slider", { disabled }]}>
  <div class="top">
    <label for="{id}-a">{label}</label>
    <output for="{id}-a">{display}</output>
  </div>
  <div class="track">
    <div class="fill" style:left="{left}%" style:width="{right - left}%"></div>
    <input
      id="{id}-a"
      type="range"
      {min}
      {max}
      {step}
      {value}
      {disabled}
      oninput={onLow}
      aria-label={isRange ? `${label}, lowest` : undefined}
      aria-valuetext={display}
    />
    {#if isRange}
      <input
        type="range"
        {min}
        {max}
        {step}
        value={high}
        {disabled}
        oninput={onHigh}
        aria-label="{label}, highest"
        aria-valuetext={display}
      />
    {/if}
  </div>
  {#if note}<p class="note">{note}</p>{/if}
</div>

<style>
  .slider {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .top {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
  }
  output {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .track {
    position: relative;
    height: 22px;
  }
  .track::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 7px;
    height: 8px;
    background: var(--line);
  }
  .fill {
    position: absolute;
    top: 7px;
    height: 8px;
    background: var(--ink);
  }
  input[type='range'] {
    position: absolute;
    inset: 0;
    width: 100%;
    margin: 0;
    background: none;
    appearance: none;
    pointer-events: none;
  }
  input[type='range']::-webkit-slider-thumb {
    appearance: none;
    pointer-events: auto;
    width: 20px;
    height: 20px;
    background: var(--red);
    border: 3px solid var(--ink);
    cursor: grab;
  }
  input[type='range']::-moz-range-thumb {
    pointer-events: auto;
    width: 14px;
    height: 14px;
    border-radius: 0;
    background: var(--red);
    border: 3px solid var(--ink);
    cursor: grab;
  }
  input[type='range']::-moz-range-track {
    background: none;
  }
  .disabled {
    opacity: 0.55;
  }
  .disabled input[type='range']::-webkit-slider-thumb {
    cursor: not-allowed;
    background: var(--paper);
  }
  .note {
    margin: 0;
    font-size: 12px;
    color: var(--ink-soft);
  }
</style>
