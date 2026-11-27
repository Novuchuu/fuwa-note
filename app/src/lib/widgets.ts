/*
 * What the phone's home-screen widgets show (NoteWidgets.kt draws them). The widgets can't read the notes, so
 * the page writes this small summary after every change and when it goes to the background; the widgets only
 * read it. Photos aren't copied: each entry names the photo's file in mine/ (mine.rs), and the widget reads
 * that file itself, shrunk to the size it needs.
 */
import type { Line, Look, Media } from './types';
import { S, linesOn, hasContent, pinnedLines, onChange } from './store.svelte';
import { pushWidget } from './native';

/** How many lines each list carries (the biggest widget shows fewer than this). */
const MOST = 14;
/** Longest text kept per line; the widget cuts it to fit anyway. */
const TEXT = 160;

export interface WidgetLine {
  /** The words ('' for a photo-only line). */
  x: string;
  /** Pinned. */
  p: boolean;
  /** The first photo's stored name in mine/ (its media key in hex, as mine.rs names files), or ''. The widget
   *  adds the extension. Videos give their still picture. */
  img: string;
  /** That photo was added on an empty line (shown big in the large widget). */
  big: boolean;
  /** The line's day, "2026-11-27" (the widget writes "Today" or "Tue 24 Nov" itself, so it stays right after midnight). */
  day: string;
}

export interface WidgetSummary {
  v: 1;
  /** Light or dark, as chosen in the app ('auto' follows the phone). */
  look: Look;
  /** The day `today` belongs to. If the widget finds it's a later day now, it shows an empty page. */
  day: string;
  today: WidgetLine[];
  /** Lines on today's page beyond `today`. */
  todayMore: number;
  pins: WidgetLine[];
  pinsMore: number;
}

const hex = (s: string) => Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join('');

/** The stored name of a picture a widget can draw for this photo or video (a video's still picture), or ''. */
export function fileFor(m: Media): string {
  if (m.kind.startsWith('image/')) return hex(m.key);
  if (m.kind.startsWith('video/') && m.poster) return hex(m.poster);
  return '';
}

function entry(l: Line): WidgetLine {
  const first = l.m.find((m) => fileFor(m));
  return {
    x: l.x.replace(/\s+/g, ' ').trim().slice(0, TEXT),
    p: !!l.pin,
    img: first ? fileFor(first) : '',
    big: !!first?.big && !l.x.trim(),
    day: l.day
  };
}

export function widgetSummary(today: string, state = S): WidgetSummary {
  const page = linesOn(today, state.lines).filter(hasContent);
  const pins = pinnedLines(state.lines);
  return {
    v: 1,
    look: state.look,
    day: today,
    today: page.slice(0, MOST).map(entry),
    todayMore: Math.max(0, page.length - MOST),
    pins: pins.slice(0, MOST).map(entry),
    pinsMore: Math.max(0, pins.length - MOST)
  };
}

export const pushWidgets = (today: string): void => pushWidget(widgetSummary(today));

/**
 * Keep the widgets up to date: a moment after changes stop (typing changes things on every key), and right away
 * when the app goes to the background. `today` is read each time, so the page that follows midnight is used.
 * (The page also pushes when it opens and when the day changes.)
 */
export function startWidgets(today: () => string): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const now = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    pushWidgets(today());
  };
  const stop = onChange(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(now, 1500);
  });
  const hidden = () => document.visibilityState === 'hidden' && now();
  document.addEventListener('visibilitychange', hidden);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', hidden);
    if (timer) clearTimeout(timer);
  };
}
