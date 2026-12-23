<script lang="ts">
  import type { PairResult } from '../lib/match';
  import { countryName } from '../lib/data';
  import { formatHours, formatPop } from '../lib/geo';
  import { COST_LABEL } from '../lib/extras.svelte';
  import type { FlightCheck, FlightOption } from '../lib/live.svelte';

  type CheckState = FlightCheck | 'busy' | { error: string } | undefined;
  interface Props {
    pairs: PairResult[];
    live?: boolean;
    hovered: string | null;
    /** Current exact-time check for an airport. */
    checkState?: (iata: string) => CheckState;
    onCheck?: (iata: string) => void;
    onCheckMany?: (iatas: string[]) => void;
    canCheck?: boolean;
    searchesLeft?: number;
    /** Leave and return windows, for the shared message. */
    tripLabel?: string;
    /** Why checks can't run right now, if they can't. */
    blockedNote?: string;
  }
  let { pairs, live = false, hovered = $bindable(), checkState, onCheck, onCheckMany, canCheck = false, searchesLeft = 0, tripLabel = '', blockedNote = '' }: Props = $props();

  type Col = 'city' | 'country' | 'pop' | 'airport' | 'flight' | 'taxi' | 'train' | 'price' | 'weather' | 'cost';
  let sort = $state<{ col: Col; dir: 1 | -1 }>({ col: 'flight', dir: 1 });
  let limit = $state(50);

  const value: Record<Col, (p: PairResult) => string | number> = {
    city: (p) => p.city.name,
    country: (p) => countryName(p.city.cc),
    pop: (p) => p.city.pop,
    airport: (p) => p.airport.iata,
    flight: (p) => p.flightH,
    taxi: (p) => p.taxiMin,
    train: (p) => p.trainMin ?? Infinity,
    price: (p) => (p.check?.ok ? p.check.price! : (p.live?.price ?? Infinity)),
    weather: (p) => -(p.weather?.high ?? -99),
    cost: (p) => p.cost ?? 9,
  };
  const sorted = $derived.by(() => {
    const f = value[sort.col];
    return [...pairs].sort((a, b) => {
      const x = f(a), y = f(b);
      return (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string)) * sort.dir;
    });
  });
  const rows = $derived(sorted.slice(0, limit).map((p) => ({ p, c: checkState?.(p.airport.iata) })));
  const hasTrain = $derived(pairs.some((p) => p.trainMin !== null));
  const hasWeather = $derived(pairs.some((p) => p.weather));

  function by(col: Col) {
    sort = sort.col === col ? { col, dir: sort.dir === 1 ? -1 : 1 } : { col, dir: col === 'pop' ? -1 : 1 };
  }
  const aria = (col: Col) => (sort.col === col ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none');
  const cols = $derived<[Col, string, boolean][]>([
    ['airport', 'Airport', false],
    ['city', 'City', false],
    ['country', 'Country', false],
    ['pop', 'People', true],
    ...(live ? [['price', 'Return from', true] as [Col, string, boolean]] : []),
    ['flight', live ? 'Flight' : 'Flight ≈', true],
    ['taxi', 'Taxi', true],
    ...(hasTrain ? [['train', 'Train', true] as [Col, string, boolean]] : []),
    ...(hasWeather ? [['weather', 'Weather', true] as [Col, string, boolean]] : []),
    ['cost', 'Cost', false],
  ]);
  $effect(() => {
    if (live) sort = { col: 'price', dir: 1 };
  });

  const time = (s?: string) => (s ? s.slice(11, 16) : '');
  const day = (s?: string) =>
    s ? new Date(`${s.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  const leg = (o: FlightOption) => `${day(o.depart)} ${time(o.depart)} ${o.from} → ${time(o.arrive)} ${o.to}${day(o.arrive) !== day(o.depart) ? ` (${day(o.arrive)})` : ''}`;
  const legNote = (o: FlightOption) => `${o.stops ? `${o.stops} stop${o.stops > 1 ? 's' : ''}` : 'direct'}${o.airline ? ` · ${o.airline}` : ''}`;

  /** Airports whose full flight lists are open (otherwise only the first few show). */
  const SHOW = 3;
  let expanded = $state(new Set<string>());
  const toggle = (iata: string) => {
    const next = new Set(expanded);
    if (!next.delete(iata)) next.add(iata);
    expanded = next;
  };

  /** Every airport in the results that hasn't been checked yet, cheapest first. */
  const unchecked = $derived.by(() => {
    const seen = new Set<string>();
    for (const p of [...pairs].sort((a, b) => (value.price(a) as number) - (value.price(b) as number))) {
      if (!checkState?.(p.airport.iata)) seen.add(p.airport.iata);
    }
    return [...seen];
  });
  const BATCH = 7;
  const searchesFor = (n: number) => Math.ceil(n / BATCH) * 2;
  /** All of them if the searches left allow it, otherwise the cheapest that fit. */
  const toCheck = $derived(
    searchesFor(unchecked.length) <= searchesLeft ? unchecked : unchecked.slice(0, Math.floor(searchesLeft / 2) * BATCH),
  );
  // ---- picking rows to send to friends
  let picked = $state(new Set<string>());
  const pick = (key: string) => {
    const next = new Set(picked);
    if (!next.delete(key)) next.add(key);
    picked = next;
  };
  const pickedRows = $derived(sorted.filter((p) => picked.has(p.key)));
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  let sent = $state('');

  function message(): string {
    const lines: string[] = [];
    lines.push(`Trip ideas${tripLabel ? ` (${tripLabel})` : ''}`);
    for (const p of pickedRows) {
      const c = checkState?.(p.airport.iata);
      const ok = isCheck(c) && c.ok ? c : null;
      const price = ok?.price ?? p.live?.price;
      lines.push('');
      lines.push(`*${p.city.name}, ${countryName(p.city.cc)}* · fly to ${p.airport.iata}${price ? ` · £${price} return` : ''}`);
      const bits = [
        `${p.live ? '' : '≈ '}${formatHours(p.flightH)} flight`,
        `taxi ${p.taxiReal ? '' : '≈ '}${p.taxiMin} min`,
        ...(p.trainMin !== null ? [`train ${p.trainMin} min`] : []),
        ...(p.weather ? [`${p.weather.high}°, ${p.weather.rain} mm rain`] : []),
        ...(p.cost ? [`cost ${COST_LABEL[p.cost]}`] : []),
      ];
      lines.push(bits.join(' · '));
      if (ok) {
        const o = ok.outbound?.[0];
        const b = ok.returns?.[0];
        if (o) lines.push(`Out: ${leg(o)}, ${legNote(o)}`);
        if (b) lines.push(`Back: ${leg(b)}, ${legNote(b)}`);
        const more = (ok.outbound?.length ?? 0) - 1;
        if (more > 0) lines.push(`(${more} other flight${more > 1 ? 's' : ''} out on the site)`);
      }
      const link = ok?.outbound?.[0]?.link || ok?.link || p.live?.link;
      if (link) lines.push(`Book: ${link}`);
    }
    lines.push('');
    lines.push(`All the options: ${location.href}`);
    return lines.join('\n');
  }
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message());
      sent = 'Copied. Paste it into WhatsApp or an email.';
    } catch {
      sent = 'Couldn’t copy on this browser.';
    }
  }
  async function shareMessage() {
    try {
      await navigator.share({ title: 'Trip ideas', text: message() });
    } catch {
      /* closed the share sheet */
    }
  }

  const isCheck = (c: CheckState): c is FlightCheck => !!c && c !== 'busy' && !('error' in c);
</script>

<section class="results" aria-labelledby="results-title">
  <div class="head">
    <h2 id="results-title">{pairs.length.toLocaleString()} {pairs.length === 1 ? 'pair fits' : 'pairs fit'}</h2>
    <p>
      One row per airport and city. Hover a row to find it on the map.
      {#if live}Flight times are checked 7 places per search, out and back, inside your windows. Results are free for friends for 6 hours.{:else}To see flight times, first press “Get live prices” in the Flights panel.{/if}
    </p>
    {#if live && blockedNote}<p class="blocked" role="status">{blockedNote}</p>{/if}
    {#if live && toCheck.length}
      <button type="button" class="batch" disabled={!canCheck || searchesLeft < searchesFor(toCheck.length)} onclick={() => onCheckMany?.(toCheck)}>
        {toCheck.length === unchecked.length
          ? `Get flight times for ${toCheck.length === 1 ? 'the 1 place' : `all ${toCheck.length} places`}`
          : `Get flight times for the ${toCheck.length} cheapest`} ({searchesFor(toCheck.length)} searches)
      </button>
    {/if}
  </div>
  {#if pairs.length > 0}
    <div class={["sendbar", { on: picked.size > 0 }]}>
      {#if picked.size === 0}
        <span>Tick rows to send them to friends as a message.</span>
      {:else}
        <strong>{picked.size} picked</strong>
        <button type="button" class="send" onclick={copyMessage}>Copy as message</button>
        {#if canShare}<button type="button" class="send" onclick={shareMessage}>Share…</button>{/if}
        <button type="button" class="clear" onclick={() => { picked = new Set(); sent = ''; }}>Clear</button>
        {#if sent}<span role="status">{sent}</span>{/if}
      {/if}
    </div>
  {/if}
  {#if pairs.length === 0}
    <p class="empty">Nothing fits yet. Try a longer flight time, a bigger taxi time or a wider city size.</p>
  {:else}
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col" class="pick"><span class="sr">Send</span></th>
            {#each cols as [col, label, num] (col)}
              <th scope="col" aria-sort={aria(col)} class={{ num }}>
                <button type="button" onclick={() => by(col)}>
                  {label}<span aria-hidden="true">{sort.col === col ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
                </button>
              </th>
            {/each}
            {#if live}<th scope="col"><span class="th">Your times</span></th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each rows as { p, c } (p.key)}
            <tr
              class={{ hot: hovered === p.key }}
              onmouseenter={() => (hovered = p.key)}
              onmouseleave={() => (hovered = null)}
              onfocusin={() => (hovered = p.key)}
              onfocusout={() => (hovered = null)}
            >
              <td class="pick">
                <input type="checkbox" checked={picked.has(p.key)} onchange={() => pick(p.key)} aria-label="Send {p.city.name} via {p.airport.iata}" />
              </td>
              <td><span class="iata">{p.airport.iata}</span> <span class="aname">{p.airport.name}</span></td>
              <th scope="row">{p.city.name}</th>
              <td>{countryName(p.city.cc)}</td>
              <td class="num">{formatPop(p.city.pop)}</td>
              {#if live}
                <td class="num">
                  {#if isCheck(c) && c.ok}
                    {#if c.link}<a href={c.link} target="_blank" rel="noopener">£{c.price}</a>{:else}£{c.price}{/if}
                  {:else if p.live}
                    {#if p.live.link}<a href={p.live.link} target="_blank" rel="noopener">£{p.live.price}</a>{:else}£{p.live.price}{/if}{#if p.live.stops} <span class="sub">{p.live.stops} stop{p.live.stops > 1 ? 's' : ''}</span>{/if}
                  {/if}
                </td>
              {/if}
              <td class="num">{formatHours(p.flightH)}</td>
              <td class="num">{p.taxiReal ? '' : '≈ '}{p.taxiMin} min</td>
              {#if hasTrain}<td class="num">{p.trainMin === null ? '—' : `${p.trainMin} min`}</td>{/if}
              {#if hasWeather}
                <td class="num">{#if p.weather}{p.weather.high}° <span class="sub">{p.weather.rain} mm</span>{:else}—{/if}</td>
              {/if}
              <td>{p.cost ? COST_LABEL[p.cost] : '—'}</td>
              {#if live}
                <td class="check">
                  {#if c === 'busy'}
                    Checking…
                  {:else if isCheck(c)}
                    {#if c.ok}
                      {@render legs(p.airport.iata, c)}
                    {:else}
                      <span class="no">No flights in your windows</span>
                    {/if}
                  {:else}
                    {#if c && 'error' in c}<span class="no">{c.error}</span>{/if}
                    <button type="button" disabled={!canCheck} onclick={() => onCheck?.(p.airport.iata)}>Check times</button>
                  {/if}
                </td>
              {/if}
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

{#snippet flight(o: FlightOption, i: number)}
  <li class={{ first: i === 0 }}>
    {#if o.link}<a href={o.link} target="_blank" rel="noopener" title="Open on Google Flights to book">{leg(o)}</a>{:else}{leg(o)}{/if}
    <span class="sub">{legNote(o)}{i > 0 && o.price ? ` · £${o.price}` : ''}</span>
  </li>
{/snippet}

{#snippet legs(iata: string, c: FlightCheck)}
  <div class="legs">
    <span class="dir">Out</span>
    <ul>
      {#each (expanded.has(iata) ? c.outbound : c.outbound?.slice(0, SHOW)) ?? [] as o, i (i)}{@render flight(o, i)}{/each}
    </ul>
    <span class="dir">Back</span>
    {#if c.returns?.length}
      <ul>
        {#each expanded.has(iata) ? c.returns : c.returns.slice(0, SHOW) as o, i (i)}{@render flight(o, i)}{/each}
      </ul>
    {:else}
      <span class="sub">No flights home found in your window</span>
    {/if}
  </div>
  {#if Math.max(c.outbound?.length ?? 0, c.returns?.length ?? 0) > SHOW}
    <button type="button" class="all" onclick={() => toggle(iata)}>
      {expanded.has(iata) ? 'Show fewer' : `Show all (${c.outbound?.length ?? 0} out, ${c.returns?.length ?? 0} back)`}
    </button>
  {/if}
{/snippet}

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
  thead button,
  .th {
    display: block;
    width: 100%;
    min-height: 40px;
    padding: 11px 12px 8px;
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
  .th {
    cursor: default;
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
    white-space: nowrap;
  }
  thead .num {
    text-align: right;
  }
  .iata {
    font-family: var(--display);
    color: var(--red);
    font-size: 16px;
  }
  .aname,
  .sub {
    color: var(--ink-soft);
  }
  .sub {
    font-size: 12px;
  }
  .check {
    min-width: 300px;
    font-size: 13px;
  }
  .legs {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 2px 8px;
  }
  .legs ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .legs li {
    white-space: nowrap;
  }
  .legs a {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--red);
    text-underline-offset: 2px;
  }
  .legs a:hover {
    color: var(--red);
  }
  .check .all {
    min-height: 0;
    margin-top: 4px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    color: var(--red);
    text-decoration: underline;
    cursor: pointer;
  }
  .legs li.first {
    font-weight: 700;
  }
  .dir {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: var(--red);
    padding-top: 2px;
  }
  .sendbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin: 0 0 8px;
    padding: 8px 12px;
    border: 3px dashed var(--ink);
    font-size: 14px;
    color: var(--ink-soft);
  }
  .sendbar.on {
    border-style: solid;
    background: var(--ochre);
    color: var(--ink);
  }
  .send,
  .clear {
    min-height: 36px;
    padding: 0 12px;
    border: 3px solid var(--ink);
    background: var(--ink);
    color: var(--paper);
    font-weight: 700;
    cursor: pointer;
  }
  .clear {
    background: transparent;
    color: var(--ink);
  }
  th.pick,
  td.pick {
    width: 36px;
    padding-right: 0;
    text-align: center;
  }
  td.pick input {
    width: 20px;
    height: 20px;
    accent-color: var(--red);
    cursor: pointer;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .blocked {
    flex-basis: 100%;
    margin: 0;
    font-weight: 700;
    color: var(--red);
  }
  .batch {
    min-height: 40px;
    padding: 0 14px;
    border: 3px solid var(--ink);
    background: var(--red);
    color: var(--paper);
    font-weight: 700;
    cursor: pointer;
  }
  .batch:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .check button {
    min-height: 32px;
    padding: 0 10px;
    border: 2px solid var(--ink);
    background: var(--ochre);
    font-weight: 700;
    cursor: pointer;
  }
  .check button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .no {
    display: block;
    color: var(--red);
    font-weight: 700;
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
