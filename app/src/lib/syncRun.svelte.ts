/*
 * Running a sync. The shared runner (createSync) does the fingerprint, the delta, the undo snapshot and the
 * history. This file hands it Fuwa Note's notes, and keeps photos moving: the merged document names every
 * media key, and the native side copies those even when the shared runner does not list them.
 *
 * The phone starts every sync. Every device also answers the ones that connect to it. Paired devices sync
 * quietly. There is no notification. Background sync and the away-from-home folder stay off until turned on.
 */
import { invoke } from '@tauri-apps/api/core';
import { createSync } from '@fuwa/core/sync.svelte';
import { alive } from '@fuwa/core/merge';
import { newestElsewhere as newestCore, olderElsewhere as olderCore, newerVersion } from '@fuwa/core/versions';
import { S, saveNow, onChange, saw } from './store.svelte';
import { merge, readSynced, syncedPart, type SyncData } from './sync';
import { retryMissing } from './media.svelte';
import { canSync, onPhone, type SyncPeer } from './native';

function clean(text: string): SyncData {
  return readSynced(text);
}

function describe(before: SyncData, after: SyncData): string {
  const had = new Map(alive(before.lines).map((l) => [l.id, l.x]));
  const now = alive(after.lines);
  let n = 0;
  for (const l of now) if (had.get(l.id) !== l.x) n++;
  for (const id of had.keys()) if (!now.some((l) => l.id === id)) n++;
  if (!n) return '';
  return n === 1 ? '1 line' : `${n} lines`;
}

const engine = createSync<SyncData>({
  appName: 'Fuwa Note',
  synced: () => syncedPart($state.snapshot(S) as typeof S),
  clean,
  merge: (base, mine, theirs) => merge(base, mine, theirs),
  apply: (d) => {
    S.lines = d.lines;
    saw(d.lines);
  },
  saveNow,
  onChange,
  describe
});

const syncWithInner = engine.syncWith;
engine.syncWith = async (id) => {
  const result = await syncWithInner(id);
  /* The shared runner finishes the documents. Photos are named in those documents; try any that just arrived. */
  if (result === 'done') retryMissing();
  return result;
};

const setBackgroundInner = engine.setBackground;
engine.setBackground = async (on) => {
  await setBackgroundInner(on);
  try {
    bridge()?.setEnabled(on);
  } catch {
    /* the native command also asks Android; a browser has no bridge */
  }
};

export const sync = engine.sync;

export { newerVersion };

function corePeer(p: SyncPeer) {
  return { ...p, apk: p.apk === true };
}

export function newestElsewhere(peers: SyncPeer[] = sync.peers, me = sync.me) {
  return newestCore(peers.map(corePeer), me);
}

export function olderElsewhere(peers: SyncPeer[] = sync.peers, me = sync.me) {
  return olderCore(peers.map(corePeer), me);
}

export const refreshPeers = engine.refreshPeers;
export const syncWith = engine.syncWith;
export const updateFromPc = engine.updateFromPc;
export const loadBackground = engine.loadBackground;
export const setBackground = engine.setBackground;

/** The object the shared Sync page reads. */
export const noteSync = engine;

function bridge(): { due(): boolean; clearDue(): void; setEnabled(on: boolean): void } | null {
  const b = (globalThis as unknown as { FuwaBackground?: { due(): boolean; clearDue(): void; setEnabled(on: boolean): void } }).FuwaBackground;
  return b && typeof b.due === 'function' ? b : null;
}

/** After the alarm, or a wake file: sync with every paired device that is on a matching format. */
async function syncAll(): Promise<void> {
  if (!canSync() || sync.busy) return;
  await engine.refreshPeers();
  for (const p of sync.peers) {
    const v = engine.versionState(p);
    if (v === 'update-me' || v === 'update-them') continue;
    try {
      const r = await engine.syncWith(p.id);
      if (r === 'done') retryMissing();
    } catch {
      /* not home, or the other app is closed */
    }
  }
}

/**
 * Phone, while the app is open. Also, when Android's background alarm has fired, sync and clear that mark.
 * No notification either way.
 */
export function startAutoSync(): () => void {
  const stop = engine.startAutoSync();
  const due = () => {
    if (document.visibilityState !== 'visible') return;
    const b = bridge();
    if (!onPhone() || !b) return;
    try {
      if (b.due() !== true) return;
    } catch {
      return;
    }
    void syncAll().finally(() => {
      try {
        b.clearDue();
      } catch {
        /* the next resume tries again */
      }
    });
  };
  document.addEventListener('visibilitychange', due);
  due();
  return () => {
    stop();
    document.removeEventListener('visibilitychange', due);
  };
}

/** Answer devices that connect, and sync once if a background helper left a wake file. The file is already gone. */
export async function startSyncHost(): Promise<() => void> {
  const stop = await engine.startSyncHost();
  let stopDone = () => {};
  if (canSync()) {
    const { listen } = await import('@tauri-apps/api/event');
    const un = await listen<{ files?: number }>('fuwa-sync-done', (e) => {
      if (e.payload?.files) retryMissing();
    });
    stopDone = () => {
      un();
    };
    const wake = await invoke<boolean>('sync_take_wake').catch(() => false);
    if (wake) void syncAll();
  }
  return () => {
    stop();
    stopDone();
  };
}

/** The answer to "Pair with <device>?". A yes publishes this device's notes for a new phone on this computer. */
export function answerPair(yes: boolean): void {
  engine.answerPair(yes);
  if (yes) {
    setTimeout(() => {
      invoke('sync_after_pair').catch(() => {});
    }, 400);
  }
}
