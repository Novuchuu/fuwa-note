/*
 * The notes, and everything that changes them. Saved as one file in the app's data folder (fuwa-core state), or in
 * the browser's storage when running as a plain web page (`npm run dev`). The file is fuwa-core's state store.
 *
 * Saving waits a moment (SAVE_WAIT) so a burst of typing is written once, and anything waiting is written at
 * once when the app is hidden or closed. Saved data and data from another device are untrusted: everything
 * goes through sanitize() first.
 */
import type { AppState, Line, Look, Media } from './types';
import { isDay } from './days';
import { inApp, loadStateFile, saveStateFile } from './native';

export const defaults = (): AppState => ({ v: 1, lines: [], look: 'auto', news: '', updLater: '', oldOk: '' });

export const S: AppState = $state(defaults());

/* ---------- reading untrusted data ---------- */

const ID = /^[A-Za-z0-9_-]{4,40}$/;
const KEY = /^nte:[A-Za-z0-9_-]{4,60}$/;
const KIND = /^(image|video)\/[a-z0-9.+-]{1,40}$/;
const MAX_TEXT = 20_000;
const MAX_MEDIA = 12;
const num = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

function cleanMedia(v: unknown): Media | null {
  if (!v || typeof v !== 'object') return null;
  const m = v as Record<string, unknown>;
  if (typeof m.key !== 'string' || !KEY.test(m.key) || typeof m.kind !== 'string' || !KIND.test(m.kind)) return null;
  return {
    key: m.key,
    kind: m.kind,
    poster: typeof m.poster === 'string' && KEY.test(m.poster) ? m.poster : '',
    w: Math.round(num(m.w, 0, 100_000)),
    h: Math.round(num(m.h, 0, 100_000)),
    dur: num(m.dur, 0, 86_400),
    big: m.big === true
  };
}

export function cleanLine(v: unknown): Line | null {
  if (!v || typeof v !== 'object') return null;
  const l = v as Record<string, unknown>;
  if (typeof l.id !== 'string' || !ID.test(l.id) || !isDay(l.day)) return null;
  const ed = num(l.ed, 0, 8.64e15);
  if (!ed) return null;
  const line: Line = {
    id: l.id,
    day: l.day,
    o: num(l.o, -1e12, 1e12),
    x: typeof l.x === 'string' ? l.x.replace(/[\r\n]+/g, ' ').slice(0, MAX_TEXT) : '',
    m: [],
    ed
  };
  if (l.gone === true) {
    line.gone = true;
    return line;
  }
  if (l.pin === true) line.pin = true;
  if (Array.isArray(l.m)) {
    const seen = new Set<string>();
    for (const raw of l.m.slice(0, MAX_MEDIA)) {
      const m = cleanMedia(raw);
      if (m && !seen.has(m.key)) {
        seen.add(m.key);
        line.m.push(m);
      }
    }
  }
  return line;
}

/** Lines from anywhere, cleaned; with the same id twice, the newer one is kept. */
export function cleanLines(v: unknown): Line[] {
  const byId = new Map<string, Line>();
  if (Array.isArray(v)) {
    for (const raw of v) {
      const l = cleanLine(raw);
      if (!l) continue;
      const had = byId.get(l.id);
      if (!had || l.ed > had.ed) byId.set(l.id, l);
    }
  }
  return [...byId.values()];
}

export function sanitize(raw: unknown): AppState {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const look: Look = r.look === 'light' || r.look === 'dark' ? r.look : 'auto';
  const news = typeof r.news === 'string' && /^[0-9.]{1,16}$/.test(r.news) ? r.news : '';
  const updLater = typeof r.updLater === 'string' && /^[0-9A-Za-z.-]{1,24}$/.test(r.updLater) ? r.updLater : '';
  const oldOk = typeof r.oldOk === 'string' ? r.oldOk.slice(0, 80) : '';
  return { v: 1, lines: cleanLines(r.lines), look, news, updLater, oldOk };
}

