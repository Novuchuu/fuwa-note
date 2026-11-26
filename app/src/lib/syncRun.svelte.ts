/*
 * Running a sync, the same way Fuwa Focus does (networking in src-tauri/src/p2p.rs, combining in sync.ts).
 *
 * The phone starts every sync: it gets the PC's notes, combines them with its own, sends the result, and both
 * save it. Then photos and videos each side is missing are copied across. The PC only answers (startSyncHost).
 * The phone syncs when the app opens or comes back, every few minutes while it's open, and about 20 seconds
 * after a change. Both devices need the app open and the same Wi-Fi.
 *
 * Anything typed while a sync is under way is kept: the result is combined with the notes as they are when it
 * arrives, so a newer edit always wins over the synced copy.
 */
import { S, saveNow, onChange, wanted } from './store.svelte';
import { mergeLines, merge, readSynced, syncedPart, type SyncData } from './sync';
import { retryMissing } from './media.svelte';
import {
  canSync,
  onDesktopApp,
  syncPeers,
  syncOpen,
  syncSend,
  syncFinish,
  syncCancel,
  syncReply,
  syncSetName,
  deviceName,
  onSyncEvent,
  syncMe,
  type SyncPeer
} from './native';

export const sync = $state({
  peers: [] as SyncPeer[],
  /** The id of the device being synced with right now. */
  busy: '',
  /** The last sync's problem, for Settings ('' when fine). */
  msg: '',
  /** PC: a phone asking to pair, waiting for an answer. */
  ask: null as { id: string; name: string } | null,
  /** This device's app version and data format. */
  me: { version: '', format: 1 },
  /** Devices that need an update before they can sync with this one: id → who should update. */
  versions: {} as Record<string, 'me' | 'them'>
});

let meLoaded = false;
export async function refreshPeers(): Promise<void> {
  if (!meLoaded) {
    const m = await syncMe();
    if (m) sync.me = m;
    meLoaded = !!m;
  }
  sync.peers = await syncPeers();
  const v: Record<string, 'me' | 'them'> = {};
  for (const p of sync.peers) {
    if (p.format && p.format > sync.me.format) v[p.id] = 'me';
    else if (p.format && p.format < sync.me.format) v[p.id] = 'them';
  }
  sync.versions = v;
}

/** Put synced lines in place, keeping anything changed here since the sync started. */
function apply(d: SyncData): void {
  S.lines = mergeLines($state.snapshot(S.lines), d.lines);
}

/** Phone: sync with one paired device. Throws a message fit to show. */
export async function syncWith(id: string): Promise<'done' | 'skip'> {
  if (sync.busy) return 'skip';
  sync.busy = id;
  try {
    if (!(await saveNow())) throw new Error("This phone couldn't save, so it didn't sync.");
    let got: Awaited<ReturnType<typeof syncOpen>>;
    try {
      got = await syncOpen(id);
    } catch (e) {
      /* Different data formats: nothing was exchanged. Settings says who should update. */
      if ((e as Error).message.startsWith('VERSION ')) {
        sync.msg = '';
        return 'skip';
      }
      throw e;
    }
    let merged: SyncData;
    try {
      merged = merge(syncedPart($state.snapshot(S) as typeof S), readSynced(got.data));
    } catch {
      syncCancel();
      throw new Error("The other device's notes couldn't be read.");
    }
    const text = JSON.stringify(merged);
    await syncSend(text);
    /* The PC has it now. */
    apply(merged);
    if (!(await saveNow())) throw new Error("Synced, but this phone couldn't save. Free up some space.");
    const files = await syncFinish(text, [...wanted(merged.lines)]);
    if (files) retryMissing();
    sync.msg = '';
    return 'done';
  } finally {
    sync.busy = '';
    await refreshPeers();
  }
}

let lastAuto = 0;
/** Quietly sync with every paired device that's reachable. At most every two minutes unless `now`. */
export async function autoSyncNow(now = false): Promise<void> {
  if (!canSync() || onDesktopApp() || sync.busy) return;
  if (!now && Date.now() - lastAuto < 120_000) return;
  lastAuto = Date.now();
  await refreshPeers();
  for (const p of sync.peers) {
    if (sync.versions[p.id]) continue;
    try {
      await syncWith(p.id);
    } catch {
      /* not home, or the PC's app is closed: try again next time */
    }
  }
}

/**
 * Phone, while the app is open: sync now, when it comes back, every few minutes, and about 20 seconds after a
 * change. Returns a function that stops.
 */
export function startAutoSync(): () => void {
  if (!canSync() || onDesktopApp()) return () => {};
  const visible = () => document.visibilityState === 'visible';
  autoSyncNow(true);
  const back = () => visible() && autoSyncNow();
  document.addEventListener('visibilitychange', back);
  const every = setInterval(() => visible() && autoSyncNow(), 3 * 60_000);
  let soon: ReturnType<typeof setTimeout> | null = null;
  const stopHook = onChange(() => {
    if (!sync.peers.length) return;
    if (soon) clearTimeout(soon);
    soon = setTimeout(() => {
      soon = null;
      if (visible() && !sync.busy) autoSyncNow(true);
    }, 20_000);
  });
  return () => {
    clearInterval(every);
    if (soon) clearTimeout(soon);
    stopHook();
    document.removeEventListener('visibilitychange', back);
  };
}

/* ---------- the PC ---------- */

/** PC: answer phones. Returns a function that stops. */
/** The device this one is answering right now ('' when none), as opposed to one it started a sync with. */
let hosting = '';

/**
 * Answer the devices that connect to this one. The PC always did; phones do too (while the app is open), so two
 * phones can sync with each other, and changes travel across every device like a small mesh. Only one sync runs
 * at a time: a device that connects while this one is busy is told so and tries again later.
 */
export async function startSyncHost(): Promise<() => void> {
  if (!canSync()) return () => {};
  if (!onDesktopApp()) syncSetName(deviceName());
  await refreshPeers();
  const stops = await Promise.all([
    onSyncEvent<{ id: string; name: string }>('pair', (p) => {
      sync.ask = { id: String(p.id), name: String(p.name).slice(0, 40) };
    }),
    onSyncEvent<{ id: string }>('begin', async (p) => {
      /* Already syncing (this phone started one of its own): the other device tries again later. */
      if (sync.busy) {
        syncReply('begin', '');
        return;
      }
      hosting = String(p.id);
      sync.busy = hosting;
      syncReply('begin', (await saveNow()) ? JSON.stringify(syncedPart($state.snapshot(S) as typeof S)) : '');
    }),
    onSyncEvent<{ id: string; data: string }>('merged', async (p) => {
      try {
        apply(readSynced(p.data));
        syncReply('merged', (await saveNow()) ? 'ok' : '');
      } catch {
        syncReply('merged', '');
      }
    }),
    onSyncEvent<{ id: string; ok: boolean; files: number }>('done', async (p) => {
      if (hosting === String(p.id)) {
        hosting = '';
        sync.busy = '';
      }
      if (p.files) retryMissing();
      await refreshPeers();
    })
  ]);
  return () => stops.forEach((f) => f());
}

/** PC: the answer to "Pair with <phone>?". */
export function answerPair(yes: boolean): void {
  sync.ask = null;
  syncReply('pair', yes ? 'yes' : 'no');
  if (yes) setTimeout(refreshPeers, 500);
}
