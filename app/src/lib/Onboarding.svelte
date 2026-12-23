<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { completeOnboarding, hasContent, S } from './store.svelte';
  import { canSync, takePairLink } from './native';
  import { noteSync, refreshPeers, syncWith } from './syncRun.svelte';
  import { noteAppPeers } from './onboarding';
  import SyncPage from '@fuwa/core/ui/SyncPage.svelte';
  import PairAsk from '@fuwa/core/ui/PairAsk.svelte';
  import { BACKUP_MAX, readBackup, restoreBackup, type Found } from './backup';

  let mode = $state<'welcome' | 'restore' | 'sync'>('welcome');
  let pairLink = $state('');
  let pulling = $state(false);
  let syncMsg = $state('');
  let showEmpty = $state(false);
  let poll: ReturnType<typeof setInterval> | null = null;
  /** Auto-find peers only while the person is on the sync screen (not on Welcome). */
  let syncScreen = $state(false);
  /** Peers that were already paired when this screen opened (do not auto-sync them). */
  let skipAuto = new Set<string>();

  const sync = $derived(noteSync.sync);
  const peers = $derived(noteAppPeers(sync.peers, sync.me));
  const can = canSync();

  function startFresh() {
    completeOnboarding();
  }

  let found = $state<(Found & { name: string }) | null>(null);
  let restoreMsg = $state('');
  let restoreBusy = $state(false);
  let fileIn = $state<HTMLInputElement>();

  async function pickRestore(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    restoreMsg = '';
    const r = f.size > BACKUP_MAX ? null : readBackup(await f.text());
    found = r ? { ...r, name: f.name } : null;
    if (!r) restoreMsg = "That isn't a Fuwa Note backup.";
  }

  async function finishRestore() {
    const f = found;
    if (!f) return;
    found = null;
    restoreBusy = true;
    try {
      await restoreBackup(f);
      completeOnboarding();
    } catch (e) {
      restoreMsg = (e as Error).message || "Couldn't restore that backup.";
    } finally {
      restoreBusy = false;
    }
  }

  async function pull(id: string) {
    if (pulling) return;
    pulling = true;
    syncMsg = '';
    showEmpty = false;
    try {
      const r = await syncWith(id);
      if (r === 'done') {
        if (S.lines.some(hasContent)) completeOnboarding();
        else syncMsg = 'That device has no notes yet. Try another device, or start fresh.';
      } else syncMsg = 'Could not sync yet. Try again.';
    } catch (e) {
      syncMsg = (e as Error).message;
    } finally {
      pulling = false;
    }
  }

  function notePeers() {
    for (const p of noteAppPeers(sync.peers, sync.me)) {
      if (skipAuto.has(p.id)) continue;
      skipAuto.add(p.id);
      void pull(p.id);
    }
  }

  async function retryFind() {
    showEmpty = false;
    syncMsg = '';
    await refreshPeers();
    if (!noteAppPeers(sync.peers, sync.me).length) showEmpty = true;
    else notePeers();
  }

  function openSync() {
    mode = 'sync';
    syncScreen = true;
    showEmpty = false;
    syncMsg = '';
    skipAuto = new Set(noteAppPeers(sync.peers, sync.me).map((p) => p.id));
    if (can) void refreshPeers();
  }

  function backWelcome() {
    mode = 'welcome';
    syncScreen = false;
    showEmpty = false;
    syncMsg = '';
  }

  onMount(() => {
    const l = takePairLink();
    if (l) {
      mode = 'sync';
      syncScreen = true;
      pairLink = l;
    }
    if (can) {
      void refreshPeers().then(() => {
        skipAuto = new Set(noteAppPeers(sync.peers, sync.me).map((p) => p.id));
      });
      poll = setInterval(() => {
        if (!syncScreen) return;
        void refreshPeers().then(notePeers);
      }, 4000);
    }
  });
  onDestroy(() => poll && clearInterval(poll));
</script>

<PairAsk s={noteSync} bind:link={pairLink} />