/* ---------- loading and saving ---------- */

const WEB_KEY = 'fuwa-note';
export const SAVE_WAIT = 300;

export const storage = $state({ ready: false, failed: false });

let timer: ReturnType<typeof setTimeout> | null = null;
let queue: Promise<boolean> = Promise.resolve(true);
const hooks = new Set<() => void>();

/** Be told after each change (sync uses it). Returns a function that stops. */
export function onChange(f: () => void): () => void {
  hooks.add(f);
  return () => hooks.delete(f);
}

async function write(): Promise<boolean> {
  const text = JSON.stringify(S);
  let ok: boolean;
  if (inApp()) ok = (await saveStateFile(text)).ok;
  else {
    try {
      localStorage.setItem(WEB_KEY, text);
      ok = true;
    } catch {
      ok = false;
    }
  }
  storage.failed = !ok;
  return ok;
}

/** Note a change: saved shortly, together with any others that follow. */
export function save(): void {
  if (!storage.ready) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    queue = queue.then(write);
  }, SAVE_WAIT);
  for (const f of hooks) f();
}

/** Write anything waiting now. Resolves true once it's on disk. */
export function saveNow(): Promise<boolean> {
  if (timer) clearTimeout(timer);
  timer = null;
  queue = queue.then(write);
  return queue;
}

/** Read the saved notes. Call once, before showing anything. */
export async function openStorage(): Promise<void> {
  let text: string | null = null;
  try {
    text = inApp() ? await loadStateFile() : localStorage.getItem(WEB_KEY);
  } catch {
    text = null;
  }
  if (text) {
    try {
      Object.assign(S, sanitize(JSON.parse(text)));
    } catch {
      /* unreadable: start empty rather than not at all (the file store keeps the previous copy) */
    }
  }
  storage.ready = true;
  if (typeof window !== 'undefined') {
    const flush = () => {
      if (timer) saveNow();
    };
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
  }
}

/* ---------- reading the notes ---------- */

export const newId = (): string => {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
};

const byOrder = (a: Line, b: Line) => a.o - b.o || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A day's page: its lines in order. */
export function linesOn(day: string, lines: Line[] = S.lines): Line[] {
  return lines.filter((l) => !l.gone && l.day === day).sort(byOrder);
}

export const hasContent = (l: Line): boolean => !l.gone && (l.x.trim() !== '' || l.m.length > 0);

/** Every day with something written or added on it, newest first. */
export function noteDays(lines: Line[] = S.lines): string[] {
  const days = new Set<string>();
  for (const l of lines) if (hasContent(l)) days.add(l.day);
  return [...days].sort().reverse();
}

/** Every media key in use (photos, videos and their still pictures). Files not listed here can go. */
export function wanted(lines: Line[] = S.lines): Set<string> {
  const keys = new Set<string>();
  for (const l of lines) {
    if (l.gone) continue;
    for (const m of l.m) {
      keys.add(m.key);
      if (m.poster) keys.add(m.poster);
    }
  }
  return keys;
}

const find = (id: string) => S.lines.find((l) => l.id === id && !l.gone);

/* ---------- changing the notes ---------- */

/** Spread a day's lines out again when two have become too close to put one between. */
function respace(day: string): void {
  const now = Date.now();
  linesOn(day).forEach((l, i) => {
    l.o = i + 1;
    l.ed = now;
  });
}

/** An order number just after `after` (or at the top of the page when null). */
function slot(day: string, after: string | null): number {
  for (let tries = 0; tries < 2; tries++) {
    const page = linesOn(day);
    if (!page.length) return 1;
    if (after === null) return page[0].o - 1;
    const i = page.findIndex((l) => l.id === after);
    if (i < 0 || i === page.length - 1) return page[page.length - 1].o + 1;
    const a = page[i].o;
    const b = page[i + 1].o;
    if (b - a > 1e-6) return (a + b) / 2;
    respace(day);
  }
  return linesOn(day).length + 1;
}

