<script lang="ts">
  import { live } from '../lib/live.svelte';

  let { from, out, back, direct }: { from: string[]; out: string; back: string; direct: boolean } = $props();
  let passcode = $state('');

  const key = $derived(`${from.join(',')}|${out}|${back}|${direct ? 'd' : 'a'}`);
  const current = $derived(live.results && live.searchKey === key);
  const when = $derived(
    live.fetchedAt ? new Date(live.fetchedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '',
  );

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (await live.unlock(passcode)) passcode = '';
  }
</script>

<div class="live" aria-live="polite">
  {#if live.status === 'unknown'}
    <p>Checking for live prices…</p>
  {:else if live.status === 'offline'}
    <p>Live prices only work on the real site. Here, flights use estimates.</p>
  {:else if live.status === 'not-configured'}
    <p>Live prices aren’t switched on yet, so flights use estimates.</p>
  {:else if live.status === 'locked'}
    <form onsubmit={submit}>
      <label for="passcode">Passcode for live prices</label>
      <div class="row">
        <input id="passcode" type="password" autocomplete="current-password" bind:value={passcode} required />
        <button type="submit" disabled={live.busy}>Unlock</button>
      </div>
      <p class="hint">Ask Joshua for it. This device will remember it.</p>
    </form>
  {:else if current}
    <p><strong>Live prices: {live.results!.size} places</strong> · from Google Flights{live.cached ? ', saved' : ''} at {when}</p>
    <button type="button" class="link" onclick={() => live.clear()}>Back to estimates</button>
  {:else}
    <button type="button" class="go" disabled={live.busy || live.left === 0 || live.deviceLeft === 0} onclick={() => live.search(from, out, back, direct, false)}>
      {live.busy ? 'Searching…' : 'Get live prices for these dates'}
    </button>
    <p class="hint">Uses 1 of {live.left} searches left this month ({live.deviceLeft} left today on this device). Results are shared with friends for 12 hours.</p>
  {/if}
  {#if live.message}<p class="error">{live.message}</p>{/if}
</div>

<style>
  .live {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border: 2px dashed var(--ink);
    background: var(--paper);
    font-size: 13px;
  }
  p {
    margin: 0;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  label {
    font-weight: 700;
  }
  .row {
    display: flex;
    gap: 6px;
  }
  input {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    padding: 4px 8px;
    border: 2px solid var(--ink);
    background: var(--paper-2);
    font-size: 16px;
  }
  button {
    min-height: 40px;
    padding: 0 12px;
    border: 2px solid var(--ink);
    background: var(--ochre);
    font-weight: 700;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .go {
    background: var(--red);
    color: var(--paper);
  }
  .link {
    align-self: flex-start;
    min-height: 32px;
    background: transparent;
  }
  .hint {
    color: var(--ink-soft);
    font-size: 12px;
  }
  .error {
    color: var(--red);
    font-weight: 700;
  }
</style>
