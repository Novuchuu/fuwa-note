/*
 * Photos and videos on lines. The files are kept by mine.rs (the app's own data folder); this side adds them,
 * shows them (as blob: addresses, loaded when first needed) and clears files no line uses any more.
 *
 * Adding:
 * - from the row of recent pictures (phone): RecentMedia.kt copies it into the cache, mine_adopt moves it in;
 * - from "All photos" or the camera (a file the page gets): photos are re-saved as WebP no bigger than 2560 px,
 *   videos are kept as they are.
 * A video also gets a still picture (its first frame), shown until it plays.
 */
import type { Media } from './types';
import { newId, wanted } from './store.svelte';
import {
  adoptPicked,
  copyRecent,
  inApp,
  listStoredFiles,
  readStoredFile,
  removeStoredFile,
  writeStoredFile,
  type Recent
} from './native';

const LONG_SIDE = 2560;
/** Videos bigger than this are refused: a note isn't the place for a film, and it would be slow to sync. */
export const VIDEO_MAX = 400 * 1024 * 1024;
const VIDEO_KINDS = ['video/mp4', 'video/webm', 'video/quicktime'];

/** Loaded files: media key → blob: address ("" while loading or when missing). */
export const urls: Record<string, string> = $state({});
const loading = new Set<string>();
const missing = new Map<string, number>();
/* In a plain browser there is no file store: added files live here for this session. */
const memory = new Map<string, Blob>();

/** The address to show a stored file at. Starts loading it the first time; '' until it's there. */
export function urlOf(key: string, kind: string): string {
  if (!key) return '';
  const u = urls[key];
  if (u) return u;
  const failed = missing.get(key);
  if (!loading.has(key) && (!failed || Date.now() - failed > 30_000)) load(key, kind);
  return '';
}

async function load(key: string, kind: string): Promise<void> {
  loading.add(key);
  try {
    const blob = memory.get(key) ?? (inApp() ? await readStoredFile(key, kind) : null);
    if (!blob) throw new Error('missing');
    urls[key] = URL.createObjectURL(blob);
    missing.delete(key);
  } catch {
    missing.set(key, Date.now());
  } finally {
    loading.delete(key);
  }
}

/** After a sync brought files in: try again the ones that weren't there. */
export function retryMissing(): void {
  missing.clear();
}

async function store(key: string, blob: Blob): Promise<void> {
  if (inApp()) await writeStoredFile(key, blob);
  else memory.set(key, blob);
  urls[key] = URL.createObjectURL(blob);
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), type, q));

/** A photo as WebP, at most LONG_SIDE on its long side. Throws a message fit to show. */
async function shrink(file: Blob): Promise<{ blob: Blob; w: number; h: number }> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("That photo's type can't be shown here.");
  }
  const r = Math.min(1, LONG_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * r));
  const h = Math.max(1, Math.round(bmp.height * r));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return { blob: await toBlob(c, 'image/webp', 0.9), w, h };
}

/** A video's first frame (as WebP), size and length. Never throws: a video without one still works. */
async function still(blob: Blob): Promise<{ poster: Blob | null; w: number; h: number; dur: number }> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  try {
    await new Promise<void>((ok, no) => {
      v.onloadeddata = () => ok();
      v.onerror = () => no(new Error('video'));
      setTimeout(() => no(new Error('slow')), 8000);
    });
    const dur = Number.isFinite(v.duration) ? v.duration : 0;
    if (dur > 0.2) {
      v.currentTime = 0.1;
      await new Promise<void>((ok) => {
        v.onseeked = () => ok();
        setTimeout(ok, 2000);
      });
    }
    const r = Math.min(1, 1280 / Math.max(v.videoWidth || 1, v.videoHeight || 1));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round((v.videoWidth || 1) * r));
    c.height = Math.max(1, Math.round((v.videoHeight || 1) * r));
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    return { poster: await toBlob(c, 'image/webp', 0.85), w: v.videoWidth, h: v.videoHeight, dur };
  } catch {
    return { poster: null, w: 0, h: 0, dur: 0 };
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}

async function videoMedia(key: string, kind: string, blob: Blob, big: boolean): Promise<Media> {
  const s = await still(blob);
  let poster = '';
  if (s.poster) {
    poster = key + '-p';
    await store(poster, s.poster).catch(() => (poster = ''));
  }
  return { key, kind, poster, w: s.w, h: s.h, dur: Math.round(s.dur * 10) / 10, big };
}

/** A photo or video the page was handed (All photos, the camera, or a file on the PC). Throws a message fit to show. */
export async function fromFile(file: File, big: boolean): Promise<Media> {
  const key = 'nte:' + newId();
  if (file.type.startsWith('image/')) {
    const s = await shrink(file);
    await store(key, s.blob);
    return { key, kind: 'image/webp', poster: '', w: s.w, h: s.h, dur: 0, big };
  }
  if (file.type.startsWith('video/')) {
    if (!VIDEO_KINDS.includes(file.type)) throw new Error("That video's type can't be played here.");
    if (file.size > VIDEO_MAX) throw new Error('That video is too long for a note.');
    await store(key, file);
    return videoMedia(key, file.type, file, big);
  }
  throw new Error('Only photos and videos can go in a note.');
}

/** One from the phone's row of recent pictures. Throws a message fit to show. */
export async function fromRecent(r: Recent, big: boolean): Promise<Media> {
  const key = 'nte:' + newId();
  const c = await copyRecent(r.id);
  await adoptPicked(key, c.kind, c.name);
  if (!r.video) return { key, kind: c.kind, poster: '', w: c.w || r.w, h: c.h || r.h, dur: 0, big };
  const blob = await readStoredFile(key, c.kind);
  urls[key] = URL.createObjectURL(blob);
  const m = await videoMedia(key, c.kind, blob, big);
  if (!m.dur && r.dur) m.dur = Math.round(r.dur / 100) / 10;
  if (!m.w) Object.assign(m, { w: r.w, h: r.h });
  return m;
}

/** Remove stored files no line uses (a deleted line's photos). Run when the app opens. */
export async function clearUnused(): Promise<void> {
  if (!inApp()) return;
  const keep = wanted();
  for (const f of await listStoredFiles().catch(() => [])) {
    if (f.key.startsWith('nte:') && !keep.has(f.key)) await removeStoredFile(f.key).catch(() => {});
  }
}

/** "0:42" */
export function clipLength(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
