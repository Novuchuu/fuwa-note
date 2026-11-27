<script lang="ts">
  /*
   * While the keyboard is up, a slim bar sits on top of it: the camera, the pin (pins the line being typed in, so
   * it shows on the Pinned page too; Ctrl+P on the PC), and Done. The camera takes a photo and
   * puts it on the line being typed in (on the PC, where there is no camera here, it opens the file picker).
   *
   * Where it goes: on a line with words, it's a small square at the end of the line; on an empty line, it's shown
   * full width and the caret moves to a new line under it.
   *
   * On the phone the bar only shows while the keyboard is open. Closing the keyboard (back gesture or Done) also
   * takes the caret out of the line, so an empty line is tidied away.
   *
   * Every button keeps the keyboard's focus where it is (pointerdown is cancelled), so the line being typed in
   * stays the one the photo goes to.
   */
  import { tick, untrack } from 'svelte';
  import { editing, pinned } from './Lines.svelte';
  import { S, addLine, addMedia, hasContent, setPin } from './store.svelte';
  import { fromFile } from './media.svelte';
  import { onPhone } from './native';
  import type { Media } from './types';

  const phone = onPhone();

  let busy = $state(false);
  let msg = $state('');
  let camIn = $state<HTMLInputElement>();

  /* Where the keyboard's top is, and whether it's open: the visible page is clearly shorter than the tallest it
   * has been at this width. Works whether the phone shrinks the page or slides the keyboard over it. */
  let lift = $state(0);
  let keyboard = $state(false);
  $effect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let tallest = 0;
    let width = 0;
    const place = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = 0;
      }
      tallest = Math.max(tallest, vv.height + vv.offsetTop);
      lift = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const open = tallest - vv.height > 120;
      /* The keyboard was put away: the caret leaves the line too. */
      if (keyboard && !open && phone && editing.id) (document.activeElement as HTMLElement | null)?.blur?.();
      keyboard = open;
    };
    /* Untracked: the effect must not start over (and forget the page's height) when `keyboard` changes. */
    untrack(place);
    vv.addEventListener('resize', place);
    vv.addEventListener('scroll', place);
    return () => {
      vv.removeEventListener('resize', place);
      vv.removeEventListener('scroll', place);
    };
  });

  const show = $derived(!!editing.id && (keyboard || !phone));

  const keep = (e: PointerEvent) => e.preventDefault();

  /** The camera takes the focus away for a while: keep the line until it's done. */
  function camera() {
    const input = camIn;
    if (!input || !editing.id) return;
    msg = '';
    const id = editing.id;
    pinned.add(id);
    input.addEventListener('cancel', () => setTimeout(() => pinned.delete(id), 1500), { once: true });
    input.dataset.line = id;
    input.dataset.day = editing.day;
    input.dataset.empty = editing.empty ? '1' : '';
    input.value = '';
    input.click();
  }

  /** Put the photo on its line (making the line first if it was the empty one at the end). */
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
      (document.getElementById('ln-' + next) as HTMLTextAreaElement | null)?.focus();
    }
  }

  async function taken(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const id = input.dataset.line ?? '';
    const day = input.dataset.day ?? '';
    const big = input.dataset.empty === '1';
    const file = input.files?.[0];
    if (!id || !day || !file) {
      pinned.delete(id);
      return;
    }
    busy = true;
    try {
      await place(id, day, await fromFile(file, big));
    } catch (err) {
      msg = (err as Error).message;
    } finally {
      busy = false;
      pinned.delete(id);
      input.value = '';
    }
  }

  /* The line being typed in (null while it's still the empty one at the end). */
  const cur = $derived(S.lines.find((l) => l.id === editing.id && !l.gone) ?? null);
  const canPin = $derived(!!cur && hasContent(cur));
  function pin() {
    if (cur && canPin) setPin(cur.id, !cur.pin);
  }

  function done() {
    (document.activeElement as HTMLElement | null)?.blur();
  }
</script>

<input bind:this={camIn} class="sr" type="file" accept="image/*" capture="environment" tabindex="-1" aria-hidden="true" onchange={taken} />

{#if show}
  <div class="bar" style:bottom="{lift}px">
    <button type="button" class="icon" aria-label={phone ? 'Take a photo' : 'Add a photo'} disabled={busy} onpointerdown={keep} onclick={camera}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
    </button>
    <button type="button" class="icon pin" class:on={!!cur?.pin} aria-label="Pin this line" aria-pressed={!!cur?.pin} disabled={!canPin} onpointerdown={keep} onclick={pin}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5" /><path d="M9 10.8V6h6v4.8l2.6 2.2c.6.5.3 1.5-.5 1.5H6.9c-.8 0-1.1-1-.5-1.5z" /><path d="M8 3h8" /></svg>
    </button>
    {#if msg}<span class="msg" role="status">{msg}</span>{:else}<span class="grow">{busy ? 'Adding…' : ''}</span>{/if}
    <button type="button" class="txt" onpointerdown={keep} onclick={done}>Done</button>
  </div>
{/if}

<style>
  .bar {
    position: fixed;
    left: 0;
    right: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 4px;
    background: var(--bg);
    border-top: 1px solid var(--rule);
    padding: 4px max(10px, env(safe-area-inset-right, 0px)) 4px max(10px, env(safe-area-inset-left, 0px));
    font-family: var(--body);
  }
  .grow {
    flex: 1;
    font-size: 12px;
    color: var(--ink-soft);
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
  .icon {
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 12px;
    background: var(--accent-soft);
    color: var(--accent-ink);
    display: grid;
    place-items: center;
  }
  .icon:disabled {
    opacity: 0.6;
  }
  .pin {
    background: none;
    color: var(--accent);
  }
  .pin.on {
    background: var(--accent-soft);
    color: var(--accent-ink);
  }
  .pin.on svg path:nth-child(2) {
    fill: currentColor;
  }
  .pin:disabled {
    opacity: 0.35;
  }
  svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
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
</style>
