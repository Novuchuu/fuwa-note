/*
 * Today's date, kept up to date: a new page starts at midnight, and when the app comes back after a while.
 */
import { dayOf, untilMidnight } from './days';

export const clock = $state({ today: dayOf(Date.now()) });

let timer: ReturnType<typeof setTimeout> | null = null;

function tick(): void {
  clock.today = dayOf(Date.now());
  if (timer) clearTimeout(timer);
  timer = setTimeout(tick, untilMidnight());
}

/** Start keeping `clock.today` right. Returns a function that stops. */
export function startClock(): () => void {
  tick();
  const back = () => document.visibilityState === 'visible' && tick();
  document.addEventListener('visibilitychange', back);
  return () => {
    if (timer) clearTimeout(timer);
    timer = null;
    document.removeEventListener('visibilitychange', back);
  };
}
