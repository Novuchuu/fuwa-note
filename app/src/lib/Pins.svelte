<script lang="ts">
  /*
   * The Pinned page: every pinned line from every day, newest day first, each with its day under it. Reached by
   * swiping right on a day's page (on the PC: a sideways swipe on the touchpad, or Alt+←). There's deliberately
   * nothing on the day page pointing to it. Tapping a line opens its day; swiping left, Escape or the back
   * gesture come back.
   */
  import { onMount } from 'svelte';
  import { fly } from 'svelte/transition';
  import { S, pinnedLines } from './store.svelte';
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
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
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

  const words = (x: string, kind?: string) => x.trim() || (kind?.startsWith('video/') ? 'Video' : 'Photo');
</script>

<div class="pins" role="dialog" aria-modal="true" aria-label="Pinned" transition:fly={{ x: -48, duration: 180 }} use:swipe={{ left: close }}>
  <div class="page">
    <header>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5" /><path d="M9 10.8V6h6v4.8l2.6 2.2c.6.5.3 1.5-.5 1.5H6.9c-.8 0-1.1-1-.5-1.5z" /><path d="M8 3h8" /></svg>
      <span class="label">Pinned</span>
    </header>
    {#if pins.length}
      <div class="list">
        {#each pins as l (l.id)}
          <button type="button" class="pin" onclick={() => pick(l.day, l.id)}>
            <span class="x">{words(l.x, l.m[0]?.kind)}</span>
            <span class="d">{when(l.day)}</span>
          </button>
        {/each}
      </div>
    {:else}
      <p class="none">Nothing pinned</p>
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
