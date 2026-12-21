<script lang="ts">
  import { onMount } from 'svelte';
  import { geoNaturalEarth1, geoPath, geoCircle, type GeoPermissibleObjects } from 'd3-geo';
  import { zoom as d3zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
  import { select } from 'd3-selection';
  import 'd3-transition';
  import { feature } from 'topojson-client';
  import type { FeatureCollection } from 'geojson';
  import type { TripData } from '../lib/data';
  import type { MatchResult } from '../lib/match';
  import type { View } from '../lib/filters.svelte';
  import { reachKm } from '../lib/geo';

  interface Props {
    data: TripData;
    result: MatchResult;
    view: View;
    maxFlightH: number;
    world: boolean;
    hovered: string | null;
  }
  let { data, result, view, maxFlightH, world = $bindable(), hovered }: Props = $props();

  let width = $state(800);
  let height = $state(560);
  let svgEl: SVGSVGElement;
  let t = $state({ k: 1, x: 0, y: 0 });
  let zoomer: ZoomBehavior<SVGSVGElement, unknown>;

  const countries = $derived(
    (feature(data.world, data.world.objects.countries) as unknown as FeatureCollection).features,
  );

  const center = $derived.by(() => {
    const o = result.origins;
    if (!o.length) return [-0.1, 51.5];
    return [o.reduce((s, a) => s + a.lon, 0) / o.length, o.reduce((s, a) => s + a.lat, 0) / o.length];
  });

  /** World view past roughly 8 hours of flying, or when switched on. */
  const reach = $derived(reachKm(maxFlightH));
  const showWorld = $derived(world || reach > 6500);

  const projection = $derived.by(() => {
    const p = geoNaturalEarth1().rotate([-center[0], 0]);
    const pad = 16;
    const extent: [[number, number], [number, number]] = [[pad, pad], [width - pad, height - pad]];
    if (showWorld) return p.fitExtent(extent, { type: 'Sphere' });
    const deg = Math.max(7, (reach / 111.2) * 1.1);
    return p.fitExtent(extent, geoCircle().center(center as [number, number]).radius(deg)() as GeoPermissibleObjects);
  });
  const path = $derived(geoPath(projection));
  const spherePath = $derived(path({ type: 'Sphere' }) ?? '');
  const countryPaths = $derived(countries.map((c) => ({ id: String(c.id ?? c.properties?.name), d: path(c) ?? '', uk: c.properties?.name === 'United Kingdom' })));
  const reachRing = $derived(showWorld ? '' : (path(geoCircle().center(center as [number, number]).radius(reach / 111.2)() as GeoPermissibleObjects) ?? ''));

  // Whenever the automatic view changes, drop any manual zoom.
  $effect(() => {
    void projection;
    if (svgEl && zoomer) select(svgEl).call(zoomer.transform, zoomIdentity);
  });

  onMount(() => {
    zoomer = d3zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 16])
      .on('zoom', (e) => (t = { k: e.transform.k, x: e.transform.x, y: e.transform.y }));
    select(svgEl).call(zoomer);
  });

  const zoomBy = (f: number) => select(svgEl).transition().duration(250).call(zoomer.scaleBy, f);
  const reset = () => select(svgEl).transition().duration(250).call(zoomer.transform, zoomIdentity);

  /** Screen position of a lon/lat, after zoom. */
  function screen(lon: number, lat: number): [number, number] | null {
    const p = projection([lon, lat]);
    if (!p) return null;
    return [p[0] * t.k + t.x, p[1] * t.k + t.y];
  }
  const onScreen = (p: [number, number] | null, m = 20): p is [number, number] =>
    !!p && p[0] > -m && p[0] < width + m && p[1] > -m && p[1] < height + m;

  interface Mark { key: string; x: number; y: number; n: number; label: string; big: boolean; }

  /** Groups nearby marks into numbered bubbles so a zoomed-out map stays readable. */
  function cluster(points: { key: string; x: number; y: number; label: string; big: boolean }[], cell = 30): Mark[] {
    const groups = new Map<string, Mark & { sx: number; sy: number }>();
    for (const p of points) {
      const g = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`;
      const m = groups.get(g);
      if (m) {
        m.n++;
        m.sx += p.x;
        m.sy += p.y;
        if (p.big && !m.big) { m.label = p.label; m.big = true; m.key = p.key; }
      } else groups.set(g, { ...p, n: 1, sx: p.x, sy: p.y });
    }
    return [...groups.values()].map((m) => (m.n === 1 ? m : { ...m, key: `c${m.key}`, x: m.sx / m.n, y: m.sy / m.n }));
  }

  const dimAirports = $derived.by(() => {
    if (view === 'cities') return [];
    const out: [number, number][] = [];
    for (const a of data.airports) {
      if (Number.isNaN(result.flightH[a.i]) || result.airportOk[a.i]) continue;
      const p = screen(a.lon, a.lat);
      if (onScreen(p)) out.push(p);
    }
    return out;
  });

  const airportMarks = $derived.by(() => {
    if (view === 'cities') return [];
    const pts = [];
    for (const a of data.airports) {
      if (!result.airportOk[a.i]) continue;
      const p = screen(a.lon, a.lat);
      if (onScreen(p)) pts.push({ key: `a${a.i}`, x: p[0], y: p[1], label: a.town || a.iata, big: a.big });
    }
    return view === 'pairs' ? pts.map((p) => ({ ...p, n: 1 })) : cluster(pts, 40);
  });

  const cityMarks = $derived.by(() => {
    if (view === 'airports') return [];
    const pts = [];
    for (const c of data.cities) {
      if (!result.cityOk[c.i]) continue;
      const p = screen(c.lon, c.lat);
      if (onScreen(p)) pts.push({ key: `c${c.i}`, x: p[0], y: p[1], label: c.name, big: c.pop > 500_000 });
    }
    return view === 'pairs' ? pts.map((p) => ({ ...p, n: 1 })) : cluster(pts, 36);
  });

  const pairLines = $derived.by(() => {
    if (view !== 'pairs') return [];
    const out = [];
    for (const p of result.pairs) {
      const a = screen(p.airport.lon, p.airport.lat);
      const c = screen(p.city.lon, p.city.lat);
      if (a && c && (onScreen(a) || onScreen(c))) out.push({ key: p.key, x1: a[0], y1: a[1], x2: c[0], y2: c[1] });
    }
    return out;
  });

  const origins = $derived(result.origins.map((o) => screen(o.lon, o.lat)).filter((p): p is [number, number] => !!p));

  const hover = $derived.by(() => {
    if (!hovered) return null;
    const p = result.pairs.find((q) => q.key === hovered);
    if (!p) return null;
    return { a: screen(p.airport.lon, p.airport.lat), c: screen(p.city.lon, p.city.lat), label: `${p.city.name} via ${p.airport.iata}` };
  });

  /** Labels that don't collide with each other or with bubbles; big places first. */
  const labels = $derived.by(() => {
    const marks = [...airportMarks, ...cityMarks];
    const singles = marks.filter((m) => m.n === 1).sort((a, b) => Number(b.big) - Number(a.big));
    if (singles.length > 150) return [];
    const boxes: [number, number, number, number][] = marks
      .filter((m) => m.n > 1)
      .map((m) => { const r = 12 + Math.min(m.n, 30) / 3; return [m.x - r, m.y - r, m.x + r, m.y + r]; });
    const hit = (b: [number, number, number, number]) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    const out: Mark[] = [];
    for (const m of singles) {
      const box: [number, number, number, number] = [m.x + 10, m.y - 10, m.x + 14 + m.label.length * 9, m.y + 10];
      if (box[2] > width - 60 || hit(box)) continue;
      boxes.push(box, [m.x - 8, m.y - 8, m.x + 8, m.y + 8]);
      out.push(m);
      if (out.length >= 30) break;
    }
    return out;
  });

  function zoomTo(m: Mark) {
    select(svgEl).transition().duration(350).call(zoomer.scaleBy, 3, [m.x, m.y]);
  }
</script>

<div class="map" bind:clientWidth={width} bind:clientHeight={height}>
  <svg bind:this={svgEl} {width} {height} role="img" aria-label="Map of {result.airportCount} airports and {result.cityCount} cities that fit your filters">
    <defs>
      <pattern id="halftone" width="9" height="9" patternUnits="userSpaceOnUse">
        <circle cx="4.5" cy="4.5" r="1.8" fill="var(--sea-dot)" />
      </pattern>
    </defs>
    <g transform="translate({t.x} {t.y}) scale({t.k})">
      <path d={spherePath} fill="var(--sea)" />
      <path d={spherePath} fill="url(#halftone)" />
      {#each countryPaths as c (c.id)}
        <path d={c.d} class={["land", { uk: c.uk }]} vector-effect="non-scaling-stroke" />
      {/each}
      {#if reachRing}<path d={reachRing} class="ring" vector-effect="non-scaling-stroke" />{/if}
    </g>

    {#each dimAirports as p, i (i)}<circle cx={p[0]} cy={p[1]} r="1.8" class="dim" />{/each}

    {#each pairLines as l (l.key)}<line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} class="pairline" />{/each}

    {#each cityMarks as m (m.key)}
      {#if m.n === 1}
        <rect x={m.x - 5} y={m.y - 5} width="10" height="10" class="city pop" />
      {:else}
        <g class="bubble city-bubble" role="button" tabindex="-1" aria-label="{m.n} cities, zoom in" onclick={() => zoomTo(m)} onkeydown={() => {}}>
          <rect x={m.x - 12 - Math.min(m.n, 30) / 3} y={m.y - 12 - Math.min(m.n, 30) / 3} width={24 + (Math.min(m.n, 30) * 2) / 3} height={24 + (Math.min(m.n, 30) * 2) / 3} />
          <text x={m.x} y={m.y + 4.5}>{m.n}</text>
        </g>
      {/if}
    {/each}

    {#each airportMarks as m (m.key)}
      {#if m.n === 1}
        <g class="pop">
          <circle cx={m.x} cy={m.y} r="8" class="pin" />
          <circle cx={m.x} cy={m.y} r="3.5" class="pin-core" />
        </g>
      {:else}
        <g class="bubble" role="button" tabindex="-1" aria-label="{m.n} airports, zoom in" onclick={() => zoomTo(m)} onkeydown={() => {}}>
          <circle cx={m.x} cy={m.y} r={11 + Math.min(m.n, 30) / 3} />
          <text x={m.x} y={m.y + 4.5}>{m.n}</text>
        </g>
      {/if}
    {/each}

    {#each labels as m (m.key)}
      <text x={m.x + 12} y={m.y + 5} class="label">{m.label}</text>
    {/each}

    {#each origins as o, i (i)}
      <rect x={o[0] - 9} y={o[1] - 9} width="18" height="18" class="origin" />
      <rect x={o[0] - 4} y={o[1] - 4} width="8" height="8" class="origin-core" />
    {/each}

    {#if hover && hover.a && hover.c}
      <line x1={hover.a[0]} y1={hover.a[1]} x2={hover.c[0]} y2={hover.c[1]} class="hover-line" />
      <circle cx={hover.a[0]} cy={hover.a[1]} r="14" class="hover-ring" />
      <rect x={hover.c[0] - 11} y={hover.c[1] - 11} width="22" height="22" class="hover-ring" />
      <text x={hover.c[0] + 16} y={hover.c[1] - 10} class="label hover-label">{hover.label}</text>
    {/if}
  </svg>

  <div class="tools">
    <button type="button" onclick={() => zoomBy(1.8)} aria-label="Zoom in">+</button>
    <button type="button" onclick={() => zoomBy(1 / 1.8)} aria-label="Zoom out">−</button>
    <button type="button" class="wide" onclick={reset}>Reset</button>
    <label class="wide world"><input type="checkbox" bind:checked={world} /> Whole world</label>
  </div>
  <p class="legend">
    {#if !showWorld}Dashed ring: how far your max flight time reaches.{/if}
    Scroll or pinch to zoom, drag to move. Numbered bubbles group nearby places.
  </p>
</div>

<style>
  .map {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 320px;
    border: 4px solid var(--ink);
    background: var(--paper);
    overflow: hidden;
    touch-action: none;
  }
  svg {
    position: absolute;
    inset: 0;
    display: block;
    cursor: grab;
  }
  .land {
    fill: var(--ochre);
    stroke: var(--ink);
    stroke-width: 1.2;
    stroke-linejoin: round;
  }
  .land.uk {
    fill: var(--red);
  }
  .ring {
    fill: none;
    stroke: var(--paper);
    stroke-width: 2;
    stroke-dasharray: 6 6;
  }
  .dim {
    fill: var(--ink);
    opacity: 0.35;
  }
  .pin {
    fill: var(--paper);
    stroke: var(--ink);
    stroke-width: 3;
  }
  .pin-core {
    fill: var(--red);
  }
  .city {
    fill: var(--paper);
    stroke: var(--red);
    stroke-width: 3;
  }
  .pairline {
    stroke: var(--ink);
    stroke-width: 2;
    stroke-dasharray: 3 3;
  }
  .bubble {
    cursor: zoom-in;
  }
  .bubble circle,
  .bubble rect {
    fill: var(--red);
    stroke: var(--paper);
    stroke-width: 3;
  }
  .city-bubble rect {
    fill: var(--ink);
  }
  .bubble text {
    fill: var(--paper);
    font: 700 13px var(--body);
    text-anchor: middle;
    pointer-events: none;
  }
  .label {
    font: 15px var(--display);
    fill: var(--ink);
    stroke: var(--paper);
    stroke-width: 4px;
    paint-order: stroke;
    pointer-events: none;
  }
  .origin {
    fill: var(--ink);
  }
  .origin-core {
    fill: var(--ochre);
  }
  .hover-line {
    stroke: var(--red);
    stroke-width: 3;
  }
  .hover-ring {
    fill: none;
    stroke: var(--red);
    stroke-width: 3;
  }
  .hover-label {
    fill: var(--red);
  }
  .pop {
    animation: pop 0.25s ease-out;
    transform-box: fill-box;
    transform-origin: center;
  }
  @keyframes pop {
    from {
      transform: scale(0.2);
      opacity: 0;
    }
  }
  .tools {
    position: absolute;
    top: 10px;
    right: 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-end;
  }
  .tools button,
  .tools label {
    min-width: 40px;
    min-height: 40px;
    border: 2px solid var(--ink);
    background: var(--paper);
    font-weight: 700;
    font-size: 18px;
    cursor: pointer;
  }
  .tools .wide {
    font-size: 13px;
    padding: 0 10px;
  }
  .tools .world {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .legend {
    position: absolute;
    left: 10px;
    bottom: 8px;
    margin: 0;
    max-width: 70%;
    padding: 4px 8px;
    font-size: 12px;
    background: var(--paper);
    border: 2px solid var(--ink);
  }
</style>
