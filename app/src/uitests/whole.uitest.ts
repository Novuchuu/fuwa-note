(globalThis as any).ResizeObserver = class { observe() {} disconnect() {} };
Element.prototype.scrollIntoView = function () {};
import { describe, expect, it } from 'vitest';
import { mount, flushSync, tick } from 'svelte';
import Lines from '$lib/Lines.svelte';
import { S, linesOn, addLine } from '$lib/store.svelte';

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
});
