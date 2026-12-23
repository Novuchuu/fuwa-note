import { describe, expect, it, beforeEach } from 'vitest';
import { mount, flushSync, tick } from 'svelte';
import Page from '../routes/+page.svelte';
import { S, defaults, storage } from '$lib/store.svelte';

(globalThis as any).ResizeObserver = class {
  observe() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = function () {};

describe('onboarding', () => {
  beforeEach(() => {
    Object.assign(S, defaults());
    storage.ready = false;
    storage.failed = false;
    storage.mayPersist = false;
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('Start fresh leaves onboarding and does not trip effect depth', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    mount(Page, { target });
    for (let i = 0; i < 40 && !storage.ready; i++) {
      await tick();
    }
    flushSync();
    expect(storage.ready).toBe(true);
    const start = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Start fresh');
    expect(start).toBeTruthy();
    start!.click();
    flushSync();
    await tick();
    await tick();
    expect(S.onboarded).toBe(true);
    expect(document.querySelector('.ob')).toBeNull();
    expect(document.querySelector('main.page')).toBeTruthy();
  });
});