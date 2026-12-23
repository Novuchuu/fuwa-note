<script lang="ts">
  /*
   * Settings: two cards that open when tapped.
   * - Backup: everything (with photos and videos) as one file to send or save, and Restore from such a file.
   *   Restoring only adds (backup.ts restoreBackup), so it can't wipe anything.
   * - Export as text: the words as Markdown or plain text, for other apps.
   */
  import { BACKUP_MAX, backupCounts, exportText, packBackup, readBackup, restoreBackup, type Found } from './backup';
  import { fileWays, onDesktopApp, saveFile, sendFile, showSaved } from './native';

  const ways = fileWays();
  let open = $state<'' | 'backup' | 'export'>('');
  const toggle = (c: 'backup' | 'export') => {
    open = open === c ? '' : c;
    msg = '';
    found = null;
  };

  const counts = $derived(open === 'backup' ? backupCounts() : null);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  let msg = $state('');
  let busy = $state(false);
  let saved = $state(false);

  async function hand(how: 'send' | 'save', file: string, text: string, extra = '') {
    saved = false;
    if (how === 'send') {
      msg = sendFile(file, text) ? extra : "Couldn't open the share menu. Try Save to files.";
      return;
    }
    const where = await saveFile(file, text);
    saved = !!where;
    msg = where ? `Saved to ${where}.${extra ? ' ' + extra : ''}` : "Couldn't save the file.";
  }

  async function backup(how: 'send' | 'save') {
    busy = true;
    msg = 'Getting it ready…';
    try {
      const b = await packBackup();
      await hand(how, b.file, b.text, b.videosLeft ? plural(b.videosLeft, 'video was', 'videos were') + ' too big to fit.' : '');
    } catch {
      msg = "Couldn't make the backup.";
    } finally {
      busy = false;
    }
  }

  let kind = $state<'md' | 'txt'>('md');
  async function exportAs(how: 'send' | 'save') {
    const e = exportText(kind);
    if (!e) {
      msg = 'Nothing written yet.';
      return;
    }
    await hand(how, e.file, e.text);
  }

  /* Restore: pick the file, see what's in it, then add it. */
  let found = $state<(Found & { name: string }) | null>(null);
  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    msg = '';
    saved = false;
    const r = f.size > BACKUP_MAX ? null : readBackup(await f.text());
    found = r ? { ...r, name: f.name } : null;
    if (!r) msg = "That isn't a Fuwa Note backup.";
  }
  async function restore() {
    const f = found;
    if (!f) return;
    found = null;
    busy = true;
    try {
      const n = await restoreBackup(f);
      msg = n ? plural(n, 'line', 'lines') + ' added.' : 'Everything in it was already here.';
    } finally {
      busy = false;
    }
  }
  let fileIn = $state<HTMLInputElement>();
</script>

<section class="card">
  <button type="button" class="title" aria-expanded={open === 'backup'} onclick={() => toggle('backup')}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16v12H4z" /><path d="M8 7V4h8v3M10 12h4" /></svg>
    <div><b>Backup</b><span>Everything, with photos</span></div>
    <svg class="chev" class:up={open === 'backup'} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
  </button>
  {#if open === 'backup'}
    {#if counts}<p class="note">{plural(counts.days, 'day', 'days')}, {plural(counts.lines, 'line', 'lines')}{counts.pics ? ', ' + plural(counts.pics, 'photo', 'photos') : ''}</p>{/if}
    <div class="row">
      {#if ways.send}<button type="button" class="btn go" disabled={busy} onclick={() => backup('send')}>Send…</button>{/if}
      {#if ways.save}<button type="button" class="btn" class:go={!ways.send} disabled={busy} onclick={() => backup('save')}>{onDesktopApp() ? 'Save to Downloads' : 'Save to files'}</button>{/if}
    </div>
    {#if found}
      <div class="found">
        <p class="note">{found.name}: {plural(found.days, 'day', 'days')}, {plural(found.count, 'line', 'lines')}</p>
        <div class="row">
          <button type="button" class="btn quiet" onclick={() => (found = null)}>Cancel</button>
          <button type="button" class="btn go" onclick={restore}>Add them</button>
        </div>
      </div>
    {:else}
      <button type="button" class="btn quiet edge" disabled={busy} onclick={() => fileIn?.click()}>Restore a backup…</button>
    {/if}
    <input bind:this={fileIn} class="sr" type="file" accept=".json,application/json" tabindex="-1" aria-hidden="true" onchange={pick} />
  {/if}
  {#if open === 'backup' && msg}<p class="msg" role="status">{msg}{#if saved && onDesktopApp()}&nbsp;<button type="button" class="lnk" onclick={showSaved}>Show</button>{/if}</p>{/if}
</section>

<section class="card">
  <button type="button" class="title" aria-expanded={open === 'export'} onclick={() => toggle('export')}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l3 3v15H6z" /><path d="M9 11h6M9 15h6" /></svg>
    <div><b>Export as text</b><span>Words only, for other apps</span></div>
    <svg class="chev" class:up={open === 'export'} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
  </button>
  {#if open === 'export'}
    <div class="seg" role="radiogroup" aria-label="Format">
      <button type="button" role="radio" aria-checked={kind === 'md'} class:on={kind === 'md'} onclick={() => (kind = 'md')}>Markdown</button>
      <button type="button" role="radio" aria-checked={kind === 'txt'} class:on={kind === 'txt'} onclick={() => (kind = 'txt')}>Plain text</button>
    </div>
    <div class="row">
      {#if ways.send}<button type="button" class="btn go" onclick={() => exportAs('send')}>Send…</button>{/if}
      {#if ways.save}<button type="button" class="btn" class:go={!ways.send} onclick={() => exportAs('save')}>{onDesktopApp() ? 'Save to Downloads' : 'Save to files'}</button>{/if}
    </div>
    {#if msg}<p class="msg" role="status">{msg}{#if saved && onDesktopApp()}&nbsp;<button type="button" class="lnk" onclick={showSaved}>Show</button>{/if}</p>{/if}
  {/if}
</section>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 12px;
    border-radius: 16px;
    background: var(--card);
  }
  .title {
    all: unset;
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 40px;
    cursor: pointer;
    color: var(--ink);
    font-family: var(--body);
  }
  .title:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 4px;
    border-radius: 8px;
  }
  .title div {
    flex: 1;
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
  .chev {
    width: 18px;
    height: 18px;
    stroke: var(--ink-soft);
    transition: transform 0.2s ease;
  }
  .chev.up {
    transform: rotate(180deg);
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
  .found {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: 14px;
    background: var(--sheet);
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
    grid-template-columns: repeat(2, minmax(0, 1fr));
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
