/*
 * Combining the notes of two devices. Each line keeps when it last changed (`ed`), and a deleted line stays as a
 * `gone` marker, so combining is simple and safe to repeat: for every line id, the newest version wins.
 * - A line written on only one device is kept.
 * - A line edited on both keeps the later edit.
 * - A line deleted on one device and not edited later on the other stays deleted.
 * Ties (the same moment on both) go to the deletion, then to whichever version sorts last, so both devices always
 * end up with exactly the same result.
 *
 * Light or dark is each device's own and is never sent.
 */
import type { AppState, Line } from './types';
import { cleanLines } from './store.svelte';

export interface SyncData {
  v: 1;
  lines: Line[];
}

export const syncedPart = (s: AppState): SyncData => ({ v: 1, lines: s.lines });

function newer(a: Line, b: Line): Line {
  if (a.ed !== b.ed) return a.ed > b.ed ? a : b;
  if (!!a.gone !== !!b.gone) return a.gone ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

/** Every line from both, the newest version of each. */
export function mergeLines(mine: Line[], theirs: Line[]): Line[] {
  const byId = new Map<string, Line>();
  for (const l of mine) byId.set(l.id, l);
  for (const l of theirs) {
    const had = byId.get(l.id);
    byId.set(l.id, had ? newer(had, l) : l);
  }
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Combine this device's data with the other's (both cleaned first). */
export function merge(mine: SyncData, theirs: SyncData): SyncData {
  return { v: 1, lines: mergeLines(cleanLines(mine.lines), cleanLines(theirs.lines)) };
}

/** Data from the other device, cleaned like anything read from outside. */
export function readSynced(text: string): SyncData {
  const raw = JSON.parse(text);
  return { v: 1, lines: cleanLines(raw && typeof raw === 'object' ? raw.lines : []) };
}