/**
 * Add a line to a day's page, after the line `after` (at the end when undefined, at the top when null).
 * `id` lets the page keep an empty line on screen before it exists, so typing into it never loses focus.
 */
export function addLine(day: string, opts: { after?: string | null; text?: string; id?: string; media?: Media[] } = {}): string {
  const id = opts.id && ID.test(opts.id) && !S.lines.some((l) => l.id === opts.id) ? opts.id : newId();
  const after = opts.after === undefined ? (linesOn(day).at(-1)?.id ?? null) : opts.after;
  S.lines.push({ id, day, o: slot(day, after), x: (opts.text ?? '').replace(/[\r\n]+/g, ' ').slice(0, MAX_TEXT), m: opts.media ?? [], ed: Date.now() });
  save();
  return id;
}

export function setText(id: string, x: string): void {
  const l = find(id);
  if (!l) return;
  const clean = x.replace(/[\r\n]+/g, ' ').slice(0, MAX_TEXT);
  if (clean === l.x) return;
  l.x = clean;
  l.ed = Date.now();
  save();
}

/** Delete a line. It stays as a marker so the deletion syncs. */
export function removeLine(id: string): void {
  const l = find(id);
  if (!l) return;
  l.gone = true;
  l.x = '';
  l.m = [];
  delete l.pin;
  l.ed = Date.now();
  save();
}

/**
 * Enter pressed (or text with line breaks typed or pasted): the line keeps `keep`, and each of `rest` becomes a
 * new line after it, in order. Returns the id of the last new line.
 */
export function splitLine(id: string, keep: string, rest: string[]): string {
  const l = find(id);
  if (!l) return id;
  setText(id, keep);
  let after = id;
  for (const part of rest) after = addLine(l.day, { after, text: part });
  return after;
}

/**
 * Backspace at the very start of a line: it joins the line above (words and pictures). Returns that line's id and
 * where the caret goes, or null when it's the first line on the page.
 */
export function joinUp(id: string): { into: string; caret: number } | null {
  const l = find(id);
  if (!l) return null;
  const page = linesOn(l.day);
  const i = page.findIndex((x) => x.id === id);
  if (i <= 0) return null;
  const prev = page[i - 1];
  const caret = prev.x.length;
  prev.x = (prev.x + l.x).slice(0, MAX_TEXT);
  const keys = new Set(prev.m.map((m) => m.key));
  prev.m = [...prev.m, ...l.m.filter((m) => !keys.has(m.key))].slice(0, MAX_MEDIA);
  if (l.pin) prev.pin = true;
  prev.ed = Date.now();
  removeLine(id);
  return { into: prev.id, caret };
}

/** Pin or unpin a line (an empty line can't be pinned). */
export function setPin(id: string, on: boolean): void {
  const l = find(id);
  if (!l || !!l.pin === on || (on && !hasContent(l))) return;
  if (on) l.pin = true;
  else delete l.pin;
  l.ed = Date.now();
  save();
}

/** Every pinned line, newest day first, in page order within a day. */
export function pinnedLines(lines: Line[] = S.lines): Line[] {
  return lines.filter((l) => l.pin && hasContent(l)).sort((a, b) => (a.day !== b.day ? (a.day < b.day ? 1 : -1) : byOrder(a, b)));
}

export function addMedia(id: string, m: Media): boolean {
  const l = find(id);
  if (!l || l.m.length >= MAX_MEDIA || l.m.some((x) => x.key === m.key)) return false;
  l.m.push(m);
  l.ed = Date.now();
  save();
  return true;
}

export function removeMedia(id: string, key: string): void {
  const l = find(id);
  if (!l) return;
  l.m = l.m.filter((m) => m.key !== key);
  l.ed = Date.now();
  save();
}

export function setLook(look: Look): void {
  S.look = look;
  save();
}
