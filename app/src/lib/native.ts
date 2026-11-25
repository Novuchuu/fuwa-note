/*
 * Everything that needs the native app shell: the notes file, photos and videos, the phone's recent pictures,
 * and sync. In a plain browser (`npm run dev`) these quietly do nothing, or fall back to the browser.
 * Mostly taken from Fuwa Focus's native.ts.
 */
import { invoke } from '@tauri-apps/api/core';

export const inApp = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const onPhone = (): boolean => typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent);
export const onDesktopApp = (): boolean => inApp() && !onPhone();

/* ---------- the saved notes, as a file (src-tauri/src/state.rs) ---------- */

/** The saved notes from the app's own data folder; null on a first start. Throws if the file can't be read. */
export async function loadStateFile(): Promise<string | null> {
  const text = await invoke<string | null>('load_state');
  return typeof text === 'string' ? text : null;
}

/** Write the notes. `ok` is false if they couldn't be written (no space, say). */
export async function saveStateFile(data: string): Promise<{ ok: boolean; room: number | null }> {
  try {
    const room = await invoke<number | null>('save_state', { data });
    return { ok: true, room: typeof room === 'number' && Number.isFinite(room) ? room : null };
  } catch {
    return { ok: false, room: null };
  }
}

/* ---------- photos and videos (src-tauri/src/mine.rs) ---------- */

export interface StoredFile {
  key: string;
  kind: string;
  size: number;
}

export async function listStoredFiles(): Promise<StoredFile[]> {
  if (!inApp()) return [];
  const all = await invoke<unknown>('mine_list');
  if (!Array.isArray(all)) return [];
  return all.filter((f): f is StoredFile => !!f && typeof f.key === 'string' && typeof f.kind === 'string' && typeof f.size === 'number');
}

/** One stored file, as a Blob of the given type. Throws if it isn't there. */
export async function readStoredFile(key: string, kind: string): Promise<Blob> {
  const bytes = await invoke<ArrayBuffer>('mine_get', { key });
  return new Blob([bytes], { type: kind });
}

/** Store a file. The bytes go across as they are, not as JSON. Throws a message fit to show. */
export async function writeStoredFile(key: string, blob: Blob): Promise<void> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  try {
    await invoke('mine_put', bytes, { headers: { 'x-key': key, 'x-kind': blob.type } });
  } catch (e) {
    throw new Error(typeof e === 'string' && e.includes('space') ? e : "That file couldn't be saved.");
  }
}

/** Phone: move a file RecentMedia.kt copied into the app's cache into the store under `key`. */
export async function adoptPicked(key: string, kind: string, name: string): Promise<void> {
  try {
    await invoke('mine_adopt', { key, kind, name });
  } catch (e) {
    throw new Error(typeof e === 'string' && e.includes('space') ? e : "That file couldn't be saved.");
  }
}

export async function removeStoredFile(key: string): Promise<void> {
  if (inApp()) await invoke('mine_del', { key });
}

/* ---------- the phone's recent photos and videos (RecentMedia.kt) ---------- */

export interface Recent {
  /** "image:123" or "video:456" */
  id: string;
  video: boolean;
  /** Video length in ms. */
  dur: number;
  w: number;
  h: number;
  /** A small JPEG as a data: address, or "" when the phone gave none. */
  thumb: string;
}

interface RecentBridge {
  state(): string;
  answered(): number;
  ask(): void;
  settings(): void;
  load(n: number): string;
  copy(id: string): string;
  take(ticket: string): string;
}

const recentBridge = (): RecentBridge | null => {
  const b = (globalThis as unknown as { FuwaRecent?: RecentBridge }).FuwaRecent;
  return b && typeof b.load === 'function' ? b : null;
};

/** Whether this device can show its recent photos in a row (the Android app). */
export const hasRecent = (): boolean => !!recentBridge();

/** 'all', 'some' (Android's "limited access"), or 'none'. */
export function recentAccess(): 'all' | 'some' | 'none' {
  const s = recentBridge()?.state();
  return s === 'all' || s === 'some' ? s : 'none';
}

/** Android's own question about photos. Resolves once it's answered (or after a minute). */
export async function askRecentAccess(): Promise<'all' | 'some' | 'none'> {
  const b = recentBridge();
  if (!b) return 'none';
  const before = b.answered();
  b.ask();
  const until = Date.now() + 60_000;
  while (Date.now() < until && b.answered() === before) await wait(250);
  return recentAccess();
}

/** The app's page in Android's settings, for when Android won't ask again. */
export function openAppSettings(): void {
  recentBridge()?.settings();
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Poll a ticket from the bridge until its result is there. */
async function ticket(b: RecentBridge, t: string, limit: number): Promise<string> {
  const until = Date.now() + limit;
  while (Date.now() < until) {
    const r = b.take(t);
    if (r) return r;
    await wait(60);
  }
  throw new Error('The phone took too long.');
}

/** The newest photos and videos, newest first. */
export async function recentMedia(n = 30): Promise<Recent[]> {
  const b = recentBridge();
  if (!b) return [];
  try {
    const raw = JSON.parse(await ticket(b, b.load(n), 20_000));
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x) => x && typeof x.id === 'string' && /^(image|video):\d+$/.test(x.id))
      .map((x) => ({
        id: x.id,
        video: x.video === true,
        dur: Number(x.dur) || 0,
        w: Number(x.w) || 0,
        h: Number(x.h) || 0,
        thumb: typeof x.thumb === 'string' && x.thumb.startsWith('data:image/jpeg;base64,') ? x.thumb : ''
      }));
  } catch {
    return [];
  }
}

