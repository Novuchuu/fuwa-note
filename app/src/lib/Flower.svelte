<script lang="ts">
  /*
   * The ✿ at the top. Holding it fills a ring around it; when the ring is full (HOLD_MS), `onhold` runs
   * (past days slide up). Letting go early does nothing. Enter or Space on a keyboard opens it straight away.
   */
  let { onhold }: { onhold: () => void } = $props();

  const HOLD_MS = 600;
  let holding = $state(false);
  let timer: ReturnType<typeof setTimeout> | null = null;

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    holding = false;
  }

  function down(e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* fine without */
    }
    stop();
    holding = true;
    timer = setTimeout(() => {
      timer = null;
      holding = false;
      navigator.vibrate?.(12);
      onhold();
    }, HOLD_MS);
  }

  function key(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onhold();
    }
  }
</script>

<button
  class="flower"
  class:holding
  type="button"
  aria-label="Hold for past days"
  onpointerdown={down}
  onpointerup={stop}
  onpointercancel={stop}
  onkeydown={key}
  oncontextmenu={(e) => e.preventDefault()}
>
  <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
    <circle class="track" cx="28" cy="28" r="22" />
    <circle class="fill" cx="28" cy="28" r="22" style:transition-duration={holding ? HOLD_MS + 'ms' : '200ms'} />
  </svg>
  <span aria-hidden="true">✿</span>
</button>

<style>
  .flower {
    all: unset;
    position: relative;
    width: 56px;
    height: 56px;
    display: grid;
    place-items: center;
    cursor: pointer;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    border-radius: 50%;
  }
  .flower:focus-visible {
    outline: 2px solid var(--accent);
  }
  svg {
    position: absolute;
    inset: 0;
    transform: rotate(-90deg);
  }
  circle {
    fill: none;
    stroke-width: 2.5;
  }
  .track {
    stroke: var(--accent-soft);
    opacity: 0;
    transition: opacity 0.2s;
  }
  .fill {
    stroke: var(--accent);
    stroke-linecap: round;
    stroke-dasharray: 138.2;
    stroke-dashoffset: 138.2;
    transition-property: stroke-dashoffset;
    transition-timing-function: linear;
  }
  .holding .track {
    opacity: 1;
  }
  .holding .fill {
    stroke-dashoffset: 0;
  }
  span {
    position: relative;
    font-size: 18px;
    color: var(--accent);
    transition: transform 0.3s;
  }
  .holding span {
    transform: scale(1.25);
  }
</style>
