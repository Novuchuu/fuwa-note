import { describe, expect, it } from 'vitest';
import { buildNoteToday } from '$lib/hubToday';
import { noteHubHandlers } from '$lib/hubHandlers';
import { defaults, S, addLine, storage } from '$lib/store.svelte';

const DAY = '2026-12-15';

describe('note hub today', () => {
  it('summarizes today lines with stable ids', () => {
    Object.assign(S, defaults());
    storage.ready = true;
    storage.mayPersist = false;
    addLine(DAY, { text: 'hello world' });
    const t = buildNoteToday(DAY, null);
    expect(t.app).toBe('note');
    expect(t.wordCount).toBe(2);
    expect(t.lines?.[0]?.id).toMatch(/^[a-z0-9]+$/);
    expect(t.lines?.[0]?.text).toBe('hello world');
  });
});

describe('note hub handlers', () => {
  it('adds a line with client id', async () => {
    Object.assign(S, defaults());
    storage.ready = true;
    storage.mayPersist = false;
    const h = noteHubHandlers(() => DAY);
    const r = await h.line!.add!({
      v: 1,
      id: 'c-test',
      ts: 1,
      from: 'fuwa-hub',
      app: 'note',
      op: 'add',
      entity: 'line',
      eid: 'abcd1234',
      fields: { text: 'from hub', day: DAY },
    });
    expect(r.ok).toBe(true);
    expect(S.lines.some((l) => l.id === 'abcd1234' && l.x.includes('from hub'))).toBe(true);
  });
});