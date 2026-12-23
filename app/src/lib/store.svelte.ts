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
import { alive, bury, emptyClock, isGone, merge3, migrateMod, observe, touch, type Clock, type FuwaMeta, type Stamp } from '@fuwa/core/merge';
import { inferOnboarded, mayPersistState } from './onboarding';
import { NEWS_VERSION } from './whatsNew';

const SPEC = { lists: ['lines'] as const };

export const defaults = (): AppState => ({
  v: 1,
  onboarded: false,
  lines: [],
  look: 'auto',
  news: '',
  updLater: '',
  oldOk: '',
  clock: emptyClock(),
  device: ''
});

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

function stampOk(s: unknown): s is Stamp {
  if (!s || typeof s !== 'object') return false;
  const st = s as Stamp;
  if (!st.v || typeof st.v !== 'object' || Array.isArray(st.v)) return false;
  if (typeof st.by !== 'string' || st.by.length > 80) return false;
  if (typeof st.w !== 'number' || !Number.isFinite(st.w)) return false;
  return Object.values(st.v).every((n) => typeof n === 'number' && Number.isFinite(n));
}

/** Keep a line's version vector. A bad stamp is dropped; a later migrate can still order a new edit after `mod`. */
function cleanFuwa(v: unknown): FuwaMeta | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const f = v as FuwaMeta;
  const meta: FuwaMeta = {};
  if (stampOk(f.was)) meta.was = f.was;
  if (f.rev && typeof f.rev === 'object') {
    const rev: NonNullable<FuwaMeta['rev']> = {};
    for (const [k, s] of Object.entries(f.rev)) {
      if (stampOk(s) && k !== 'id' && k !== 'mod' && k !== '_fuwa' && k.length < 40) rev[k] = s;
    }
    if (Object.keys(rev).length) meta.rev = rev;
  }
  if (Array.isArray(f.del)) {
    const del = f.del.filter(stampOk);
    if (del.length) meta.del = del;
  }
  if (f.alt && typeof f.alt === 'object') {
    const alt: NonNullable<FuwaMeta['alt']> = {};
    for (const [k, group] of Object.entries(f.alt)) {
      if (!Array.isArray(group) || k.length > 40) continue;
      const kept = group.filter((a) => !!a && stampOk(a.s)).map((a) => ({ s: a.s, v: a.v }));
      if (kept.length) alt[k] = kept;
    }
    if (Object.keys(alt).length) meta.alt = alt;
  }
  return meta.was || meta.rev || meta.del || meta.alt ? meta : undefined;
}

function mediaOf(raw: unknown): Media[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Media[] = [];
  for (const item of raw.slice(0, MAX_MEDIA)) {
    const m = cleanMedia(item);
    if (m && !seen.has(m.key)) {
      seen.add(m.key);
      out.push(m);
    }
  }
  return out;
}

export function cleanLine(v: unknown): Line | null {
  if (!v || typeof v !== 'object') return null;
  const l = v as Record<string, unknown>;
  if (typeof l.id !== 'string' || !ID.test(l.id)) return null;
  const fuwa = cleanFuwa(l._fuwa);
  const mod = typeof l.mod === 'number' && Number.isFinite(l.mod) ? l.mod : 0;
  const ed = typeof l.ed === 'number' && Number.isFinite(l.ed) ? num(l.ed, 0, 8.64e15) : 0;
  const tomb = l.gone === true || !!fuwa?.del?.length;
  /* A tombstone may have no day and no words. It stays, so the deletion is not mistaken for a missing line. */
  if (tomb && (!isDay(l.day) || !ed)) {
    const when = ed || mod || fuwa?.was?.w || fuwa?.del?.[0]?.w || 1;
    return { id: l.id, day: isDay(l.day) ? l.day : '', o: num(l.o, -1e12, 1e12), x: '', m: [], ed: when, mod: mod || when, gone: true, ...(fuwa ? { _fuwa: fuwa } : {}) };
  }
  if (!isDay(l.day) || !ed) return null;
  const line: Line = {
    id: l.id,
    day: l.day,
    o: num(l.o, -1e12, 1e12),
    x: typeof l.x === 'string' ? l.x.replace(/[\r\n]+/g, ' ').slice(0, MAX_TEXT) : '',
    m: [],
    ed,
    mod: mod || ed,
    ...(fuwa ? { _fuwa: fuwa } : {})
  };
  if (l.gone === true) {
    line.gone = true;
    return line;
  }
  if (l.pin === true) line.pin = true;
  line.m = mediaOf(l.m);
  return line;
}

