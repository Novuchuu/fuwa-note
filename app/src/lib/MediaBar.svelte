<script lang="ts">
  /*
   * While typing, a slim bar sits on top of the keyboard: "Photo or video", the camera, and Done.
   * On the phone, "Photo or video" opens one row of the phone's newest photos and videos (RecentMedia.kt), with
   * the camera first and "All photos" for anything older. On the PC it opens the file picker.
   *
   * Where it goes: added to a line with words, it's a small square at the end of the line; added to an empty
   * line, it's shown full width and the caret moves to a new line under it.
   *
   * Every button keeps the keyboard's focus where it is (pointerdown is cancelled), so the line being typed in
   * stays the one the photo goes to.
   */
  import { tick } from 'svelte';
  import { editing, pinned } from './Lines.svelte';
  import { S, addLine, addMedia } from './store.svelte';
  import { fromFile, fromRecent, clipLength } from './media.svelte';
  import { hasRecent, recentAccess, askRecentAccess, openAppSettings, recentMedia, onPhone, type Recent } from './native';
  import type { Media } from './types';

  const phone = hasRecent();

  let open = $state(false);
  let items = $state<Recent[]>([]);
  let access = $state<'all' | 'some' | 'none'>('none');
  let asked = $state(false);
  let busy = $state('');
  let msg = $state('');
  let camIn = $state<HTMLInputElement>();
  let allIn = $state<HTMLInputElement>();

  /* Sit right on top of the keyboard, whichever way this phone resizes the page for it. */
  let lift = $state(0);
  $effect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const place = () => (lift = Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    place();
    vv.addEventListener('resize', place);
    vv.addEventListener('scroll', place);
    return () => {
      vv.removeEventListener('resize', place);
      vv.removeEventListener('scroll', place);
    };
  });

  /* The row closes when typing stops. */
  $effect(() => {
    if (!editing.id) open = false;
  });

  const keep = (e: PointerEvent) => e.preventDefault();

  async function load() {
    access = recentAccess();
    if (access === 'none' && !asked) {
      asked = true;
      access = await askRecentAccess();
    }
    if (access !== 'none') items = await recentMedia(30);
  }

  async function photoOrVideo() {
    msg = '';
    if (!phone) {
      pick(allIn);
      return;
    }
    open = !open;
    if (open) await load();
  }

  async function more() {
    access = await askRecentAccess();
    if (access !== 'none') items = await recentMedia(30);
  }

  /** The file pickers take the focus away for a while: keep the line until they're done. */
  function pick(input: HTMLInputElement | undefined) {
    if (!input || !editing.id) return;
    const id = editing.id;
    pinned.add(id);
    const done = () => setTimeout(() => pinned.delete(id), 1500);
    input.addEventListener('cancel', done, { once: true });
    input.dataset.line = id;
    input.dataset.day = editing.day;
    input.dataset.empty = editing.empty ? '1' : '';
    input.value = '';
    input.click();
  }

  /** Put a finished photo or video on its line (making the line first if it was the empty one at the end). */
  async function place(id: string, day: string, m: Media) {
    if (!S.lines.some((l) => l.id === id && !l.gone)) addLine(day, { id });
    if (!addMedia(id, m)) {
      msg = 'That line is full of pictures.';
      return;
    }
    if (m.big) {
      /* Full width: carry on typing on a new line under it. */
      const next = addLine(day, { after: id });
      await tick();
      const el = document.getElementById('ln-' + next) as HTMLTextAreaElement | null;
      el?.focus();
    }
  }

  async function addRecent(r: Recent) {
    if (busy || !editing.id) return;
    const id = editing.id;
    const day = editing.day;
    const big = editing.empty;
    busy = r.id;
    msg = '';
    pinned.add(id);
    try {
      await place(id, day, await fromRecent(r, big));
    } catch (e) {
      msg = (e as Error).message;
    } finally {
      busy = '';
      pinned.delete(id);
    }
  }

  async function addFiles(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const id = input.dataset.line ?? '';
    const day = input.dataset.day ?? '';
    const big = input.dataset.empty === '1';
    const files = [...(input.files ?? [])].slice(0, 12);
    if (!id || !day || !files.length) {
      pinned.delete(id);
      return;
    }
    busy = 'file';
    msg = '';
    try {
      for (const f of files) {
        try {
          await place(id, day, await fromFile(f, big && files.length === 1));
        } catch (err) {
          msg = (err as Error).message;
        }
      }
    } finally {
      busy = '';
      pinned.delete(id);
      input.value = '';
    }
  }

  function done() {
    (document.activeElement as HTMLElement | null)?.blur();
  }
</script>

