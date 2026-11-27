/*
 * A sideways swipe (a finger on the phone, two fingers on a PC touchpad), for going between a day's page and the
 * Pinned page. Only clearly sideways moves count, so scrolling up and down is never mistaken for one.
 * The element needs `touch-action: pan-y` so the phone hands sideways moves to the page. A part marked
 * `data-own-swipe` handles its own swipes and is left out.
 */
export interface SwipeTo {
  left?: () => void;
  right?: () => void;
}

const FAR = 70;

export function swipe(el: HTMLElement, to: SwipeTo) {
  let opts = to;
  let start: { x: number; y: number; id: number } | null = null;

  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    /* Something with its own swipe (a pin on the Pinned page) keeps it. */
    if ((e.target as Element | null)?.closest?.('[data-own-swipe]')) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const up = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    start = null;
    /* Text being selected by dragging isn't a swipe. */
    if (!getSelection()?.isCollapsed) return;
    if (Math.abs(dx) < FAR || Math.abs(dx) < Math.abs(dy) * 2) return;
    (dx < 0 ? opts.left : opts.right)?.();
  };
  const cancel = () => (start = null);

  /* Touchpad: sideways scrolling adds up; one swipe fires once, then waits for the fingers to stop. */
  let sum = 0;
  let fired = false;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const wheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.ctrlKey) return;
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      sum = 0;
      fired = false;
    }, 250);
    if (fired) return;
    sum += e.deltaX;
    if (Math.abs(sum) < FAR * 1.5) return;
    fired = true;
    /* Fingers moving left scroll right (deltaX > 0), the same as a finger swiping left on a phone. */
    (sum > 0 ? opts.left : opts.right)?.();
  };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('wheel', wheel, { passive: true });
  return {
    update(next: SwipeTo) {
      opts = next;
    },
    destroy() {
      clearTimeout(quiet);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('wheel', wheel);
    }
  };
}
