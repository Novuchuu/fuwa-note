<script lang="ts">
  /*
   * Settings: Sync (Fuwa Focus's pairing: the PC shows a QR code, the phone scans it with its camera or types the
   * 6 digits; after that they sync on the same Wi-Fi while the app is open), light or dark, and Backup / Export
   * as text (Backup.svelte).
   */
  import { onMount } from 'svelte';
  import { S, setLook, saveNow } from './store.svelte';
  import type { Look } from './types';
  import { canSync, updateInfo, updateStart, type UpdateInfo } from './native';
  import { noteSync } from './syncRun.svelte';
  import Backup from './Backup.svelte';
  import SyncPage from '@fuwa/core/ui/SyncPage.svelte';
  import McpSettings from '@fuwa/core/ui/McpSettings.svelte';
  import HubCommandsSettings from '@fuwa/core/ui/HubCommandsSettings.svelte';

  let { onback }: { onback: () => void } = $props();

  const can = canSync();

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

  {#if !can}
    <section class="card">
      <div class="title">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3" /><path d="M18 3v4h-4M6 21v-4h4" /></svg>
        <div>
          <b>Sync</b>
          <span>Syncs on the same Wi-Fi while it's open</span>
        </div>
      </div>
      <p class="note">Sync works in the app on your phone and PC.</p>
    </section>
  {:else}
    <SyncPage s={noteSync} appName="Fuwa Note" what="Notes and photos stay on your devices. No account, and no server." />
  {/if}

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
  <HubCommandsSettings />
  <McpSettings />
</div>

<style>
  .updRow {
    display: flex;
    gap: 8px;
  }
  .updRow .btn {
    flex: 1;
  }
  .settings {
    --soft: var(--ink-soft);
    --card-solid: var(--card);
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0 20px;
    overflow-y: auto;
    min-height: 0;
    font-family: var(--body);
    font-size: 15px;
    color: var(--ink);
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
  .note {
    margin: 0;
    font-size: 13px;
    color: var(--ink-soft);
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
