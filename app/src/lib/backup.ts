/*
 * Backups and exports (Settings → Backup, Export as text).
 *
 * - A backup is one .json file: every line, plus the photos and videos as data: addresses, so it can go anywhere
 *   (Drive, mail, a USB stick) and come back on any device. Restoring only ever ADDS: a line that isn't here comes
 *   back (even one deleted here since), and a line that is here keeps whichever version is newer. Nothing on this
 *   device is lost by restoring, the same leaning as sync.
 * - An export is the words only, as Markdown or plain text, one day after another, for reading in other apps.
 *
 * A backup file is untrusted like anything from outside: its lines go through cleanLines(), and each picture
 * is only kept if it's a real data: address of an image or video that one of its lines uses.
 */
import type { Line } from './types';
import { S, cleanLines, hasContent, linesOn, noteDays, save } from './store.svelte';
import { toDate } from './days';
import { fileOf, putFile, retryMissing } from './media.svelte';

/** The biggest backup file: the same as the file bridge and files.rs take. */
export const BACKUP_MAX = 160_000_000;
const KEY = /^nte:[A-Za-z0-9_-]{4,60}$/;
const DATA_URL = /^data:((?:image|video)\/[a-z0-9.+-]{1,40});base64,([A-Za-z0-9+/]*={0,2})$/;

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/** "Friday, 27 November 2026". */
function fullDay(day: string): string {
  const d = toDate(day);
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^(\w+) /, '$1, ');
}

/** The lines worth keeping: not deleted, and with words or pictures. */
const live = (lines: Line[]) => lines.filter(hasContent);

/** Every media key the lines use (photos, videos and their still pictures), with its type. */
function mediaOf(lines: Line[]): Map<string, { kind: string; video: boolean }> {
  const out = new Map<string, { kind: string; video: boolean }>();
  for (const l of lines)
    for (const m of l.m) {
      const video = m.kind.startsWith('video/');
      out.set(m.key, { kind: m.kind, video });
      if (m.poster) out.set(m.poster, { kind: 'image/webp', video: false });
    }
  return out;
}

function toDataUrl(b: Blob): Promise<string> {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(b);
  });
}

function fromDataUrl(v: unknown): Blob | null {
  if (typeof v !== 'string' || v.length > BACKUP_MAX) return null;
  const m = DATA_URL.exec(v);
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  } catch {
    return null;
  }
}

/** What a backup would hold right now. */
export function backupCounts(): { days: number; lines: number; pics: number } {
  const lines = live(S.lines);
  return { days: noteDays(lines).length, lines: lines.length, pics: [...mediaOf(lines).values()].filter((x) => !x.video).length };
}

/**
 * Make the backup file. Photos always go in; videos too when everything fits in one file (`videosLeft` says how
 * many had to stay out).
 */
export async function packBackup(): Promise<{ file: string; text: string; videosLeft: number }> {
  const lines = live(S.lines).map((l) => plain(l));
  const media: Record<string, string> = {};
  let size = JSON.stringify(lines).length;
  const all = [...mediaOf(lines)];
  const videos = all.filter(([, x]) => x.video);
  let videosLeft = 0;
  for (const [key, x] of [...all.filter(([, x]) => !x.video), ...videos]) {
    const b = await fileOf(key, x.kind);
    if (!b) continue;
    const url = await toDataUrl(b);
    if (size + url.length > BACKUP_MAX - 10_000) {
      if (x.video) videosLeft++;
      continue;
    }
    media[key] = url;
    size += url.length + key.length + 6;
  }
  const text = JSON.stringify({ app: 'fuwa-note', v: 1, made: Date.now(), lines, media });
  return { file: `Fuwa Note backup ${stamp()}.json`, text, videosLeft };
}

/** A copy of a line as a plain object (not the page's live, reactive one). */
function plain(l: Line): Line {
  return JSON.parse(JSON.stringify(l));
}

export interface Found {
  lines: Line[];
  media: Map<string, Blob>;
  /** Days and lines in it, for "Add them?". */
  days: number;
  count: number;
}

/** Read a backup file. Null when it isn't a Fuwa Note backup. */
export function readBackup(text: string): Found | null {
  if (text.length > BACKUP_MAX * 1.05) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.app !== 'fuwa-note' || !Array.isArray(r.lines)) return null;
  const lines = live(cleanLines(r.lines));
  const used = mediaOf(lines);
  const media = new Map<string, Blob>();
  const given = r.media && typeof r.media === 'object' && !Array.isArray(r.media) ? (r.media as Record<string, unknown>) : {};
  for (const [key, v] of Object.entries(given)) {
    if (!KEY.test(key) || !used.has(key)) continue;
    const b = fromDataUrl(v);
    if (b) media.set(key, b);
  }
  return { lines, media, days: noteDays(lines).length, count: lines.length };
}

/**
 * Add a backup's lines to the notes here. A line that's missing here (or was deleted here) comes back; a line
 * that's here keeps the newer version. Returns how many lines came back or changed.
 */
export async function restoreBackup(found: Found): Promise<number> {
  const now = Date.now();
  const byId = new Map(S.lines.map((l, i) => [l.id, i]));
  let n = 0;
  for (const l of found.lines) {
    const i = byId.get(l.id);
    if (i === undefined) {
      S.lines.push(l);
      n++;
    } else if (S.lines[i].gone) {
      /* Deleted here: brought back as a fresh change, so the other devices get it back too. */
      S.lines[i] = { ...l, ed: now };
      n++;
    } else if (l.ed > S.lines[i].ed) {
      S.lines[i] = l;
      n++;
    }
  }
  if (n) save();
  for (const [key, blob] of found.media) {
    if (await fileOf(key, blob.type)) continue;
    await putFile(key, blob).catch(() => {});
  }
  retryMissing();
  return n;
}

/* ---------- export as text ---------- */

/** A line that would mean something else in Markdown (a heading, a list, a quote) gets a backslash first. */
const mdLine = (x: string) => (/^\s*([#>*+-]|\d+[.)]|```)/.test(x) ? x.replace(/^(\s*)/, '$1\\') : x);

/** Every day's words, newest day first. Photos and videos show as "[photo]" / "[video]". */
export function exportText(kind: 'md' | 'txt'): { file: string; text: string } | null {
  const days = noteDays(S.lines);
  if (!days.length) return null;
  const parts: string[] = [];
  if (kind === 'md') parts.push('# Fuwa Note', '');
  for (const day of days) {
    parts.push(kind === 'md' ? '## ' + fullDay(day) : fullDay(day), '');
    for (const l of linesOn(day).filter(hasContent)) {
      const pics = l.m.map((m) => (m.kind.startsWith('video/') ? '[video]' : '[photo]')).join(' ');
      const words = kind === 'md' ? mdLine(l.x.trim()) : l.x.trim();
      parts.push([words, pics].filter(Boolean).join(' '));
      /* Markdown joins lines that aren't apart; plain text keeps one line each. */
      if (kind === 'md') parts.push('');
    }
    if (kind === 'txt') parts.push('');
  }
  return { file: `fuwa-note-${stamp()}.${kind}`, text: parts.join('\n').replace(/\n+$/, '\n') };
}