<input bind:this={camIn} class="sr" type="file" accept="image/*" capture="environment" tabindex="-1" aria-hidden="true" onchange={addFiles} />
<input bind:this={allIn} class="sr" type="file" accept="image/*,video/*" multiple tabindex="-1" aria-hidden="true" onchange={addFiles} />

{#if editing.id}
  <div class="bar" style:bottom="{lift}px">
    {#if open}
      <div class="top">
        <button type="button" class="icon" aria-label="Close pictures" onpointerdown={keep} onclick={() => (open = false)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        {#if msg}<span class="msg" role="status">{msg}</span>{:else}<span class="grow"></span>{/if}
        {#if access === 'some'}
          <button type="button" class="txt" onpointerdown={keep} onclick={more}>Choose more</button>
        {/if}
        <button type="button" class="txt" onpointerdown={keep} onclick={() => pick(allIn)}>All photos</button>
      </div>
      <div class="row">
        <button type="button" class="tile cam" aria-label="Take a photo" onpointerdown={keep} onclick={() => pick(camIn)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
        </button>
        {#if access === 'none' && asked}
          <div class="none">
            <span>Photos aren't allowed.</span>
            <button type="button" class="txt" onpointerdown={keep} onclick={openAppSettings}>Allow</button>
          </div>
        {/if}
        {#each items as r (r.id)}
          <button
            type="button"
            class="tile"
            class:wait={busy === r.id}
            aria-label={r.video ? `Video, ${clipLength(r.dur / 1000)}` : 'Photo'}
            disabled={!!busy}
            onpointerdown={keep}
            onclick={() => addRecent(r)}
          >
            {#if r.thumb}<img src={r.thumb} alt="" draggable="false" />{/if}
            {#if r.video}<span class="len" aria-hidden="true">{clipLength(r.dur / 1000)}</span>{/if}
          </button>
        {/each}
      </div>
    {:else}
      <div class="strip">
        <button type="button" class="add" onpointerdown={keep} onclick={photoOrVideo} disabled={busy === 'file'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="M4 17l5-5 4 4 3-3 4 4" /></svg>
          {busy === 'file' ? 'Adding…' : 'Photo or video'}
        </button>
        {#if onPhone()}
          <button type="button" class="icon" aria-label="Take a photo" onpointerdown={keep} onclick={() => pick(camIn)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          </button>
        {/if}
        {#if msg}<span class="msg" role="status">{msg}</span>{:else}<span class="grow"></span>{/if}
        <button type="button" class="txt" onpointerdown={keep} onclick={done}>Done</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .bar {
    position: fixed;
    left: 0;
    right: 0;
    z-index: 20;
    background: var(--bg);
    border-top: 1px solid var(--rule);
    padding: 4px max(10px, env(safe-area-inset-right, 0px)) 4px max(10px, env(safe-area-inset-left, 0px));
    font-family: var(--body);
  }
  .strip,
  .top {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .grow {
    flex: 1;
  }
  .msg {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    color: var(--ink-soft);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding: 0 6px;
  }
  svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .add {
    height: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: 12px;
    display: flex;
    align-items: center;
    gap: 8px;
    background: var(--accent-soft);
    color: var(--accent-ink);
    font-size: 14px;
    font-weight: 700;
  }
  .icon {
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 12px;
    background: none;
    color: var(--ink-soft);
    display: grid;
    place-items: center;
  }
  .txt {
    height: 44px;
    padding: 0 12px;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 14px;
    font-weight: 700;
  }
  .top {
    height: 40px;
  }
  .top .icon {
    height: 40px;
  }
  .row {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding: 2px 4px 8px;
    scrollbar-width: none;
  }
  .tile {
    position: relative;
    flex: none;
    width: 76px;
    height: 76px;
    border: 0;
    padding: 0;
    border-radius: 14px;
    overflow: hidden;
    background: var(--tile);
  }
  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .tile.cam {
    background: var(--accent-soft);
    color: var(--accent-ink);
    display: grid;
    place-items: center;
  }
  .tile.cam svg {
    width: 24px;
    height: 24px;
  }
  .tile.wait {
    opacity: 0.5;
  }
  .tile:disabled:not(.wait) {
    opacity: 0.85;
  }
  .len {
    position: absolute;
    right: 5px;
    bottom: 5px;
    padding: 1px 5px;
    border-radius: 6px;
    background: #000000a0;
    color: #fff;
    font-size: 10px;
  }
  .none {
    flex: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0 8px;
    font-size: 12px;
    color: var(--ink-soft);
  }
  .none .txt {
    height: 32px;
    padding: 0;
    text-align: left;
  }
</style>