/** An older `gone` marker becomes a tombstone the version-vector merge will not bring back. Safe to call twice. */
function settle(line: Line): Line {
  const mod = typeof line.mod === 'number' && line.mod > 0 ? line.mod : line.ed;
  const next: Line = { ...line, mod, ed: line.ed || mod };
  if (next.gone && !isGone(asRec(next))) {
    const was = next._fuwa?.was ?? { v: { _mod: mod }, w: mod, by: '' };
    const del = { v: { ...was.v, _gone: (was.v._gone ?? 0) + 1 }, w: mod, by: '' };
    next._fuwa = { ...next._fuwa, was, del: [...(next._fuwa?.del ?? []), del] };
  }
  if (isGone(asRec(next))) next.gone = true;
  return next;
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
  return [...byId.values()].map(settle);
}

function cleanClock(v: unknown): Clock {
  if (!v || typeof v !== 'object') return emptyClock();
  const rec = (v as Clock).v;
  if (!rec || typeof rec !== 'object') return emptyClock();
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(rec)) {
    if (typeof k === 'string' && k.length > 0 && k.length < 80 && typeof n === 'number' && Number.isFinite(n) && n >= 0) out[k] = Math.floor(n);
  }
  return { v: out };
}

function cleanDevice(v: unknown): string {
  return typeof v === 'string' && /^[a-z0-9]{4,16}$/.test(v) ? v : '';
}

export function sanitize(raw: unknown): AppState {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const look: Look = r.look === 'light' || r.look === 'dark' ? r.look : 'auto';
  const news = typeof r.news === 'string' && /^[0-9.]{1,16}$/.test(r.news) ? r.news : '';
  const updLater = typeof r.updLater === 'string' && /^[0-9A-Za-z.-]{1,24}$/.test(r.updLater) ? r.updLater : '';
  const oldOk = typeof r.oldOk === 'string' ? r.oldOk.slice(0, 80) : '';
  /* `mod` from an older file is `ed`. migrateMod turns that into a version a later edit is ordered after. */
  const migrated = migrateMod({ lines: cleanLines(r.lines) }, SPEC);
  const lines = migrated.lines.map(settle);
  const onboarded = r.onboarded === true || inferOnboarded({ lines });
  return { v: 1, onboarded, lines, look, news, updLater, oldOk, clock: cleanClock(r.clock), device: cleanDevice(r.device) };
}

/** First-run finished: allow saving and mark this version's notes as seen when the page is still empty. */
export function completeOnboarding(): void {
  S.onboarded = true;
  storage.mayPersist = true;
  if (!S.news && !S.lines.length) S.news = NEWS_VERSION;
  save();
}

/* ---------- loading and saving ---------- */

const WEB_KEY = 'fuwa-note';
export const SAVE_WAIT = 300;

export const storage = $state({ ready: false, failed: false, mayPersist: false });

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
  if (!storage.ready || !storage.mayPersist) return;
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
  let stampedOnLoad = false;
  if (text) {
    try {
      const raw = JSON.parse(text);
      const before = JSON.stringify(cleanLines((raw as { lines?: unknown }).lines));
      const next = sanitize(raw);
      stampedOnLoad = before !== JSON.stringify(next.lines);
      Object.assign(S, next);
    } catch {
      /* unreadable: start empty rather than not at all (the file store keeps the previous copy) */
    }
  }
  storage.mayPersist = mayPersistState(S.onboarded);
  if (stampedOnLoad && storage.mayPersist) saveNow();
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

/** A day's page: its lines in order. Tombstones stay in the saved list and are not drawn. */
export function linesOn(day: string, lines: Line[] = S.lines): Line[] {
  return alive(lines).filter((l) => l.gone !== true && l.day === day).sort(byOrder);
}

