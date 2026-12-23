import { describe, it, expect } from 'vitest';
import { merge, mergeLines, readSynced } from '$lib/sync';
import type { Line } from '$lib/types';
import { alive, bury, emptyClock, migrateMod, observe, same, touch, type Clock } from '@fuwa/core/merge';

const L = (id: string, x: string, ed: number, extra: Partial<Line> = {}): Line => ({ id, day: '2026-11-25', o: 1, x, m: [], ed, ...extra });

describe('combining two devices', () => {
  it('keeps lines from both sides', () => {
    const r = mergeLines([L('aaaa1', 'phone', 1)], [L('bbbb1', 'pc', 1)]);
    expect(r.map((l) => l.x).sort()).toEqual(['pc', 'phone']);
  });

  it('keeps the later edit of the same line', () => {
    expect(mergeLines([L('aaaa1', 'old', 1)], [L('aaaa1', 'new', 2)])[0].x).toBe('new');
    expect(mergeLines([L('aaaa1', 'new', 2)], [L('aaaa1', 'old', 1)])[0].x).toBe('new');
  });

  it('a deletion wins over an older edit, a newer edit wins over a deletion', () => {
    const gone = L('aaaa1', '', 5, { gone: true });
    expect(mergeLines([L('aaaa1', 'x', 4)], [gone])[0].gone).toBe(true);
    expect(mergeLines([L('aaaa1', 'x', 6)], [gone])[0].gone).toBeUndefined();
  });

  it('ends the same whichever side does the combining', () => {
    const a = [L('aaaa1', 'one', 3), L('cccc1', 'tie a', 7)];
    const b = [L('aaaa1', 'uno', 3), L('bbbb1', 'two', 2), L('cccc1', 'tie b', 7)];
    expect(JSON.stringify(mergeLines(a, b))).toBe(JSON.stringify(mergeLines(b, a)));
  });

  it('is safe to repeat', () => {
    const a = { v: 1 as const, lines: [L('aaaa1', 'one', 3)] };
    const b = { v: 1 as const, lines: [L('bbbb1', 'two', 2)] };
    const once = merge(null, a, b);
    expect(merge(null, once, b)).toEqual(once);
    expect(merge(null, once, once)).toEqual(once);
  });

  it('rejects unreadable sync payloads', () => {
    expect(() => readSynced('not-json')).toThrow();
  });

  it("cleans the other device's data before using it", () => {
    const d = readSynced(JSON.stringify({ lines: [L('aaaa1', 'fine', 1), { id: 'x', day: 'no', ed: 1 }], look: 'dark' }));
    expect(d.lines.map((l) => l.id)).toEqual(['aaaa1']);
    expect('look' in d).toBe(false);
  });
});

const DAY = '2026-11-25';
const SPEC = { lists: ['lines'] as const };

/** One device in a test. The clock stays here and is not part of the document it syncs. */
function device(id: string): { id: string; clock: Clock; lines: Line[] } {
  return { id, clock: emptyClock(), lines: [] };
}

function put(d: ReturnType<typeof device>, id: string, x: string, wall = 1_700_000_000_000): void {
  const i = d.lines.findIndex((l) => l.id === id);
  const base: Line = i >= 0 ? d.lines[i] : { id, day: DAY, o: 1, x: '', m: [], ed: wall, mod: wall };
  const next = touch(base, { day: DAY, o: base.o, x }, d.clock, d.id, wall);
  d.clock = next.clock;
  const line = { ...next.record, ed: next.record.mod ?? wall, mod: next.record.mod ?? wall } as Line;
  if (i >= 0) d.lines[i] = line;
  else d.lines.push(line);
}

function del(d: ReturnType<typeof device>, id: string, wall = 1_700_000_000_000): void {
  const i = d.lines.findIndex((l) => l.id === id);
  if (i < 0) return;
  const next = bury(d.lines[i], d.clock, d.id, wall);
  d.clock = next.clock;
  d.lines[i] = { ...next.record, ed: next.record.mod ?? wall, gone: true } as Line;
}

function exchange(a: ReturnType<typeof device>, b: ReturnType<typeof device>, base: { v: 1; lines: Line[] } | null) {
  const merged = merge(base, { v: 1, lines: a.lines }, { v: 1, lines: b.lines });
  a.lines = merged.lines.map((l) => ({ ...l }));
  b.lines = merged.lines.map((l) => ({ ...l }));
  a.clock = observe(a.clock, merged, SPEC);
  b.clock = observe(b.clock, merged, SPEC);
  return merged;
}