/** Copy one recent photo or video into the app's cache. Returns its cache name, type and (photos) size. */
export async function copyRecent(id: string): Promise<{ name: string; kind: string; w: number; h: number }> {
  const b = recentBridge();
  if (!b) throw new Error('Not on this device.');
  const r = JSON.parse(await ticket(b, b.copy(id), 120_000));
  if (!r || typeof r.name !== 'string' || typeof r.kind !== 'string' || r.error) throw new Error("That one couldn't be added.");
  return { name: r.name, kind: r.kind, w: Number(r.w) || 0, h: Number(r.h) || 0 };
}

/* ---------- sync (src-tauri/src/p2p.rs and sync.rs, from Fuwa Focus) ---------- */

export interface SyncPeer {
  id: string;
  name: string;
  last: number;
  version: string;
  format: number;
}
export interface PairOffer {
  svg: string;
  code: string;
  seconds: number;
}

export const canSync = (): boolean => inApp();
const msg = (e: unknown, fallback: string) => new Error(typeof e === 'string' ? e : fallback);

export async function syncPeers(): Promise<SyncPeer[]> {
  if (!canSync()) return [];
  try {
    const list = await invoke<SyncPeer[]>('sync_peers');
    return list.map((p) => ({
      id: String(p.id),
      name: String(p.name).slice(0, 40),
      last: Number(p.last) || 0,
      version: /^[0-9A-Za-z.-]{1,24}$/.test(String(p.version ?? '')) ? String(p.version) : '',
      format: Number(p.format) || 0
    }));
  } catch {
    return [];
  }
}

export async function syncMe(): Promise<{ version: string; format: number } | null> {
  if (!canSync()) return null;
  try {
    const m = await invoke<{ version: string; format: number }>('sync_me');
    return { version: String(m.version), format: Number(m.format) || 1 };
  } catch {
    return null;
  }
}

export async function syncForget(id: string): Promise<void> {
  await invoke('sync_forget', { id });
}

/** PC: start pairing. Throws a message fit to show. */
export async function syncOffer(): Promise<PairOffer> {
  try {
    return await invoke<PairOffer>('sync_offer');
  } catch (e) {
    throw msg(e, "Couldn't start pairing.");
  }
}

export function syncOfferCancel(): void {
  if (canSync()) invoke('sync_offer_cancel').catch(() => {});
}

/** PC: answer the app's sync questions ("pair", "begin", "merged"). */
export function syncReply(kind: 'pair' | 'begin' | 'merged', value: string): void {
  invoke('sync_reply', { kind, value }).catch(() => {});
}

/** PC: be told when a phone wants something. Returns a function that stops listening. */
export async function onSyncEvent<T>(name: 'pair' | 'begin' | 'merged' | 'done', f: (p: T) => void): Promise<() => void> {
  const { listen } = await import('@tauri-apps/api/event');
  return listen<T>('fuwanote-sync-' + name, (e) => f(e.payload));
}

/** Phone: the PC's name from a scanned link, or null if it isn't a pairing link. */
export async function syncReadLink(link: string): Promise<{ name: string } | null> {
  try {
    return await invoke<{ name: string } | null>('sync_read_link', { link });
  } catch {
    return null;
  }
}

/** Phone: pair from a scanned link, or from the 6 digits. Waits for the PC to say yes. Throws a message fit to show. */
export async function syncPair(how: { link: string } | { code: string }): Promise<SyncPeer> {
  const name = deviceName();
  try {
    return 'link' in how ? await invoke<SyncPeer>('sync_pair_link', { link: how.link, name }) : await invoke<SyncPeer>('sync_pair_code', { code: how.code, name });
  } catch (e) {
    throw msg(e, "Couldn't pair.");
  }
}

/** Phone: start a sync. Returns the PC's data and, when both still have it, what they last agreed on. */
export async function syncOpen(id: string): Promise<{ data: string; base: string | null }> {
  try {
    return await invoke<{ data: string; base: string | null }>('sync_open', { id });
  } catch (e) {
    throw msg(e, "Couldn't sync.");
  }
}

export async function syncSend(merged: string): Promise<void> {
  try {
    await invoke('sync_send', { merged });
  } catch (e) {
    throw msg(e, "Couldn't sync.");
  }
}

/** Returns how many photos and videos moved. */
export async function syncFinish(merged: string, wanted: string[]): Promise<number> {
  try {
    return await invoke<number>('sync_finish', { merged, wanted });
  } catch (e) {
    throw msg(e, "Photos and videos didn't finish syncing.");
  }
}

export function syncCancel(): void {
  if (canSync()) invoke('sync_cancel').catch(() => {});
}

/** Android: a pairing link the camera opened the app with (PairLinks.kt); picked up once. */
export function takePairLink(): string | null {
  const b = (globalThis as unknown as { FuwaPair?: { take(): string } }).FuwaPair;
  if (!b || typeof b.take !== 'function') return null;
  try {
    const link = b.take();
    return /^fuwanote:\/\/pair\?[A-Za-z0-9=&%._~-]{1,400}$/.test(link) ? link : null;
  } catch {
    return null;
  }
}

/** A name for this phone, shown on the PC ("Pair with Pixel 8?"). */
export function deviceName(): string {
  const m = /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent);
  const model = m?.[1]?.replace(/ Build\/.*/, '').trim();
  if (model && model !== 'K') return model.slice(0, 40);
  return onPhone() ? 'Phone' : 'This device';
}

/** The page has drawn: Android's opening screen can go (Launch.kt). */
export function appDrawn(): void {
  const native = (globalThis as unknown as { FuwaLaunch?: { drawn(): void } }).FuwaLaunch;
  try {
    native?.drawn();
  } catch {
    /* an older shell: its opening screen goes by itself */
  }
}
