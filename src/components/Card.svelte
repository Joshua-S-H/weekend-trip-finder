<script lang="ts">
  import type { Snippet } from 'svelte';
  interface Props {
    title: string;
    kind: 'flights' | 'cities';
    children: Snippet;
  }
  let { title, kind, children }: Props = $props();
</script>

<section class="card {kind}" aria-labelledby="{kind}-title">
  <header>
    {#if kind === 'flights'}
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 13l8-2 4-8h2l-2 8 6 1 2-2h1l-1 4 1 4h-1l-2-2-6 1 2 8h-2l-4-8-8-2z" fill="currentColor" /></svg>
    {:else}
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21V10l5-3v4l5-3v13M13 21V4h8v17M2 21h20M16 8h2M16 12h2M16 16h2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" /></svg>
    {/if}
    <h2 id="{kind}-title">{title}</h2>
  </header>
  <div class="body">{@render children()}</div>
</section>

<style>
  .card {
    background: var(--paper-2);
    border: 4px solid var(--ink);
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 16px;
    color: var(--paper);
  }
  .flights header {
    background: var(--ink);
  }
  .cities header {
    background: var(--red);
  }
  h2 {
    font-size: 20px;
    letter-spacing: 1px;
    text-transform: uppercase;
  }
  .body {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
</style>
