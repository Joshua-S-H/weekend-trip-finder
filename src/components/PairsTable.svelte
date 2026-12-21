<script lang="ts">
  import type { PairResult } from '../lib/match';
  import { countryName } from '../lib/data';
  import { formatHours, formatPop } from '../lib/geo';

  let { pairs, hovered = $bindable() }: { pairs: PairResult[]; hovered: string | null } = $props();

  type Col = 'city' | 'country' | 'pop' | 'airport' | 'flight' | 'taxi';
  let sort = $state<{ col: Col; dir: 1 | -1 }>({ col: 'flight', dir: 1 });
  let limit = $state(50);

  const value: Record<Col, (p: PairResult) => string | number> = {
    city: (p) => p.city.name,
    country: (p) => countryName(p.city.cc),
    pop: (p) => p.city.pop,
    airport: (p) => p.airport.iata,
    flight: (p) => p.flightH,
    taxi: (p) => p.taxiMin,
  };
  const sorted = $derived.by(() => {
    const f = value[sort.col];
    return [...pairs].sort((a, b) => {
      const x = f(a), y = f(b);
      return (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string)) * sort.dir;
    });
  });
  const rows = $derived(sorted.slice(0, limit));

  function by(col: Col) {
    sort = sort.col === col ? { col, dir: sort.dir === 1 ? -1 : 1 } : { col, dir: col === 'pop' ? -1 : 1 };
  }
  const aria = (col: Col) => (sort.col === col ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none');
  const cols: [Col, string, boolean][] = [
    ['airport', 'Airport', false],
    ['city', 'City', false],
    ['country', 'Country', false],
    ['pop', 'Population', true],
    ['flight', 'Flight ≈', true],
    ['taxi', 'Taxi ≈', true],
  ];
</script>

<section class="results" aria-labelledby="results-title">
  <div class="head">
    <h2 id="results-title">{pairs.length.toLocaleString()} {pairs.length === 1 ? 'pair fits' : 'pairs fit'}</h2>
    <p>One row per airport and city, so an airport near two cities gets two rows. Hover a row to find it on the map.</p>
  </div>
  {#if pairs.length === 0}
    <p class="empty">Nothing fits yet. Try a longer flight time, a bigger taxi time or a wider city size.</p>
  {:else}
    <div class="scroll">
      <table>
        <thead>
          <tr>
            {#each cols as [col, label, num] (col)}
              <th scope="col" aria-sort={aria(col)} class={{ num }}>
                <button type="button" onclick={() => by(col)}>
                  {label}<span aria-hidden="true">{sort.col === col ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
                </button>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each rows as p (p.key)}
            <tr
              class={{ hot: hovered === p.key }}
              onmouseenter={() => (hovered = p.key)}
              onmouseleave={() => (hovered = null)}
              onfocusin={() => (hovered = p.key)}
              onfocusout={() => (hovered = null)}
            >
              <td><span class="iata">{p.airport.iata}</span> <span class="aname">{p.airport.name}</span></td>
              <th scope="row">{p.city.name}</th>
              <td>{countryName(p.city.cc)}</td>
              <td class="num">{formatPop(p.city.pop)}</td>
              <td class="num">{formatHours(p.flightH)}</td>
              <td class="num">{p.taxiMin} min</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if sorted.length > limit}
      <button type="button" class="more" onclick={() => (limit += 100)}>Show more ({(sorted.length - limit).toLocaleString()} left)</button>
    {/if}
  {/if}
</section>

<style>
  .results {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 16px;
  }
  h2 {
    font-size: 28px;
    color: var(--red);
  }
  .head p {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
  }
  .scroll {
    overflow-x: auto;
    border: 4px solid var(--ink);
    background: var(--paper-2);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }
  thead th {
    background: var(--ink);
    color: var(--paper);
    text-align: left;
    padding: 0;
    white-space: nowrap;
  }
  thead button {
    width: 100%;
    min-height: 40px;
    padding: 8px 12px;
    border: 0;
    background: none;
    color: inherit;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    text-align: inherit;
    cursor: pointer;
  }
  td,
  tbody th {
    padding: 9px 12px;
    border-bottom: 1px solid var(--line);
    text-align: left;
    font-weight: 400;
  }
  tbody th {
    font-weight: 700;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  thead .num {
    text-align: right;
  }
  .iata {
    font-family: var(--display);
    color: var(--red);
    font-size: 16px;
  }
  .aname {
    color: var(--ink-soft);
  }
  tr.hot td,
  tr.hot th {
    background: var(--ochre);
  }
  .empty {
    margin: 0;
    padding: 16px;
    border: 4px dashed var(--ink);
  }
  .more {
    align-self: flex-start;
    min-height: 44px;
    padding: 0 16px;
    border: 3px solid var(--ink);
    background: var(--paper);
    font-weight: 700;
    cursor: pointer;
  }
</style>
