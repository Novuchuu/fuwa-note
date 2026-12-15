import { sameAppPeer, type SyncMe } from '@fuwa/core/versions';
import type { SyncPeer } from './native';
import type { AppState } from './types';

export type OnboardChoice = 'fresh' | 'restore' | 'sync';

function lineHasContent(line: unknown): boolean {
  if (!line || typeof line !== 'object') return false;
  const l = line as Record<string, unknown>;
  if (l.gone === true) return false;
  const x = typeof l.x === 'string' ? l.x.trim() : '';
  return x !== '' || (Array.isArray(l.m) && l.m.length > 0);
}

/** True while the first-run sheet should cover the main page. */
export function needsOnboarding(s: Pick<AppState, 'onboarded'>): boolean {
  return !s.onboarded;
}

/** Whether saved data implies onboarding is done (upgrades and restored notes). */
export function inferOnboarded(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (r.onboarded === true) return true;
  if (!Array.isArray(r.lines)) return false;
  for (const line of r.lines) {
    if (lineHasContent(line)) return true;
  }
  return false;
}

/** Auto-mark What's new only after onboarding, never while waiting to sync. */
export function shouldAutoMarkNews(s: Pick<AppState, 'onboarded' | 'news' | 'lines'>): boolean {
  return s.onboarded && !s.news && !s.lines.length;
}

/** Do not write state until onboarding finishes (or loaded data was already onboarded). */
export function mayPersistState(onboarded: boolean): boolean {
  return onboarded;
}

/** While syncing on first run, do not create placeholder notes or news entries. */
export function shouldBlockSeeding(onboarded: boolean, awaitingFirstSync: boolean): boolean {
  return !onboarded && awaitingFirstSync;
}

/** Paired devices that run Fuwa Note (not other Fuwa apps on the same pairing). */
export function noteAppPeers(peers: SyncPeer[], me: SyncMe): SyncPeer[] {
  return peers.filter((p) => sameAppPeer(p, me));
}