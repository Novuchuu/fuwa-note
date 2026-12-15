import { describe, expect, it } from 'vitest';
import { widgetSummary, fileFor } from '$lib/widgets';
import type { AppState, Line } from '$lib/types';

const line = (id: string, day: string, o: number, x: string, more: Partial<Line> = {}): Line => ({ id, day, o, x, m: [], ed: 1, ...more });
const state = (lines: Line[]): AppState => ({ v: 1, onboarded: true, lines, look: 'dark', news: '', updLater: '', oldOk: '', clock: { v: {} }, device: '' });

describe('widget summary', () => {
  it("carries today's lines in order, skipping empty and deleted ones", () => {
    const s = widgetSummary('2026-11-27', state([
      line('b', '2026-11-27', 2, 'second'),
      line('a', '2026-11-27', 1, 'first', { pin: true }),
      line('c', '2026-11-27', 3, '   '),
      line('d', '2026-11-27', 4, 'gone', { gone: true }),
      line('e', '2026-11-26', 1, 'yesterday')
    ]));
    expect(s.day).toBe('2026-11-27');
    expect(s.look).toBe('dark');
    expect(s.today.map((l) => [l.x, l.p])).toEqual([['first', true], ['second', false]]);
    expect(s.todayMore).toBe(0);
  });

  it('lists pins newest day first and counts the rest', () => {
    const lines = Array.from({ length: 20 }, (_, i) => line('p' + i, `2026-11-${String(i + 1).padStart(2, '0')}`, 1, 'pin ' + i, { pin: true }));
    const s = widgetSummary('2026-11-27', state(lines));
    expect(s.pins[0].x).toBe('pin 19');
    expect(s.pins[0].day).toBe('2026-11-20');
    expect(s.pins.length + s.pinsMore).toBe(20);
  });

  it('names photos by the hex of the media key, and video stills', () => {
    const photo = { key: 'nte:ab', kind: 'image/webp', poster: '', w: 1, h: 1, dur: 0, big: true };
    expect(fileFor(photo)).toBe('6e74653a6162');
    expect(fileFor({ ...photo, kind: 'video/mp4', poster: 'nte:ab-p' })).toBe('6e74653a61622d70');
    expect(fileFor({ ...photo, kind: 'video/mp4', poster: '' })).toBe('');
    const s = widgetSummary('2026-11-27', state([line('a', '2026-11-27', 1, '', { m: [photo] })]));
    expect(s.today[0]).toMatchObject({ img: '6e74653a6162', big: true, x: '' });
  });

  it('keeps long lines short and on one line', () => {
    const s = widgetSummary('2026-11-27', state([line('a', '2026-11-27', 1, 'x'.repeat(500) + '\n')]));
    expect(s.today[0].x.length).toBe(160);
    const many = Array.from({ length: 400 }, (_, i) => line('l' + i, '2026-11-27', i, 'y'.repeat(300), { pin: true }));
    expect(JSON.stringify(widgetSummary('2026-11-27', state(many))).length).toBeLessThan(48 * 1024);
  });
});
