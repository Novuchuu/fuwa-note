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
  syncGetUpdate,
  installUpdate,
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
  versions: {} as Record<string, 'me' | 'them'>,
  /** Phone: "Update" from a PC under way or just done. */
  update: null as null | { id: string; got: number; total: number; step: 'copying' | 'allow' | 'error'; msg: string }
});

/* ---------- versions across devices (the same as Fuwa Focus) ---------- */

/** "0.10.2" > "0.9.0". Compares the dotted numbers; anything else counts as 0. */
export function newerVersion(a: string, b: string): boolean {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

/**
 * The newest Fuwa Note on any paired device (or one a paired device heard of: every sync passes that along, so
 * the news reaches all your devices), when it's newer than this one: which version, which device has it, and the
 * paired PC that can send it to this phone. `must`: this device can't sync with it until it updates.
 */
export function newestElsewhere(peers = sync.peers, me = sync.me): { version: string; by: string; from: SyncPeer | null; must: boolean } | null {
  if (!me.version) return null;
  let best: { version: string; by: string; from: SyncPeer | null; must: boolean } | null = null;
  for (const p of peers) {
    const seen: [string, string][] = [[p.version, p.name]];
    if (p.best_v) seen.push([p.best_v, p.best_by || p.name]);
    for (const [v, by] of seen) {
      if (!v || !newerVersion(v, me.version)) continue;
      if (!best || newerVersion(v, best.version)) best = { version: v, by, from: null, must: false };
    }
  }
  if (!best) return null;
  const b = best;
  b.from = peers.find((p) => p.apk && p.version === b.version) ?? null;
  b.must = peers.some((p) => !!p.format && p.format > me.format);
  return b;
}

/** A paired device with an older Fuwa Note than this one (the oldest), or null. */
export function olderElsewhere(peers = sync.peers, me = sync.me): SyncPeer | null {
  if (!me.version) return null;
  return peers.filter((p) => p.version && newerVersion(me.version, p.version)).sort((a, b) => (newerVersion(a.version, b.version) ? 1 : -1))[0] ?? null;
}

/**
 * Phone: "Update" from a paired PC. Copies the phone app over Wi-Fi (sync.update shows how far), then hands it to
 * Android, which asks the person and only accepts it if it is signed like this app.
 */
export async function updateFromPc(id: string): Promise<void> {
  if (sync.update?.step === 'copying') return;
  sync.update = { id, got: 0, total: 0, step: 'copying', msg: '' };
  try {
    const path = await syncGetUpdate(id, (got, total) => {
      if (sync.update) Object.assign(sync.update, { got, total });
    });
    const r = installUpdate(path);
    if (r === 'ok') sync.update = null;
    else if (r === 'allow') sync.update = { id, got: 0, total: 0, step: 'allow', msg: 'Allow Fuwa Note to install updates, then come back and tap Update again.' };
    else throw new Error("Android didn't open the update.");
  } catch (e) {
    sync.update = { id, got: 0, total: 0, step: 'error', msg: (e as Error).message };
  }
}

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