function shown(d: ReturnType<typeof device>): string[] {
  return alive(d.lines).map((l) => `${l.id}:${l.x}`).sort();
}

describe('version vectors across more than three devices', () => {
  it('keeps an edit a wrong clock never saw, and a delete it had seen', () => {
    const migrated = migrateMod({ lines: [{ id: 'aaaa1', day: DAY, o: 1, x: 'ferry', m: [], ed: 100, mod: 100 }] }, SPEC).lines[0] as Line;
    const old: Line = { id: 'aaaa1', day: DAY, o: 1, x: 'year 2099', m: [], ed: 9e15, mod: 9e15 };
    const real = touch(migrated, { x: 'harbour' }, observe(emptyClock(), { lines: [migrated] }, SPEC), 'phone', 200);
    const merged = merge(null, { v: 1, lines: [old] }, { v: 1, lines: [real.record as Line] });
    expect(alive(merged.lines)[0].x).toBe('harbour');

    const a = device('alpha');
    const b = device('bravo');
    put(a, 'aaaa1', 'one', 100);
    const base = exchange(a, b, null);
    del(a, 'aaaa1', 300);
    put(b, 'aaaa1', 'two', 400);
    exchange(a, b, base);
    expect(shown(a)).toEqual(['aaaa1:two']);
    expect(shown(b)).toEqual(shown(a));
  });

  it('four devices with conflicting edits end on the same notes, in either sync order', () => {
    function run(order: [number, number][]): string[] {
      const ds = [device('alpha'), device('bravo'), device('carol'), device('delta')];
      put(ds[0], 'aaaa1', 'start', 10);
      exchange(ds[0], ds[1], null);
      exchange(ds[0], ds[2], null);
      exchange(ds[0], ds[3], null);
      put(ds[0], 'aaaa1', 'from alpha', 20);
      put(ds[1], 'bbbb1', 'from bravo', 21);
      put(ds[2], 'aaaa1', 'from carol', 22);
      del(ds[3], 'aaaa1', 23);
      put(ds[3], 'cccc1', 'from delta', 24);
      /* No shared base on these steps: a tombstone is what stops the deleted line coming back.
         A second pass carries the joined stamps to the devices that were not in the last pair. */
      for (let pass = 0; pass < 2; pass++) for (const [i, j] of order) exchange(ds[i], ds[j], null);
      const text = shown(ds[0]);
      for (const d of ds) expect(shown(d)).toEqual(text);
      for (const d of ds) expect(same(d.lines, ds[0].lines)).toBe(true);
      expect(text).toContain('bbbb1:from bravo');
      expect(text).toContain('cccc1:from delta');
      return text;
    }
    const left = run([
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3]
    ]);
    const right = run([
      [3, 2],
      [2, 1],
      [1, 0],
      [3, 0],
      [3, 1],
      [2, 0]
    ]);
    expect(left).toEqual(right);
    /* alpha and carol both edited aaaa1, and delta deleted the copy it had seen. One of the two edits wins on every device. */
    expect(left.filter((s) => s.startsWith('aaaa1:')).length).toBeLessThanOrEqual(1);
  });

  it('an older line with no version vector still merges by its wall time', () => {
    const phone = L('aaaa1', 'phone', 2);
    const pc = L('aaaa1', 'pc', 5, { gone: true });
    const merged = merge(null, { v: 1, lines: [phone] }, { v: 1, lines: [pc] });
    expect(merged.lines[0].gone).toBe(true);
    /* merge3 tombstone path keeps the delete even when the newer side cleared body fields. */
    expect(alive(merged.lines).length).toBe(0);
  });

  it('keeps both sides edits on different lines after many pairwise syncs', () => {
    const ds = [device('a'), device('b'), device('c')];
    put(ds[0], 'line-a', 'alpha', 10);
    put(ds[0], 'line-b', 'start', 11);
    exchange(ds[0], ds[1], null);
    exchange(ds[0], ds[2], null);
    put(ds[1], 'line-a', 'bravo', 20);
    put(ds[2], 'line-b', 'carol', 21);
    for (const [i, j] of [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 0],
      [2, 0],
      [2, 1]
    ] as [number, number][])
      exchange(ds[i], ds[j], null);
    const text = shown(ds[0]);
    for (const d of ds) expect(shown(d)).toEqual(text);
    expect(text).toContain('line-a:bravo');
    expect(text).toContain('line-b:carol');
  });
});