const asRec = (l: Line) => l as unknown as { id: string; _fuwa?: FuwaMeta } & Record<string, unknown>;
const hidden = (l: Line): boolean => l.gone === true || isGone(asRec(l));

export const hasContent = (l: Line): boolean => !hidden(l) && (l.x.trim() !== '' || l.m.length > 0);

/** Every day with something written or added on it, newest first. */
export function noteDays(lines: Line[] = S.lines): string[] {
  const days = new Set<string>();
  for (const l of lines) if (hasContent(l)) days.add(l.day);
  return [...days].sort().reverse();
}

/** Every media key in use (photos, videos and their still pictures). Files not listed here can go. */
export function wanted(lines: Line[] = S.lines): Set<string> {
  const keys = new Set<string>();
  for (const l of alive(lines)) {
    if (l.gone) continue;
    for (const m of l.m) {
      keys.add(m.key);
      if (m.poster) keys.add(m.poster);
    }
  }
  return keys;
}

const find = (id: string) => S.lines.find((l) => l.id === id && !hidden(l));

/* ---------- changing the notes ---------- */

function clockOf(): Clock {
  const v = S.clock?.v;
  return v && typeof v === 'object' ? { v: { ...v } } : emptyClock();
}

/** This device's id for stamps. Created once and kept here; it is not part of a sync. */
function deviceId(): string {
  if (/^[a-z0-9]{4,16}$/.test(S.device)) return S.device;
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  S.device = Array.from(a, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  return S.device;
}

function plainLine(l: Line): Line {
  return JSON.parse(JSON.stringify(l)) as Line;
}

function asLine(rec: Partial<Line> & { id: string }): Line {
  const mod = typeof rec.mod === 'number' && Number.isFinite(rec.mod) && rec.mod > 0 ? rec.mod : rec.ed || Date.now();
  const line: Line = {
    id: rec.id,
    day: rec.day ?? '',
    o: typeof rec.o === 'number' ? rec.o : 0,
    x: rec.x ?? '',
    m: rec.m ?? [],
    ed: mod,
    mod,
    ...(rec.pin ? { pin: true as const } : {}),
    ...(rec._fuwa ? { _fuwa: rec._fuwa } : {})
  };
  if (isGone(asRec(line))) line.gone = true;
  return line;
}

/** Stamp the fields this edit really changed. The wall clock is stored, and is not what wins a clash. */
function stampLine(id: string, patch: Record<string, unknown>): boolean {
  const i = S.lines.findIndex((l) => l.id === id && !hidden(l));
  if (i < 0) return false;
  const next = touch(plainLine(S.lines[i]), JSON.parse(JSON.stringify(patch)) as Record<string, unknown>, clockOf(), deviceId());
  S.clock = next.clock;
  S.lines[i] = asLine(next.record);
  return true;
}

function buryId(id: string): boolean {
  const i = S.lines.findIndex((l) => l.id === id && !hidden(l));
  if (i < 0) return false;
  const next = bury(plainLine(S.lines[i]), clockOf(), deviceId());
  S.clock = next.clock;
  S.lines[i] = asLine(next.record);
  return true;
}

/** Remember every stamp a sync brought, so the next edit here happens after it. */
export function saw(lines: Line[]): void {
  S.clock = observe(clockOf(), { lines }, SPEC);
}

/** Spread a day's lines out again when two have become too close to put one between. */
function respace(day: string): void {
  linesOn(day).forEach((l, i) => {
    if (l.o !== i + 1) stampLine(l.id, { o: i + 1 });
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
  const x = (opts.text ?? '').replace(/[\r\n]+/g, ' ').slice(0, MAX_TEXT);
  const m = opts.media ?? [];
  const o = slot(day, after);
  const next = touch({ id, day, o, x: '', m: [], ed: 0, mod: 0 }, { day, o, x, m }, clockOf(), deviceId());
  S.clock = next.clock;
  S.lines.push(asLine(next.record));
  save();
  return id;
}

export function setText(id: string, x: string): void {
  const l = find(id);
  if (!l) return;
  const clean = x.replace(/[\r\n]+/g, ' ').slice(0, MAX_TEXT);
  if (clean === l.x) return;
  if (stampLine(id, { x: clean })) save();
}

/** Delete a line. The tombstone stays so the deletion syncs, and a later unseen edit can still win. */
export function removeLine(id: string): void {
  if (buryId(id)) save();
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
  const x = (prev.x + l.x).slice(0, MAX_TEXT);
  const keys = new Set(prev.m.map((m) => m.key));
  const m = [...prev.m, ...l.m.filter((item) => !keys.has(item.key))].slice(0, MAX_MEDIA);
  const patch: Record<string, unknown> = { x, m };
  if (l.pin) patch.pin = true;
  stampLine(prev.id, patch);
  buryId(id);
  save();
  return { into: prev.id, caret };
}

/** Pin or unpin a line (an empty line can't be pinned). */
export function setPin(id: string, on: boolean): void {
  const l = find(id);
  if (!l || !!l.pin === on || (on && !hasContent(l))) return;
  const i = S.lines.findIndex((x) => x.id === id);
  const next = touch(plainLine(l), on ? { pin: true } : {}, clockOf(), deviceId());
  S.clock = next.clock;
  const line = asLine(next.record);
  if (!on) delete line.pin;
  S.lines[i] = line;
  save();
}

/** Every pinned line, newest day first, in page order within a day. */
export function pinnedLines(lines: Line[] = S.lines): Line[] {
  return lines.filter((l) => l.pin && hasContent(l)).sort((a, b) => (a.day !== b.day ? (a.day < b.day ? 1 : -1) : byOrder(a, b)));
}

export function addMedia(id: string, m: Media): boolean {
  const l = find(id);
  if (!l || l.m.length >= MAX_MEDIA || l.m.some((x) => x.key === m.key)) return false;
  if (!stampLine(id, { m: [...l.m, m] })) return false;
  save();
  return true;
}

export function removeMedia(id: string, key: string): void {
  const l = find(id);
  if (!l) return;
  if (stampLine(id, { m: l.m.filter((m) => m.key !== key) })) save();
}

function fromMergedLine(line: Line): Line {
  const mod = typeof line.mod === 'number' && Number.isFinite(line.mod) ? line.mod : line.ed || 0;
  const next: Line = { ...line, mod, ed: line.ed || mod };
  if (isGone(asRec(next))) next.gone = true;
  else delete next.gone;
  return next;
}

function restoreBody(l: Line) {
  return { day: l.day, o: l.o, x: l.x, m: l.m, pin: !!l.pin, gone: hidden(l) };
}

/** Same rules as sync: version vectors beat a wrong wall clock; wall time when there is no vector. */
function mergedRestore(local: Line, backup: Line): Line | null {
  const mod = (l: Line) => (typeof l.mod === 'number' && Number.isFinite(l.mod) ? l.mod : l.ed || 0);
  const row = (l: Line) => ({ ...plainLine(l), mod: mod(l) });
  const out = merge3(null, { lines: [row(local)] }, { lines: [row(backup)] }, SPEC).lines[0] as Line | undefined;
  if (!out) return null;
  const win = fromMergedLine(out);
  if (JSON.stringify(restoreBody(local)) === JSON.stringify(restoreBody(win))) return null;
  return win;
}

/**
 * Put a backup line back. A line deleted here comes back as a new edit, so the deletion does not win again.
 * A line still here keeps whichever version sync would keep. Returns true when this device changed.
 */
export function restoreLine(line: Line): boolean {
  const i = S.lines.findIndex((l) => l.id === line.id);
  if (i >= 0 && !hidden(S.lines[i])) {
    const picked = mergedRestore(S.lines[i], line);
    if (!picked) return false;
    line = picked;
  }
  const patch: Record<string, unknown> = { day: line.day, o: line.o, x: line.x, m: line.m };
  if (line.pin) patch.pin = true;
  const base = i >= 0 ? plainLine(S.lines[i]) : { id: line.id, day: line.day, o: line.o, x: '', m: [] as Media[], ed: 0, mod: 0 };
  const next = touch(base, patch, clockOf(), deviceId());
  S.clock = next.clock;
  const saved = asLine(next.record);
  if (!line.pin) delete saved.pin;
  if (i >= 0) S.lines[i] = saved;
  else S.lines.push(saved);
  return true;
}

export function setLook(look: Look): void {
  S.look = look;
  save();
}
