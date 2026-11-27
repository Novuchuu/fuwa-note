(globalThis as any).ResizeObserver = class { observe() {} disconnect() {} };
Element.prototype.scrollIntoView = function () {};
/* jsdom has no Web Animations; the Pinned page slides in with one. */
(Element.prototype as unknown as { animate: unknown }).animate = function () {
  const a = { onfinish: null as null | (() => void), cancel() {}, finished: Promise.resolve(), currentTime: 0, playState: 'finished' };
  setTimeout(() => a.onfinish?.(), 0);
  return a;
};
import { describe, expect, it } from 'vitest';
import { mount, flushSync, tick } from 'svelte';
import Lines from '$lib/Lines.svelte';
import Pins from '$lib/Pins.svelte';
import { S, linesOn, addLine, setPin } from '$lib/store.svelte';

describe('select all', () => {
  it('selects the whole page and replaces it', async () => {
    const day = '2026-11-26';
    S.lines = [];
    const a = addLine(day, { text: 'first' });
    addLine(day, { after: a, text: 'second' });
    const target = document.createElement('div');
    document.body.append(target);
    const c = mount(Lines, { target, props: { day, onopen: () => {} } }) as unknown as { selectWhole: () => Promise<boolean> };
    flushSync();
    expect(target.querySelectorAll('textarea').length).toBe(3);
    expect(await c.selectWhole()).toBe(true);
    flushSync();
    const whole = target.querySelector('.whole') as HTMLElement;
    expect(whole).toBeTruthy();
    expect(Array.from(whole.querySelectorAll('.txt')).map((x) => x.textContent)).toEqual(['first', 'second']);
    expect(getSelection()?.toString()).toContain('first');
    /* Copy gives the words, one line each. */
    let copied = '';
    const ev = new Event('copy', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(ev, 'clipboardData', { value: { setData: (_: string, v: string) => (copied = v) } });
    whole.dispatchEvent(ev);
    expect(copied).toBe('first\nsecond');
    /* Typing replaces the whole page. */
    const ie = new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', bubbles: true, cancelable: true });
    whole.dispatchEvent(ie);
    flushSync();
    await tick();
    expect(linesOn(day).map((l) => l.x)).toEqual(['x']);
    expect(target.querySelector('.whole')).toBeNull();
  });

  it('goes back to the lines where the tap was, and Delete clears the page', async () => {
    const day = '2026-11-27';
    S.lines = [];
    const a = addLine(day, { text: 'alpha' });
    const b = addLine(day, { after: a, text: 'beta' });
    const target = document.createElement('div');
    document.body.append(target);
    const c = mount(Lines, { target, props: { day, onopen: () => {} } }) as unknown as { selectWhole: () => Promise<boolean> };
    flushSync();
    await c.selectWhole();
    flushSync();
    const txt = target.querySelector('.whole .txt[data-id="' + b + '"]') as HTMLElement;
    getSelection()?.collapse(txt.firstChild, 2);
    document.dispatchEvent(new Event('selectionchange'));
    flushSync();
    await tick();
    await tick();
    expect(target.querySelector('.whole')).toBeNull();
    const ta = document.activeElement as HTMLTextAreaElement;
    expect(ta.id).toBe('ln-' + b);
    expect(ta.selectionStart).toBe(2);

    await c.selectWhole();
    flushSync();
    const whole = target.querySelector('.whole') as HTMLElement;
    whole.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
    flushSync();
    expect(linesOn(day)).toEqual([]);
  });

  it('PC: Ctrl+A beside the page and the right-click Select all take the whole page', async () => {
    const day = '2026-11-28';
    S.lines = [];
    const a = addLine(day, { text: 'one' });
    addLine(day, { after: a, text: 'two' });
    document.body.replaceChildren();
    const main = document.createElement('main');
    document.body.append(main);
    mount(Lines, { target: main, props: { day, onopen: () => {} } });
    flushSync();
    (document.activeElement as HTMLElement | null)?.blur?.();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }));
    await tick();
    flushSync();
    expect(main.querySelector('.whole')).toBeTruthy();
    (main.querySelector('.whole') as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(main.querySelector('.whole')).toBeNull();

    /* A whole line selected without the menu (dragging over it): stays a normal selection. */
    const ta = main.querySelector('textarea') as HTMLTextAreaElement;
    ta.focus();
    ta.setSelectionRange(0, ta.value.length);
    ta.dispatchEvent(new Event('select'));
    flushSync();
    expect(main.querySelector('.whole')).toBeNull();
    /* Right after the right-click menu: that's its Select all. */
    ta.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    ta.dispatchEvent(new Event('select'));
    await tick();
    flushSync();
    expect(main.querySelector('.whole')).toBeTruthy();
  });

  it('on the Pinned page, Ctrl+A takes only the pins, not the day page under it', () => {
    const day = '2026-11-28';
    S.lines = [];
    addLine(day, { text: 'not pinned' });
    setPin(addLine(day, { text: 'pinned one' }), true);
    const target = document.createElement('div');
    document.body.append(target);
    mount(Lines, { target, props: { day, onopen: () => {} } });
    const over = document.createElement('div');
    document.body.append(over);
    mount(Pins, { target: over, props: { onpick: () => {}, onclose: () => {} } });
    flushSync();
    (document.activeElement as HTMLElement | null)?.blur();
    const e = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    flushSync();
    expect(e.defaultPrevented).toBe(true);
    expect(target.querySelector('.whole')).toBeNull();
    const sel = getSelection()?.toString() ?? '';
    expect(sel).toContain('pinned one');
    expect(sel).not.toContain('not pinned');
  });
});
