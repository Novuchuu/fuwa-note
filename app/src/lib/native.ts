/*
 * Everything that needs the native app shell: the notes file, photos and videos, and sync. In a plain browser (`npm run dev`) these quietly do nothing, or fall back to the browser.
 * Mostly taken from Fuwa Focus's native.ts.
 */
import { invoke } from '@tauri-apps/api/core';

export const inApp = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const onPhone = (): boolean => typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent);
export const onDesktopApp = (): boolean => inApp() && !onPhone();

/* ---------- the saved notes, as a file (fuwa-core state) ---------- */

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

/* ---------- photos and videos (fuwa-core mine) ---------- */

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

export async function removeStoredFile(key: string): Promise<void> {
  if (inApp()) await invoke('mine_del', { key });
}

/* ---------- sync (fuwa-core p2p, and sync.rs) ---------- */

export interface SyncPeer {
  id: string;
  name: string;
  last: number;
  version: string;
  format: number;
  /** Fuwa app slug last reported by this device (`fuwa-note`, …). */
  app_id?: string;
  apk: boolean;
  skew?: number;
  best_v?: string;
  best_by?: string;
  kind?: string;
  setup?: boolean;
  via?: string;
}
export interface PairOffer {
  svg: string;
  code: string;
  seconds: number;
}

export const canSync = (): boolean => inApp();
const msg = (e: unknown, fallback: string) => new Error(typeof e === 'string' ? e : fallback);

const okVersion = (v: unknown) => (/^[0-9A-Za-z.-]{1,24}$/.test(String(v ?? '')) ? String(v) : '');
const okSlug = (v: unknown) => (/^[0-9A-Za-z-]{1,40}$/.test(String(v ?? '')) ? String(v) : '');

export async function syncPeers(): Promise<SyncPeer[]> {
  if (!canSync()) return [];
  try {
    const list = await invoke<SyncPeer[]>('sync_peers');
    return list.map((p) => ({
      id: String(p.id),
      name: String(p.name).slice(0, 40),
      last: Number(p.last) || 0,
      version: okVersion(p.version),
      format: Number(p.format) || 0,
      app_id: okSlug(p.app_id) || undefined,
      apk: p.apk === true,
      skew: Number.isFinite(Number(p.skew)) ? Math.trunc(Number(p.skew)) : 0,
      best_v: okVersion(p.best_v),
      best_by: String(p.best_by ?? '').slice(0, 40),
      kind: p.kind === 'phone' || p.kind === 'pc' ? p.kind : '',
      via: String(p.via ?? '').slice(0, 40),
      setup: p.setup === true
    }));
  } catch {
    return [];
  }
}

