import { describe, it, expect, beforeEach } from 'vitest';
import { S, defaults, addLine, linesOn, removeLine, setPin, pinnedLines, sanitize, setText, storage } from '$lib/store.svelte';
import { exportText, packBackup, readBackup, restoreBackup } from '$lib/backup';
import { observe, emptyClock, touch } from '@fuwa/core/merge';

const DAY = '2026-11-25';

beforeEach(() => {
  Object.assign(S, defaults());
  storage.ready = false; // no saving in tests
});

describe('pins', () => {
  it('pins and unpins lines, newest day first, and keeps the pin through sanitize', () => {
    const a = addLine(DAY, { text: 'old pin' });
    const b = addLine('2026-11-27', { text: 'new pin' });
    const e = addLine(DAY, { text: '' });
    setPin(a, true);
    setPin(b, true);
    setPin(e, true); // empty: can't be pinned
    expect(pinnedLines().map((l) => l.x)).toEqual(['new pin', 'old pin']);
    expect(sanitize(JSON.parse(JSON.stringify(S))).lines.filter((l) => l.pin).length).toBe(2);
    setPin(a, false);
    expect(pinnedLines().map((l) => l.x)).toEqual(['new pin']);
    removeLine(b);
    expect(pinnedLines()).toEqual([]);
    expect(S.lines.find((l) => l.id === b)?.pin).toBeUndefined();
  });
});

describe('backup', () => {
  it('restores by adding: missing and deleted lines come back, newer lines here stay', async () => {
    const a = addLine(DAY, { text: 'alpha' });
    const b = addLine(DAY, { after: a, text: 'beta' });
    const c = addLine(DAY, { after: b, text: 'gamma' });
    setPin(a, true);
    const { text, file } = await packBackup();
    expect(file).toMatch(/^Fuwa Note backup \d{4}-\d{2}-\d{2}\.json$/);

    removeLine(b);
    await new Promise((r) => setTimeout(r, 2));
    setText(c, 'gamma, changed later');
    S.lines = S.lines.filter((l) => l.id !== a);

    const found = readBackup(text);
    expect(found).not.toBeNull();
    expect(found!.count).toBe(3);
    const n = await restoreBackup(found!);
    expect(n).toBe(2);
    expect(linesOn(DAY).map((l) => l.x)).toEqual(['alpha', 'beta', 'gamma, changed later']);
    expect(S.lines.find((l) => l.id === a)?.pin).toBe(true);
    expect(await restoreBackup(readBackup(text)!)).toBe(0);
  });

  it('does not let a wrong clock in the backup overwrite a newer stamped line', async () => {
    const id = addLine(DAY, { text: 'good' });
    S.clock = observe(emptyClock(), { lines: S.lines }, { lists: ['lines'] });
    const i = S.lines.findIndex((l) => l.id === id);
    const next = touch(JSON.parse(JSON.stringify(S.lines[i])), { x: 'good' }, S.clock, 'dev1', 200);
    S.clock = next.clock;
    S.lines[i] = { ...next.record, ed: 200, mod: 200 } as (typeof S.lines)[number];
    const found = readBackup(
      JSON.stringify({
        app: 'fuwa-note',
        v: 1,
        made: 1,
        lines: [{ id, day: DAY, o: 1, x: 'bad', m: [], ed: 9e15, mod: 9e15 }],
        media: {}
      })
    );
    expect(await restoreBackup(found!)).toBe(0);
    expect(S.lines.find((l) => l.id === id)?.x).toBe('good');
  });

  it('refuses things that are not a backup, and drops bad lines and pictures', () => {
    expect(readBackup('nope')).toBeNull();
    expect(readBackup(JSON.stringify({ app: 'fuwa-focus', lines: [] }))).toBeNull();
    const f = readBackup(
      JSON.stringify({
        app: 'fuwa-note',
        v: 1,
        lines: [
          { id: 'abcd1234', day: DAY, o: 1, x: 'ok', m: [{ key: 'nte:pic12345', kind: 'image/webp', poster: '', w: 1, h: 1, dur: 0, big: false }], ed: 5 },
          { id: '../x', day: DAY, o: 1, x: 'bad', m: [], ed: 5 }
        ],
        media: { 'nte:pic12345': 'data:image/webp;base64,AAAA', 'nte:unused99': 'data:image/webp;base64,AAAA', 'nte:pic12346': 'javascript:alert(1)' }
      })
    );
    expect(f?.count).toBe(1);
    expect([...f!.media.keys()]).toEqual(['nte:pic12345']);
  });
});

describe('export as text', () => {
  it('writes every day, newest first, in Markdown or plain text', () => {
    addLine(DAY, { text: '# not a heading' });
    addLine(DAY, { text: 'second' });
    addLine('2026-11-27', { text: 'newest' });
    const md = exportText('md')!;
    expect(md.file).toMatch(/\.md$/);
    expect(md.text).toContain('## Friday, 27 November 2026');
    expect(md.text.indexOf('newest')).toBeLessThan(md.text.indexOf('second'));
    expect(md.text).toContain('\\# not a heading');
    const txt = exportText('txt')!;
    expect(txt.text).toContain('Wednesday, 25 November 2026\n\n# not a heading\nsecond\n');
    Object.assign(S, defaults());
    expect(exportText('md')).toBeNull();
  });
});
