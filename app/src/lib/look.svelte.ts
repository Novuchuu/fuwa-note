/*
 * Light or dark. S.look is 'auto' (follow the device), 'light' or 'dark'. The colours are in app.css,
 * under :root and :root[data-look="dark"].
 */
import { S } from './store.svelte';

export const device = $state({ dark: false });

if (typeof window !== 'undefined' && typeof matchMedia === 'function') {
  const mq = matchMedia('(prefers-color-scheme: dark)');
  device.dark = mq.matches;
  mq.addEventListener?.('change', (e) => (device.dark = e.matches));
}

export const darkNow = (): boolean => S.look === 'dark' || (S.look === 'auto' && device.dark);

/** Put the current look on the page. Called from an effect, so it follows every change. */
export function applyLook(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (darkNow()) root.dataset.look = 'dark';
  else delete root.dataset.look;
}
