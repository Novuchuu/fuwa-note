<script lang="ts">
  /*
   * The Pinned page: every pinned line from every day, newest day first, each with its day under it. Reached by
   * swiping right on a day's page (on the PC: a sideways swipe on the touchpad, or Alt+←). There's deliberately
   * nothing on the day page pointing to it. Tapping a line opens its day. Swiping a line left unpins it, the same
   * swipe that pins it on its page; swiping left anywhere else, Escape or the back gesture come back.
   */
  import { onMount } from 'svelte';
  import { fly } from 'svelte/transition';
  import { S, pinnedLines, setPin } from './store.svelte';
  import { clock } from './clock.svelte';
  import { toDate } from './days';
  import { opened } from './back.svelte';
  import { swipe } from './swipe';

  let { onpick, onclose }: { onpick: (day: string, id: string) => void; onclose: () => void } = $props();

  const pins = $derived(pinnedLines(S.lines));

  let release: () => void = () => {};
  onMount(() => {
    release = opened(onclose);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || (e.altKey && e.key === 'ArrowRight')) {
        e.preventDefault();
        close();
      }
    };
    /*
     * Select all takes the pins on this page only. It runs before the day page's own Ctrl+A (capture), which skips it once
     * it's handled; the day page underneath is inert while this is open, so the browser's Select all can't reach it.
     */
    const all = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'a') return;
      e.preventDefault();
      if (listEl) getSelection()?.selectAllChildren(listEl);
      else getSelection()?.removeAllRanges();
    };
    document.addEventListener('keydown', key);
    window.addEventListener('keydown', all, true);
    return () => {
      document.removeEventListener('keydown', key);
      window.removeEventListener('keydown', all, true);
    };
  });
  let listEl = $state<HTMLElement>();
  function close() {
    release();
    onclose();
  }
  function pick(day: string, id: string) {
    release();
    onpick(day, id);
  }

  /** "Today", "Yesterday", "Mon 23 Nov", or "Mon 23 Nov 2025" in another year. */
  function when(day: string): string {
    if (day === clock.today) return 'Today';
    const d = toDate(day);
    const t = toDate(clock.today);
    t.setDate(t.getDate() - 1);
    if (d.toDateString() === t.toDateString()) return 'Yesterday';
    const s = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
    return day.slice(0, 4) === clock.today.slice(0, 4) ? s : `${s} ${d.getFullYear()}`;
  }

  /*
   * Swipe a pin left to unpin it (touch only), like on a day's page. Rows are marked data-own-swipe so the page's
   * swipe (which would leave the Pinned page) ignores them, and a tap after a swipe doesn't open the day.
   */
  const UNPIN_AT = 64;
  let slide = $state<{ id: string; dx: number } | null>(null);
  let touch: { id: string; x: number; y: number; p: number; way: '' | 'side' | 'no' } | null = null;
  let slid = false;
  function rowDown(id: string, e: PointerEvent) {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    slid = false;
    touch = { id, x: e.clientX, y: e.clientY, p: e.pointerId, way: '' };
  }
  function rowMove(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.p || touch.way === 'no') return;
    const dx = e.clientX - touch.x;
    const dy = e.clientY - touch.y;
    if (!touch.way) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      touch.way = dx < 0 && Math.abs(dx) > Math.abs(dy) * 2 ? 'side' : 'no';
      if (touch.way === 'no') return;
    }
    slid = true;
    slide = { id: touch.id, dx: Math.max(0, Math.min(-dx, UNPIN_AT * 1.4)) };
  }
  function rowUp(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.p) return;
    const s = slide;
    touch = null;
    slide = null;
    if (s && s.dx >= UNPIN_AT) setPin(s.id, false);
  }
  function rowCancel() {
    touch = null;
    slide = null;
  }
  function tap(day: string, id: string) {
    if (slid) {
      slid = false;
      return;
    }
    pick(day, id);
  }

  const words = (x: string, kind?: string) => x.trim() || (kind?.startsWith('video/') ? 'Video' : 'Photo');
</script>

<div class="pins" role="dialog" aria-modal="true" aria-label="Pinned" transition:fly={{ x: -48, duration: 180 }} use:swipe={{ left: close }}>
  <div class="page">
    <header>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5" /><path d="M9 10.8V6h6v4.8l2.6 2.2c.6.5.3 1.5-.5 1.5H6.9c-.8 0-1.1-1-.5-1.5z" /><path d="M8 3h8" /></svg>
      <span class="label">Pinned</span>
    </header>
    {#if pins.length}
      <div class="list" bind:this={listEl}>
        {#each pins as l (l.id)}
          {@const sl = slide?.id === l.id ? slide.dx : 0}
          <button
            type="button"
            class="pin"
            data-own-swipe
            class:sliding={sl > 0}
            class:ready={sl >= UNPIN_AT}
            style:transform={sl ? `translateX(${-sl * 0.6}px)` : null}
            onpointerdown={(e) => rowDown(l.id, e)}
            onpointermove={rowMove}
            onpointerup={rowUp}
            onpointercancel={rowCancel}
            onclick={() => tap(l.day, l.id)}
          >
            <span class="x">{words(l.x, l.m[0]?.kind)}</span>
            <span class="d">{when(l.day)}</span>
          </button>
        {/each}
      </div>
    {:else}
      <p class="none">Nothing pinned yet</p>
    {/if}
  </div>
</div>

<style>
  .pins {
    position: fixed;
    inset: 0;
    z-index: 35;
    overflow-y: auto;
    background: var(--bg);
    touch-action: pan-y;
  }
  .page {
    max-width: 640px;
    margin: 0 auto;
    padding: calc(16px + env(safe-area-inset-top, 0px)) max(32px, env(safe-area-inset-right, 0px)) 40px max(32px, env(safe-area-inset-left, 0px));
  }
  header {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin: 20px 0 30px;
  }
  header svg {
    width: 24px;
    height: 28px;
    fill: none;
    stroke: var(--mark);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.8;
  }
  .label {
    min-height: 28px;
    display: flex;
    align-items: center;
    font-family: var(--display);
    font-size: 14px;
    color: var(--ink-soft);
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .pin {
    all: unset;
    display: flex;
    flex-direction: column;
    gap: 2px;
    cursor: pointer;
    border-radius: 8px;
  }
  .pin {
    touch-action: pan-y;
    transition:
      transform 0.18s ease,
      opacity 0.18s ease;
  }
  .pin.sliding {
    transition: none;
  }
  /* Letting go now would unpin it. */
  .pin.ready {
    opacity: 0.45;
  }
  .pin:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 4px;
  }
  .x {
    font-family: var(--display);
    font-size: 19px;
    line-height: 1.45;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  .d {
    font-family: var(--body);
    font-size: 12px;
    color: var(--ink-soft);
  }
  .none {
    margin: 0;
    text-align: center;
    font-family: var(--display);
    font-size: 15px;
    color: var(--ink-soft);
  }
</style>
