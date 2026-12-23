import { describe, it, expect, beforeEach } from 'vitest';
import { S, defaults, sanitize, linesOn, addLine, setText, splitLine, joinUp, removeLine, noteDays, addMedia, removeMedia, wanted, storage } from '$lib/store.svelte';
import { isGone } from '@fuwa/core/merge';
import type { Media } from '$lib/types';

const DAY = '2026-11-25';
const pic = (key: string, big = false): Media => ({ key, kind: 'image/webp', poster: '', w: 10, h: 10, dur: 0, big });

beforeEach(() => {
  Object.assign(S, defaults());
  storage.ready = false; // no saving in tests
});

describe('sanitize', () => {
  it('keeps good lines and drops bad ones', () => {
    const s = sanitize({
      lines: [
        { id: 'abcd1234', day: DAY, o: 1, x: 'hi', m: [], ed: 5 },
        { id: '../x', day: DAY, o: 1, x: 'bad id', m: [], ed: 5 },
        { id: 'abcd9999', day: 'tomorrow', o: 1, x: 'bad day', m: [], ed: 5 },
        { id: 'abcd8888', day: DAY, o: 1, x: 'no time', m: [] },
        'nonsense'
      ],
      look: 'purple'
    });
    expect(s.lines.map((l) => l.id)).toEqual(['abcd1234']);
    expect(s.look).toBe('auto');
  });

  it('keeps the newer of two copies of a line, and words on one line', () => {
    const s = sanitize({
      lines: [
        { id: 'abcd1234', day: DAY, o: 1, x: 'old', m: [], ed: 5 },
        { id: 'abcd1234', day: DAY, o: 1, x: 'new\nline', m: [], ed: 9 }
      ]
    });
    expect(s.lines).toHaveLength(1);
    expect(s.lines[0].x).toBe('new line');
  });

  it('only keeps media with our own keys and types', () => {
    const s = sanitize({
      lines: [
        {
          id: 'abcd1234',
          day: DAY,
          o: 1,
          x: '',
          ed: 5,
          m: [pic('nte:good1234'), { ...pic('img:other'), key: 'img:other' }, { ...pic('nte:bad1234'), kind: 'text/html' }, pic('nte:good1234')]
        }
      ]
    });
    expect(s.lines[0].m.map((m) => m.key)).toEqual(['nte:good1234']);
  });

  it('empties a deleted line', () => {
    const s = sanitize({ lines: [{ id: 'abcd1234', day: DAY, o: 1, x: 'secret', m: [pic('nte:good1234')], ed: 5, gone: true }] });
    expect(s.lines[0]).toMatchObject({ gone: true, x: 'secret', m: [] });
  });

  it('skips first-run for anyone who already has notes', () => {
    expect(sanitize({}).onboarded).toBe(false);
    expect(sanitize({ lines: [{ id: 'abcd1234', day: DAY, o: 1, x: 'hi', m: [], ed: 5 }] }).onboarded).toBe(true);
    expect(sanitize({ onboarded: true }).onboarded).toBe(true);
  });

  it('does not treat unsaved junk lines as onboarded when they drop on load', () => {
    const s = sanitize({
      lines: [{ id: '../bad', day: DAY, o: 1, x: 'hidden', m: [], ed: 5 }]
    });
    expect(s.lines).toHaveLength(0);
    expect(s.onboarded).toBe(false);
  });
});

describe('editing a page', () => {
  it('adds lines in order and splits and joins them', () => {
    const a = addLine(DAY, { text: 'one' });
    const b = addLine(DAY, { text: 'three' });
    addLine(DAY, { after: a, text: 'two' });
    expect(linesOn(DAY).map((l) => l.x)).toEqual(['one', 'two', 'three']);

    const last = splitLine(b, 'thr', ['ee', 'four']);
    expect(linesOn(DAY).map((l) => l.x)).toEqual(['one', 'two', 'thr', 'ee', 'four']);
    expect(S.lines.find((l) => l.id === last)?.x).toBe('four');

    const r = joinUp(linesOn(DAY)[3].id);
    expect(r).toMatchObject({ caret: 3 });
    expect(linesOn(DAY).map((l) => l.x)).toEqual(['one', 'two', 'three', 'four']);
    expect(joinUp(a)).toBeNull();
  });

  it('keeps finding room between two lines, however many go in', () => {
    const a = addLine(DAY, { text: 'a' });
    addLine(DAY, { text: 'z' });
    let after = a;
    for (let i = 0; i < 80; i++) after = addLine(DAY, { after: a, text: 'm' + i });
    const page = linesOn(DAY).map((l) => l.x);
    expect(page[0]).toBe('a');
    expect(page[page.length - 1]).toBe('z');
    expect(page).toHaveLength(82);
    expect(new Set(linesOn(DAY).map((l) => l.o)).size).toBe(82);
    expect(after).toBeTruthy();
  });

  it('uses the id it is given, so the empty line on screen becomes the real one', () => {
    const id = addLine(DAY, { id: 'ghost12345' });
    expect(id).toBe('ghost12345');
    expect(addLine(DAY, { id: 'ghost12345' })).not.toBe('ghost12345');
  });

  it('deletes by marking, and only days with something on them are listed', () => {
    const a = addLine(DAY, { text: 'x' });
    addLine('2026-11-24', { text: '' });
    addLine('2026-11-20', { text: 'old' });
    expect(noteDays()).toEqual([DAY, '2026-11-20']);
    removeLine(a);
    expect(isGone(S.lines.find((l) => l.id === a)! as never)).toBe(true);
    expect(S.lines.find((l) => l.id === a)?.x ?? '').toBe('');
    expect(linesOn(DAY)).toHaveLength(0);
    expect(linesOn('2026-11-24')).toHaveLength(1);
    expect(noteDays()).toEqual(['2026-11-20']);
    setText(a, 'back?');
    expect(S.lines.find((l) => l.id === a)?.x).toBe('');
  });

  it('adds and removes photos, and knows which files are used', () => {
    const a = addLine(DAY, { text: 'sky' });
    expect(addMedia(a, pic('nte:sky12345'))).toBe(true);
    expect(addMedia(a, pic('nte:sky12345'))).toBe(false);
    addMedia(a, { ...pic('nte:vid12345'), kind: 'video/mp4', poster: 'nte:vid12345-p' });
    expect([...wanted()].sort()).toEqual(['nte:sky12345', 'nte:vid12345', 'nte:vid12345-p']);
    removeMedia(a, 'nte:sky12345');
    expect(wanted().has('nte:sky12345')).toBe(false);
    removeLine(a);
    expect(wanted().size).toBe(0);
  });

  it('joining lines brings the photos along', () => {
    const a = addLine(DAY, { text: 'ab' });
    const b = addLine(DAY, { text: 'cd', media: [pic('nte:pic12345')] });
    joinUp(b);
    const l = S.lines.find((x) => x.id === a)!;
    expect(l.x).toBe('abcd');
    expect(l.m.map((m) => m.key)).toEqual(['nte:pic12345']);
  });
});
