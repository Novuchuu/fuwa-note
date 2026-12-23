/*
 * Combining the notes of two devices.
 *
 * A line that only has `ed` (an older Fuwa Note, or a file from before this version) still merges by that
 * wall time: the newest version of each line wins, a deletion wins a tie, and both devices reach the same
 * list. A line stamped with `_fuwa` uses a version vector. The wall clock is stored and is not what picks
 * the winner, so a clock set years ahead cannot hide an edit it never saw. A tombstone beats the versions
 * it had seen; an edit it had not seen is kept.
 *
 * Light or dark, and this device's clock, are never sent.
 */
import type { Line } from './types';
import { cleanLines } from './store.svelte';
import { isGone, merge3, migrateMod } from '@fuwa/core/merge';

export interface SyncData {
  v: 1;
  lines: Line[];
}

const SPEC = { lists: ['lines'] as const };

export const syncedPart = (s: { lines: Line[] }): SyncData => ({ v: 1, lines: s.lines });

function newer(a: Line, b: Line): Line {
  if (a.ed !== b.ed) return a.ed > b.ed ? a : b;
  if (!!a.gone !== !!b.gone) return a.gone ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

/** Every line from both, the newest version of each. For lines that have no version vector. */
export function mergeLines(mine: Line[], theirs: Line[]): Line[] {
  const byId = new Map<string, Line>();
  for (const l of mine) byId.set(l.id, l);
  for (const l of theirs) {
    const had = byId.get(l.id);
    byId.set(l.id, had ? newer(had, l) : l);
  }
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function withMod(line: Line): Line {
  const mod = typeof line.mod === 'number' && Number.isFinite(line.mod) ? line.mod : line.ed;
  return { ...line, mod };
}

function fromMerged(line: Line): Line {
  const mod = typeof line.mod === 'number' && Number.isFinite(line.mod) ? line.mod : line.ed || 0;
  const next: Line = { ...line, mod, ed: line.ed || mod };
  if (isGone(next as unknown as { id: string } & Record<string, unknown>)) next.gone = true;
  else delete next.gone;
  return next;
}

/**
 * Combine this device's data with the other's. `base` is what both had after their last sync (null when
 * they have never synced, or one side lost it). fuwa-core `merge3` keeps wall-time rules for rows with no
 * `_fuwa` and version vectors where stamps exist, so many-device merges never drop edits.
 */
export function merge(base: SyncData | null, mine: SyncData, theirs: SyncData): SyncData {
  const norm = (d: SyncData | null) => (d ? { v: 1 as const, lines: cleanLines(d.lines).map(withMod) } : null);
  const out = merge3(norm(base), norm(mine)!, norm(theirs)!, SPEC);
  return { v: 1, lines: (out.lines as Line[]).map(fromMerged) };
}

/** Data from the other device, cleaned like anything read from outside. */
export function readSynced(text: string): SyncData {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new Error("The other device's data couldn't be read.");
  }
  const body = raw && typeof raw === 'object' ? (raw as { lines?: unknown }) : {};
  const migrated = migrateMod({ lines: cleanLines(body.lines) }, SPEC);
  return { v: 1, lines: migrated.lines };
}
