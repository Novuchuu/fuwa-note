<script lang="ts">
  /*
   * Settings: Sync (Fuwa Focus's pairing: the PC shows a QR code, the phone scans it with its camera or types the
   * 6 digits; after that they sync on the same Wi-Fi while the app is open), light or dark, and Backup / Export
   * as text (Backup.svelte).
   */
  import { onMount, onDestroy } from 'svelte';
  import { S, setLook, saveNow } from './store.svelte';
  import type { Look } from './types';
  import { canSync, onDesktopApp, syncForget, syncOffer, syncOfferCancel, syncPair, openCamera, updateInfo, updateStart, type PairOffer, type UpdateInfo } from './native';
  import { sync, refreshPeers, syncWith, newerVersion } from './syncRun.svelte';
  import Backup from './Backup.svelte';

  let { onback }: { onback: () => void } = $props();

  const pc = onDesktopApp();
  const can = canSync();
  let msg = $state('');
  let forgetting = $state<{ id: string; name: string } | null>(null);
  let nowMs = $state(Date.now());

  onMount(() => {
    refreshPeers();
    const t = setInterval(() => (nowMs = Date.now()), 1000);
    return () => clearInterval(t);
  });

  function status(p: (typeof sync.peers)[number]): string {
    if (sync.busy === p.id) return 'syncing…';
    const v = sync.versions[p.id];
    if (v === 'me') return 'update Fuwa Note here to sync';
    if (v === 'them') return 'needs a newer Fuwa Note';
    if (p.version && sync.me.version && newerVersion(p.version, sync.me.version)) return 'has ' + p.version;
    if (!p.last) return 'not synced yet';
    const min = Math.floor((nowMs - p.last) / 60_000);
    if (min < 1) return 'synced just now';
    if (min < 60) return `synced ${min} min ago`;
    const h = Math.floor(min / 60);
    if (h < 24) return `synced ${h} h ago`;
    return 'synced ' + new Date(p.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  async function now(id: string) {
    msg = '';
    try {
      await syncWith(id);
    } catch (e) {
      msg = (e as Error).message;
    }
  }

  async function forget() {
    const f = forgetting;
    forgetting = null;
    if (!f) return;
    await syncForget(f.id).catch(() => {});
    await refreshPeers();
  }

  /* PC: the QR code, counting down. */
  let offer = $state<PairOffer | null>(null);
  let until = $state(0);
  const left = $derived(Math.max(0, Math.ceil((until - nowMs) / 1000)));
  const known = new Set<string>();
  async function startPairing() {
    msg = '';
    sync.peers.forEach((p) => known.add(p.id));
    try {
      offer = await syncOffer();
      until = Date.now() + offer.seconds * 1000;
    } catch (e) {
      msg = (e as Error).message;
    }
  }
  function stopPairing() {
    offer = null;
    syncOfferCancel();
  }
  const justPaired = $derived(offer ? sync.peers.find((p) => !known.has(p.id)) : undefined);
  $effect(() => {
    if (justPaired) offer = null;
  });
  onDestroy(() => offer && syncOfferCancel());
  /* The picture comes from the app itself (qrcode crate): only squares. Checked again before it's shown. */
  const safeSvg = (svg: string) => /^(<\?xml[^>]*>\s*)?<svg[\s>]/.test(svg) && !/<script|\son\w+=|href/i.test(svg);

  /* Phone: "Scan a code" opens the camera app; the code's link brings the app back with "Pair with …?". */
  function scan() {
    msg = '';
    if (!openCamera()) msg = "Couldn't open the camera. Scan the code with your camera app.";
  }

  /* Phone: the 6 digits typed in. */
  let pairOpen = $state(false);
  let code = $state('');
  let pairing = $state(false);
  async function pairCode() {
    msg = '';
    pairing = true;
    try {
      const p = await syncPair({ code });
      code = '';
      pairOpen = false;
      await refreshPeers();
      await now(p.id);
    } catch (e) {
      msg = (e as Error).message;
    } finally {
      pairing = false;
    }
  }

  /* Updates (the same as Fuwa Focus's): only on the PC that has the project folder; hidden everywhere else. */
  let upd = $state<UpdateInfo | null>(null);
  let updMsg = $state('');
  let updAsk = $state(false);
  const when = (secs: number) => new Date(secs * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  async function checkUpdates(say = true) {
    upd = await updateInfo();
    if (say && upd) updMsg = upd.newer ? '' : 'You have the latest version.';
  }
  async function runUpdate() {
    updAsk = false;
    updMsg = 'Opening the updater.';
    /* The app closes itself for the update, so the notes are written first. */
    await saveNow();
    if (!(await updateStart())) updMsg = "The updater couldn't start. Run \"Update desktop app\" in the project folder instead.";
  }
  onMount(() => {
    checkUpdates(false);
  });

  const looks: [Look, string][] = [
    ['auto', 'Device'],
    ['light', 'Light'],
    ['dark', 'Dark']
  ];
</script>

<div class="settings">
  <div class="head">
    <button type="button" class="back" aria-label="Back to past days" onclick={onback}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
    </button>
    <span class="label">SETTINGS</span>
  </div>

  <section class="card">
    <div class="title">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3" /><path d="M18 3v4h-4M6 21v-4h4" /></svg>
      <div>
        <b>Sync</b>
        <span>Syncs on the same Wi-Fi while it's open</span>
      </div>
    </div>

    {#each sync.peers as p (p.id)}
      <div class="peer">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {#if p.kind === 'phone' || (pc && p.kind !== 'pc')}<rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" />{:else}<rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" />{/if}
        </svg>
        {#if pc}
          <span class="name">{p.name}</span>
        {:else}
          <button type="button" class="name lnkish" onclick={() => now(p.id)} disabled={!!sync.busy}>{p.name}</button>
        {/if}
        <span class="when">{status(p)}</span>
        <button type="button" class="x" aria-label="Unpair {p.name}" onclick={() => (forgetting = { id: p.id, name: p.name })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
    {/each}

    {#if !can}
      <p class="note">Sync works in the app on your phone and PC.</p>
    {:else if offer}
      <!-- The code to scan. A phone shows one too (to pair with another phone), without the explaining. -->
      <div class="pair">
        {#if safeSvg(offer.svg)}<div class="qr" role="img" aria-label="Pairing QR code">{@html offer.svg}</div>{/if}
        {#if pc}<p class="note">Point your phone's camera at the code and tap <b>Open in Fuwa Note</b>, or type these digits in the app on your phone:</p>{/if}
        <p class="digits" aria-label="Code {offer.code.split('').join(' ')}">{#each offer.code.split('') as d}<span>{d}</span>{/each}</p>
        {#if left > 0 && !pc}
          <p class="note">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
        {:else if left > 0}
          <p class="note">Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}. Waiting for your phone…</p>
        {:else}
          <p class="note">This code ran out. <button class="lnk" type="button" onclick={startPairing}>Make a new one</button></p>
        {/if}
        <button class="btn quiet" type="button" onclick={stopPairing}>Cancel</button>
      </div>
    {:else if pc}
      <button type="button" class="pairBtn" onclick={startPairing}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3M21 14v7h-7" /></svg>
        Pair a phone
      </button>
    {:else if pairOpen}
      <div class="pair">
        <div class="updRow">
          <button class="btn go" type="button" onclick={startPairing}>Show a code</button>
          <button class="btn" type="button" onclick={scan}>Scan a code</button>
        </div>
        <hr class="split" />
        <form
          class="codeRow"
          onsubmit={(e) => {
            e.preventDefault();
            if (code.length === 6) pairCode();
          }}
        >
          <label class="sr" for="pair-code">Pairing code</label>
          <input id="pair-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" bind:value={code} oninput={() => (code = code.replace(/\D/g, ''))} />
          <button class="btn go" type="submit" disabled={code.length !== 6 || pairing}>{pairing ? 'Pairing…' : 'Pair'}</button>
        </form>
        <button class="btn quiet" type="button" onclick={() => (pairOpen = false)}>Cancel</button>
      </div>
    {:else}
      <button type="button" class="pairBtn" onclick={() => (pairOpen = true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3M21 14v7h-7" /></svg>
        Pair a device
      </button>
    {/if}
    {#if msg}<p class="msg" role="status">{msg}</p>{/if}
  </section>

  <section class="card">
    <div class="title">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path class="half" d="M12 4a8 8 0 0 0 0 16z" /></svg>
      <div><b>Light or dark</b></div>
    </div>
    <div class="seg" role="radiogroup" aria-label="Light or dark">
      {#each looks as [id, label] (id)}
        <button type="button" role="radio" aria-checked={S.look === id} class:on={S.look === id} onclick={() => setLook(id)}>{label}</button>
      {/each}
    </div>
  </section>

  <Backup />

  {#if upd}
    <section class="card">
      <div class="title">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 19h14" /></svg>
        <div>
          <b>Updates</b>
          <span>{#if upd.newer}An update is ready ({when(upd.changed)}){:else}Built {when(upd.built)}{/if}</span>
        </div>
      </div>
      {#if updAsk}
        <p class="note">Fuwa Note closes, rebuilds (a few minutes) and opens again. Your notes are kept.</p>
        <div class="updRow">
          <button type="button" class="btn quiet" onclick={() => (updAsk = false)}>Not now</button>
          <button type="button" class="btn go" onclick={runUpdate}>Update</button>
        </div>
      {:else}
        <div class="updRow">
          <button type="button" class="btn" onclick={() => checkUpdates()}>Check</button>
          <button type="button" class="btn go" onclick={() => (updAsk = true)}>{upd.newer ? 'Update now' : 'Rebuild anyway'}</button>
        </div>
      {/if}
      {#if updMsg}<p class="msg" role="status">{updMsg}</p>{/if}
    </section>
  {/if}
</div>

{#if forgetting}
  <div class="ask">
    <div class="box" role="alertdialog" aria-label="Unpair">
      <p>Unpair {forgetting.name}?</p>
      <p class="sub">Notes already synced stay on both. To sync again, pair again.</p>
      <div class="row">
        <button type="button" class="btn" onclick={() => (forgetting = null)}>Keep</button>
        <button type="button" class="btn go" onclick={forget}>Unpair</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .updRow {
    display: flex;
    gap: 8px;
  }
  .updRow .btn {
    flex: 1;
  }
  .split {
    border: 0;
    border-top: 1px solid var(--rule, #d9d9e2);
    margin: 6px 0;
    width: 100%;
  }
  .settings {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0 20px;
    overflow-y: auto;
    min-height: 0;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: -12px;
  }
  .back {
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: var(--ink-soft);
    display: grid;
    place-items: center;
  }
  .label {
    font-size: 12px;
    letter-spacing: 0.2em;
    color: var(--ink-soft);
  }
  svg {
    width: 22px;
    height: 22px;
    flex: none;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .back svg {
    width: 18px;
    height: 18px;
    stroke: currentColor;
    stroke-width: 2.2;
  }
  .half {
    fill: var(--accent);
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 12px;
    border-radius: 16px;
    background: var(--card);
  }
  .title {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .title div {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .title b {
    font-size: 15px;
  }
  .title span {
    font-size: 12px;
    color: var(--ink-soft);
  }
  .peer {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px 4px 4px 12px;
    min-height: 48px;
    border-radius: 12px;
    background: var(--sheet);
  }
  .peer svg {
    width: 20px;
    height: 20px;
    stroke: var(--ink-soft);
  }
  .name {
    flex: 1;
    min-width: 0;
    font-size: 14px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lnkish {
    border: 0;
    background: none;
    padding: 0;
    text-align: left;
  }
  .when {
    font-size: 12px;
    color: var(--ink-soft);
  }
  .x {
    width: 40px;
    height: 40px;
    border: 0;
    background: none;
    display: grid;
    place-items: center;
  }
  .x svg {
    width: 14px;
    height: 14px;
    stroke: var(--ink-soft);
    stroke-width: 2.2;
  }
  .pairBtn {
    height: 44px;
    border-radius: 12px;
    border: 1.5px dashed var(--rule);
    background: none;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 700;
    color: var(--accent-ink);
  }
  .pairBtn svg {
    width: 18px;
    height: 18px;
  }
  .pair {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: stretch;
  }
  .qr {
    align-self: center;
    width: 200px;
    height: 200px;
    padding: 10px;
    border-radius: 14px;
    background: #fff;
  }
  .qr :global(svg) {
    width: 100%;
    height: 100%;
  }
  .note {
    margin: 0;
    font-size: 13px;
    color: var(--ink-soft);
  }
  .digits {
    margin: 0;
    display: flex;
    justify-content: center;
    gap: 6px;
  }
  .digits span {
    width: 34px;
    height: 44px;
    border-radius: 10px;
    background: var(--sheet);
    display: grid;
    place-items: center;
    font-family: var(--display);
    font-size: 22px;
  }
  .codeRow {
    display: flex;
    gap: 8px;
  }
  .codeRow input {
    flex: 1;
    min-width: 0;
    height: 44px;
    border-radius: 12px;
    border: 1px solid var(--rule);
    background: var(--sheet);
    padding: 0 14px;
    font-family: var(--display);
    font-size: 20px;
    letter-spacing: 0.3em;
  }
  .msg {
    margin: 0;
    font-size: 13px;
    color: var(--ink);
  }
  .seg {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border-radius: 14px;
    background: var(--seg);
  }
  .seg button {
    height: 40px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-soft);
    font-size: 13px;
    font-weight: 700;
  }
  .seg button.on {
    background: var(--seg-on);
    color: var(--ink);
  }
</style>
