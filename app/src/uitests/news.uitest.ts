import { describe, expect, it } from 'vitest';
import { mount, flushSync } from 'svelte';
import WhatsNew from '$lib/WhatsNew.svelte';
import { S } from '$lib/store.svelte';
import { NEWS } from '$lib/whatsNew';

/* jsdom has no Web Animations; the card's fade and scale use them. */
(Element.prototype as unknown as { animate: unknown }).animate = function () {
  const a = { onfinish: null as null | (() => void), cancel() {}, finished: Promise.resolve(), currentTime: 0, playState: 'finished' };
  setTimeout(() => a.onfinish?.(), 0);
  return a;
};

describe("What's new", () => {
  it('goes through the cards and is marked seen', () => {
    S.news = '';
    let closed = false;
    const target = document.createElement('div');
    document.body.append(target);
    mount(WhatsNew, { target, props: { onclose: () => (closed = true) } });
    flushSync();
    const card = () => document.querySelector('.wn') as HTMLElement;
    expect(card().textContent).toContain(NEWS[0].items[0].title);
    (Array.from(card().querySelectorAll('button')).find((b) => b.textContent === 'Next') as HTMLButtonElement).click();
    flushSync();
    expect(card().textContent).toContain(NEWS[0].items[1].title);
    (Array.from(card().querySelectorAll('button')).find((b) => b.textContent === 'Lovely!') as HTMLButtonElement).click();
    expect(closed).toBe(true);
    expect(S.news).toBe(NEWS[0].v);
  });
});
