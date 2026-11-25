import { describe, it, expect } from 'vitest';
import { merge, mergeLines, readSynced } from '$lib/sync';
import type { Line } from '$lib/types';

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
    const once = merge(a, b);
    expect(merge(once, b)).toEqual(once);
    expect(merge(once, once)).toEqual(once);
  });

  it("cleans the other device's data before using it", () => {
    const d = readSynced(JSON.stringify({ lines: [L('aaaa1', 'fine', 1), { id: 'x', day: 'no', ed: 1 }], look: 'dark' }));
    expect(d.lines.map((l) => l.id)).toEqual(['aaaa1']);
    expect('look' in d).toBe(false);
  });
});
