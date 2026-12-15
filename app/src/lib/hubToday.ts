import type { TodayFile } from '@fuwa/core/hub';
import { hubReadToday } from '@fuwa/core/native';
import { hasContent, linesOn } from './store.svelte';

const LINE_CAP = 24;
const SNIP = 200;

function wordCount(text: string): number {
  const t = text.trim();
  if (!t) return 0;
  return t.split(/\s+/).length;
}

export type NoteTodayLine = { id: string; text: string; mod?: number };

export function buildNoteToday(day: string, prev: TodayFile | null): TodayFile & { lines: NoteTodayLine[] } {
  const page = linesOn(day).filter(hasContent);
  const words = page.reduce((n, l) => n + wordCount(l.x), 0);
  const lines = page.slice(0, LINE_CAP).map((l) => ({
    id: l.id,
    text: l.x.replace(/\s+/g, ' ').trim().slice(0, SNIP),
    mod: l.mod,
  }));
  return {
    app: 'note',
    day,
    wordCount: words,
    lineCount: page.length,
    lines,
    updatedAt: Date.now(),
    applied: prev?.applied ?? [],
  };
}

export async function mergePrevToday(day: string): Promise<TodayFile | null> {
  const raw = await hubReadToday('note');
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as TodayFile;
    if (o && o.day === day) return o;
  } catch {
    /* */
  }
  return null;
}