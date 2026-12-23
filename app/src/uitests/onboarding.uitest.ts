import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';

const serviceStarts = vi.hoisted(() => ({
  autoSync: 0,
  widgets: 0,
  hub: 0,
  stopAutoSync: vi.fn(),
  stopWidgets: vi.fn(),
  stopHub: vi.fn(),
}));

vi.mock('$lib/syncRun.svelte', async (importOriginal) => {
  const orig = await importOriginal<typeof import('$lib/syncRun.svelte')>();
  return {
    ...orig,
    startAutoSync: () => {
      serviceStarts.autoSync++;
      return serviceStarts.stopAutoSync;
    },
  };
});

vi.mock('$lib/widgets', async (importOriginal) => {
  const orig = await importOriginal<typeof import('$lib/widgets')>();
  return {
    ...orig,
    startWidgets: () => {
      serviceStarts.widgets++;
      return serviceStarts.stopWidgets;
    },
  };
});

vi.mock('$lib/hubRun', async (importOriginal) => {
  const orig = await importOriginal<typeof import('$lib/hubRun')>();
  return {
    ...orig,
    startNoteHub: () => {
      serviceStarts.hub++;
      return serviceStarts.stopHub;
    },
  };
});

import { mount, unmount, flushSync, tick } from 'svelte';
import Page from '../routes/+page.svelte';
import { S, defaults, storage, addLine, completeOnboarding } from '$lib/store.svelte';
import { clock } from '$lib/clock.svelte';

(globalThis as any).ResizeObserver = class {
  observe() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = function () {};

async function waitReady() {
  for (let i = 0; i < 40 && !storage.ready; i++) await tick();
  flushSync();
  expect(storage.ready).toBe(true);
}

describe('onboarding', () => {
  let pageRoot: ReturnType<typeof mount> | undefined;

  beforeEach(() => {
    if (pageRoot) {
      unmount(pageRoot);
      pageRoot = undefined;
    }
    Object.assign(S, defaults());
    storage.ready = false;
    storage.failed = false;
    storage.mayPersist = false;
    serviceStarts.autoSync = 0;
    serviceStarts.widgets = 0;
    serviceStarts.hub = 0;
    serviceStarts.stopAutoSync.mockClear();
    serviceStarts.stopWidgets.mockClear();
    serviceStarts.stopHub.mockClear();
    localStorage.clear();
    document.body.replaceChildren();
  });

  afterEach(() => {
    if (pageRoot) {
      unmount(pageRoot);
      pageRoot = undefined;
    }
    document.body.replaceChildren();
  });

  it('Start fresh leaves onboarding and does not trip effect depth', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    pageRoot = mount(Page, { target });
    await waitReady();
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

  it('does not restart background services when notes change after onboarding', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    pageRoot = mount(Page, { target });
    await waitReady();
    expect(serviceStarts.autoSync).toBe(0);
    completeOnboarding();
    flushSync();
    await tick();
    expect(serviceStarts.autoSync).toBe(1);
    expect(serviceStarts.widgets).toBe(1);
    expect(serviceStarts.hub).toBe(1);

    addLine(clock.today, { text: 'edited after onboard' });
    flushSync();
    await tick();
    await tick();

    expect(serviceStarts.autoSync).toBe(1);
    expect(serviceStarts.widgets).toBe(1);
    expect(serviceStarts.hub).toBe(1);
    expect(serviceStarts.stopAutoSync).not.toHaveBeenCalled();
    expect(serviceStarts.stopWidgets).not.toHaveBeenCalled();
    expect(serviceStarts.stopHub).not.toHaveBeenCalled();
  });
});