<div class="ob">
  <div class="petals" aria-hidden="true">
    {#each [[8, 12, 1.2], [82, 8, 1], [88, 30, 1.4], [5, 44, 0.9], [76, 58, 1.1], [12, 72, 1], [90, 82, 1.3]] as [x, y, s], i (i)}
      <svg style="left:{x}%;top:{y}%;width:{s * 20}px;height:{s * 20}px" viewBox="0 0 24 24">
        <g>
          {#each [0, 72, 144, 216, 288] as a (a)}<ellipse cx="12" cy="7" rx="3.2" ry="5" transform="rotate({a} 12 12)" />{/each}
        </g>
        <circle cx="12" cy="12" r="2" />
      </svg>
    {/each}
  </div>

  <div class="body">
    {#if mode === 'welcome'}
      <header class="hero">
        <span class="mark" aria-hidden="true">✿</span>
        <h1>Fuwa Note</h1>
        <p class="sub">One soft page of notes a day</p>
      </header>
      <p class="lead">Your notes stay on your devices. Nothing is uploaded, and there is no account.</p>
      <div class="cta">
        <button type="button" class="btn go big" onclick={startFresh}>Start fresh</button>
        <button type="button" class="btn big" onclick={() => (mode = 'restore')}>Restore a backup</button>
        <button type="button" class="btn big" onclick={openSync}>Sync from my other device</button>
      </div>
    {:else if mode === 'restore'}
      <button type="button" class="lnk back" onclick={backWelcome}>‹ Back</button>
      <h1>Restore a backup</h1>
      <p class="sub">Choose a Fuwa Note backup file. Your notes and photos come back onto this device.</p>
      {#if found}
        <div class="card">
          <p class="sub">
            {found.name}: {found.days} {found.days === 1 ? 'day' : 'days'}, {found.count} {found.count === 1 ? 'line' : 'lines'}
          </p>
          <div class="row">
            <button type="button" class="btn quiet" onclick={() => (found = null)}>Cancel</button>
            <button type="button" class="btn go" disabled={restoreBusy} onclick={finishRestore}>Restore</button>
          </div>
        </div>
      {:else}
        <button type="button" class="btn go" disabled={restoreBusy} onclick={() => fileIn?.click()}>Choose a backup file…</button>
        <input bind:this={fileIn} class="sr" type="file" accept=".json,application/json" tabindex="-1" aria-hidden="true" onchange={pickRestore} />
      {/if}
      {#if restoreMsg}<p class="msg" role="status">{restoreMsg}</p>{/if}
    {:else}
      <button type="button" class="lnk back" onclick={backWelcome}>‹ Back</button>
      <h1>Sync from my other device</h1>
      <p class="sub">Pair with a device that already has your notes, on the same Wi‑Fi. Fuwa Note must be open there too.</p>
      {#if !can}
        <p class="sub">Wi‑Fi sync works in the installed app on your phone and PC, not in the browser preview.</p>
      {:else}
        {#if pulling}<p class="msg" role="status">Getting your notes…</p>{/if}
        {#if peers.length}
          <div class="card list">
            <p class="lab">Fuwa Note on this Wi‑Fi</p>
            {#each peers as p (p.id)}
              <div class="peer">
                <span aria-hidden="true">{p.kind === 'pc' ? '🖥' : '📱'}</span>
                <span class="name">{p.name}</span>
                <button type="button" class="btn sm go" disabled={pulling || !!sync.busy} onclick={() => pull(p.id)}>Sync</button>
              </div>
            {/each}
          </div>
        {:else if showEmpty}
          <div class="card empty">
            <p>No Fuwa Note device found yet. Both devices need the same Wi‑Fi, with Fuwa Note open on the other one.</p>
            <div class="row">
              <button type="button" class="btn" onclick={retryFind}>Retry</button>
              <button type="button" class="btn quiet" onclick={backWelcome}>Back</button>
            </div>
          </div>
        {:else}
          <button type="button" class="btn quiet edge" onclick={retryFind}>Look for devices</button>
        {/if}
        {#if syncMsg}<p class="msg" role="status">{syncMsg}</p>{/if}
        <div class="syncWrap">
          <SyncPage s={noteSync} appName="Fuwa Note" what="Notes and photos stay on your devices. No account, and no server." />
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .ob {
    position: relative;
    max-width: 460px;
    margin: 0 auto;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    padding: calc(16px + env(safe-area-inset-top, 0px)) 20px 24px;
    box-sizing: border-box;
    color: var(--ink);
    font-family: var(--body);
  }
  .petals {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 0;
  }
  .petals svg {
    position: absolute;
    opacity: 0.35;
  }
  .petals g {
    fill: color-mix(in srgb, var(--mark) 22%, transparent);
  }
  .petals circle {
    fill: color-mix(in srgb, var(--accent) 25%, transparent);
  }
  .body {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 14px;
    flex: 1;
  }
  .hero {
    text-align: center;
    margin-top: 12px;
  }
  .mark {
    font-size: 2.4rem;
    color: var(--accent);
  }
  h1 {
    margin: 8px 0 0;
    font-family: var(--display);
    font-weight: 500;
    font-size: 1.75rem;
    letter-spacing: 0.03em;
  }
  .sub {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
    line-height: 1.5;
  }
  .lead {
    margin: 8px 0 0;
    font-size: 15px;
    line-height: 1.55;
    text-align: center;
  }
  .cta {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 20px;
  }
  .btn.big {
    min-height: 52px;
    border-radius: 999px;
    font-size: 1rem;
    font-weight: 700;
  }
  .lnk.back {
    align-self: flex-start;
    min-height: 44px;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    font-size: 15px;
    padding: 0 4px;
  }
  .card {
    padding: 14px 12px;
    border-radius: 16px;
    background: var(--card);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .card.list {
    gap: 0;
    overflow: hidden;
  }
  .lab {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
    color: var(--ink-soft);
  }
  .peer {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 52px;
    border-top: 1px solid var(--rule);
    padding: 4px 0;
  }
  .peer:first-of-type {
    border-top: 0;
  }
  .name {
    flex: 1;
    font-size: 15px;
    font-weight: 700;
  }
  .btn.sm {
    min-height: 36px;
    padding: 0 14px;
    font-size: 13px;
  }
  .row {
    display: flex;
    gap: 8px;
  }
  .row .btn {
    flex: 1;
  }
  .edge {
    border: 1px solid var(--rule);
  }
  .empty p {
    margin: 0;
    font-size: 14px;
    line-height: 1.55;
  }
  .msg {
    margin: 0;
    font-size: 14px;
  }
  .syncWrap {
    margin: 0 -8px;
  }
  .syncWrap :global(.fsync h3:first-child) {
    margin-top: 0;
  }
</style>