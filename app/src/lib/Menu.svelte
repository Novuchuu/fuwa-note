<script lang="ts">
  /*
   * What slides up when the flower is held: the past days (only days with notes), with a ⚙ for Settings.
   * Tapping a day opens its page (and closes this). Swipe down, tap above it, or go back to close.
   */
  import { onMount } from 'svelte';
  import { S, linesOn, noteDays, hasContent } from './store.svelte';
  import { monthOf, shortDay } from './days';
  import { clock } from './clock.svelte';
  import { opened } from './back.svelte';
  import Settings from './Settings.svelte';

  let { viewing, onpick, onclose }: { viewing: string; onpick: (day: string) => void; onclose: () => void } = $props();

  let stage = $state<'days' | 'settings'>('days');

  let release: () => void = () => {};
  onMount(() => {
    release = opened(onclose);
  });
  function close() {
    release();
    onclose();
  }

  /** A day's row: its first words (or "Photo"/"Video"), and how many lines it has. */
  function summary(day: string): { first: string; n: number } {
    const page = linesOn(day, S.lines).filter(hasContent);
    const words = page.find((l) => l.x.trim());
    const pic = page.find((l) => l.m.length)?.m[0];
    return {
      first: words ? words.x.trim() : pic ? (pic.kind.startsWith('video/') ? 'Video' : 'Photo') : '',
      n: page.length
    };
  }

  /* Today first, always; then every other day with notes, newest first, under its month. */
  const groups = $derived.by(() => {
    const days = noteDays(S.lines).filter((d) => d !== clock.today);
    const out: { month: string; days: { day: string; label: string; first: string; n: number }[] }[] = [];
    const add = (day: string, label: string) => {
      const month = monthOf(day, clock.today);
      let g = out.find((x) => x.month === month);
      if (!g) out.push((g = { month, days: [] }));
      g.days.push({ day, label, ...summary(day) });
    };
    add(clock.today, 'Today');
    for (const d of days) add(d, shortDay(d));
    return out;
  });

  function pick(day: string) {
    release();
    onpick(day);
  }

  /* Swipe the sheet down to close it. */
  let startY = 0;
  let drag = $state(0);
  let dragging = false;
  function down(e: PointerEvent) {
    dragging = true;
    startY = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (dragging) drag = Math.max(0, e.clientY - startY);
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    if (drag > 90) close();
    drag = 0;
  }
</script>

<div class="dim" role="presentation" onkeydown={(e) => e.key === 'Escape' && close()}>
  <button type="button" class="out" aria-label="Close" onclick={close}></button>
  <div class="sheet" role="dialog" aria-modal="true" aria-label={stage === 'days' ? 'Past days' : 'Settings'} style:transform="translateY({drag}px)">
    <div class="grip" role="presentation" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
      <span aria-hidden="true"></span>
    </div>
    {#if stage === 'days'}
      <div class="head">
        <span class="label">PAST DAYS</span>
        <button type="button" class="gear" aria-label="Settings" onclick={() => (stage = 'settings')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"
            ><circle cx="12" cy="12" r="3" /><path
              d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
            /></svg
          >
        </button>
      </div>
      <div class="list">
        {#each groups as g (g.month)}
          <span class="month">{g.month}</span>
          {#each g.days as d (d.day)}
            <button type="button" class="day" class:on={d.day === viewing} onclick={() => pick(d.day)}>
              <span class="when">{d.label}</span>
              <span class="first">{d.first}</span>
              <span class="n">{d.n || ''}</span>
            </button>
          {/each}
        {/each}
      </div>
    {:else}
      <Settings onback={() => (stage = 'days')} />
    {/if}
  </div>
</div>

<style>
  .dim {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    background: var(--dim);
  }
  .out {
    all: unset;
    flex: 1;
    cursor: pointer;
  }
  .sheet {
    max-height: 82vh;
    display: flex;
    flex-direction: column;
    background: var(--sheet);
    border-radius: 24px 24px 0 0;
    box-shadow: 0 -8px 30px #0000002a;
    padding-bottom: calc(24px + env(safe-area-inset-bottom, 0px));
    font-family: var(--body);
    transition: transform 0.15s;
  }
  .grip {
    display: grid;
    place-items: center;
    height: 26px;
    touch-action: none;
    cursor: grab;
  }
  .grip span {
    width: 40px;
    height: 4px;
    border-radius: 2px;
    background: var(--rule);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2px 12px 2px 24px;
  }
  .label {
    font-size: 12px;
    letter-spacing: 0.2em;
    color: var(--ink-soft);
  }
  .gear {
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: var(--ink-soft);
    display: grid;
    place-items: center;
  }
  .gear svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .list {
    overflow-y: auto;
    padding: 0 12px;
    min-height: 0;
  }
  .month {
    display: block;
    padding: 14px 12px 6px;
    font-family: var(--display);
    font-size: 15px;
    color: var(--accent);
  }
  .day {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px;
    min-height: 48px;
    border: 0;
    border-radius: 14px;
    background: transparent;
    text-align: left;
    font-family: var(--display);
  }
  .day.on {
    background: var(--accent-soft);
  }
  .when {
    flex: none;
    width: 62px;
    font-size: 16px;
  }
  .first {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 15px;
    color: var(--ink-soft);
  }
  .n {
    flex: none;
    font-family: var(--body);
    font-size: 12px;
    color: var(--ink-soft);
  }
</style>