export async function syncMe(): Promise<{ version: string; format: number; app_id?: string } | null> {
  if (!canSync()) return null;
  try {
    const m = await invoke<{ version: string; format: number; app_id?: string }>('sync_me');
    const app_id = okSlug(m.app_id);
    return { version: String(m.version), format: Number(m.format) || 1, ...(app_id ? { app_id } : {}) };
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

/* ---------- updating the PC copy from the project folder (src-tauri/src/update.rs, from Fuwa Focus) ---------- */

export interface UpdateInfo {
  available: boolean;
  newer: boolean;
  /** Seconds since 1970. */
  built: number;
  changed: number;
}
/** Only on the PC that has the project folder; null everywhere else. */
export async function updateInfo(): Promise<UpdateInfo | null> {
  if (!onDesktopApp()) return null;
  try {
    const u = await invoke<UpdateInfo>('update_info');
    return u && u.available ? { available: true, newer: !!u.newer, built: Number(u.built) || 0, changed: Number(u.changed) || 0 } : null;
  } catch {
    return null;
  }
}
/** Opens the updater window; the app closes itself so it can be replaced. Resolves false if it could not start. */
export async function updateStart(): Promise<boolean> {
  if (!onDesktopApp()) return false;
  try {
    return !!(await invoke<boolean>('update_start'));
  } catch {
    return false;
  }
}

/** Phone: "Update" from a paired PC. Copies the phone app over Wi-Fi, telling `progress` how far along it is, and
 *  returns where it was saved (then installUpdate). The same as Fuwa Focus. */
export async function syncGetUpdate(id: string, progress: (got: number, total: number) => void): Promise<string> {
  const { listen } = await import('@tauri-apps/api/event');
  const stop = await listen<{ got: number; total: number }>('fuwanote-sync-update', (e) => progress(Number(e.payload.got) || 0, Number(e.payload.total) || 0));
  try {
    return await invoke<string>('sync_get_update', { id });
  } catch (e) {
    throw msg(e, "Couldn't get the update.");
  } finally {
    stop();
  }
}

/**
 * Android: hand the copied update to Android's installer (UpdateInstaller.kt). 'ok': Android is asking. 'allow':
 * Android first needs "Install unknown apps" allowed for Fuwa Note (its settings page was opened).
 */
export function installUpdate(path: string): 'ok' | 'allow' | 'failed' {
  const b = (globalThis as unknown as { FuwaUpdate?: { install(p: string): string } }).FuwaUpdate;
  if (!b || typeof b.install !== 'function') return 'failed';
  try {
    const r = b.install(path);
    return r === 'ok' || r === 'allow' ? r : 'failed';
  } catch {
    return 'failed';
  }
}

/** Phone: tell the native side what this phone is called, for the devices it pairs and syncs with. */
export function syncSetName(name: string): void {
  if (canSync()) invoke('sync_set_name', { name }).catch(() => {});
}

/** Answer the app's sync questions ("pair", "begin", "merged"). */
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

/** Phone: "Scan a code" opens the phone's camera app (PairLinks.kt). Pointed at another device's pairing code,
 *  it opens the link, which brings the app back with "Pair with …?". False when there's no camera app to open. */
export function openCamera(): boolean {
  const b = (globalThis as unknown as { FuwaPair?: { openCamera?(): boolean } }).FuwaPair;
  if (!b || typeof b.openCamera !== 'function') return false;
  try {
    return b.openCamera() === true;
  } catch {
    return false;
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

/* ---------- handing a file to the person: backups and exports (from Fuwa Focus) ---------- */

/** The Android file bridge (gen/android/.../FileBridge.kt), when the app runs on a phone. */
type Bridge = { send(name: string, text: string): boolean; save(name: string, text: string): boolean; canSave(): boolean };
const bridge = (): Bridge | null => {
  const b = (globalThis as unknown as { FuwaFiles?: Bridge }).FuwaFiles;
  return b && typeof b.send === 'function' ? b : null;
};

/**
 * What this device can do with a finished file:
 * send   open the phone's share menu (Android app)
 * save   put it in Downloads (Android 10+, the desktop app) or download it (a browser)
 */
export function fileWays(): { send: boolean; save: boolean } {
  const b = bridge();
  if (b) {
    let save = false;
    try {
      save = b.canSave();
    } catch {
      /* older bridge */
    }
    return { send: true, save };
  }
  return { send: false, save: true };
}

/** Phone: open the share menu with the file. */
export function sendFile(name: string, text: string): boolean {
  try {
    return bridge()?.send(name, text) ?? false;
  } catch {
    return false;
  }
}

/** Save the file where this device keeps downloads. Resolves to where it went, or null if it couldn't. */
export async function saveFile(name: string, text: string): Promise<string | null> {
  const b = bridge();
  try {
    if (b) return b.save(name, text) ? 'Downloads/Fuwa Note' : null;
    if (onDesktopApp()) return await invoke<string>('save_file', { name, data: text });
  } catch {
    return null;
  }
  /* A plain browser: an ordinary download. */
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return 'your downloads';
  } catch {
    return null;
  }
}

/** Desktop app: show the file just saved, selected in File Explorer. */
export async function showSaved(): Promise<void> {
  if (!onDesktopApp()) return;
  try {
    await invoke('show_saved');
  } catch {
    /* nothing to show */
  }
}

/* ---------- home-screen widgets (Android: NoteWidgets.kt) ---------- */

type WidgetBridge = { take(): string; photo(): string; keyboard(): void; refresh(): void };
const widgetBridge = (): WidgetBridge | null => (globalThis as unknown as { FuwaWidget?: WidgetBridge }).FuwaWidget ?? null;

/** Hand the widgets a fresh summary (src/lib/widgets.ts), then have them redrawn. Phones only. */
export function pushWidget(data: unknown): void {
  if (!inApp() || !onPhone()) return;
  try {
    invoke('save_widget', { data: JSON.stringify(data) })
      .then(() => widgetBridge()?.refresh())
      .catch(() => {});
  } catch {
    /* no widgets in this shell */
  }
}

/**
 * What a tapped widget asked for (WidgetLinks.kt), picked up once: open 'today' or the 'pins' page, 'write' on a
 * new line, or 'photo': the widget's camera button took a photo, waiting in widgetPhoto().
 */
export type WidgetAsk = 'today' | 'pins' | 'write' | 'photo';
export function takeWidgetAsk(): WidgetAsk | null {
  try {
    const a = widgetBridge()?.take();
    return a === 'today' || a === 'pins' || a === 'write' || a === 'photo' ? a : null;
  } catch {
    return null;
  }
}

/** The photo the widget's camera button took (a JPEG, already turned upright and shrunk), once. */
export function widgetPhoto(): File | null {
  try {
    const b64 = widgetBridge()?.photo() ?? '';
    if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return null;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], 'photo.jpg', { type: 'image/jpeg' });
  } catch {
    return null;
  }
}

/** Android won't raise the keyboard for a line focused without a tap (after "Write" on a widget): ask it to. */
export function showKeyboard(): void {
  try {
    widgetBridge()?.keyboard();
  } catch {
    /* the line is focused anyway; a tap brings the keyboard */
  }
}
