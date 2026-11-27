<script lang="ts" module>
  /** The line being typed in (its id), or '' when nothing is. Kept outside so the photo bar can reach it. */
  export const editing = $state({ id: '', day: '', empty: true });
  /** Lines that mustn't be tidied away while a photo is being added to them. */
  export const pinned = new Set<string>();
</script>

<script lang="ts">
  /*
   * A day's page: one plain-text line each, typed straight into. The words of every line are a textarea.
   * - Enter starts a new line (text after the caret moves with it); pasted line breaks become new lines too.
   * - Backspace at the very start of a line joins it to the line above.
   * - After the last line there is always an empty one to type into (the "ghost"): it only becomes a real line
   *   once something is typed. It already has the id it will get, so the same textarea stays on screen and the
   *   keyboard never loses its place.
   * - A line left empty (no words, no photos) is tidied away when the caret leaves it.
   * - Swiping a line to the left pins or unpins it (touch only; see slideDown). Swiping right anywhere on the page
   *   opens the Pinned page (+page.svelte), so the two never clash.
   * - Select all (Ctrl+A, the PC's right-click "Select all", or "Select all" in the phone's text menu:
   *   MainActivity.kt passes it here) selects the whole page, not just one line; holding a word still selects
   *   inside its line as usual. See selectWhole().
   */
  import { tick, onMount } from 'svelte';
  import type { Line, Media } from './types';
  import { S, linesOn, hasContent, addLine, setText, splitLine, joinUp, removeLine, newId, setPin } from './store.svelte';
  import Pic from './Pic.svelte';
  import { onPhone } from './native';

  let { day, onopen }: { day: string; onopen: (line: Line, m: Media) => void } = $props();

  let ghostId = $state(newId());
  const page = $derived(linesOn(day, S.lines));
  const ghost = $derived<Line>({ id: ghostId, day, o: 0, x: '', m: [], ed: 0 });
  const showGhost = $derived(!page.length || hasContent(page[page.length - 1]));
  const rows = $derived(showGhost ? [...page, ghost] : page);

  /* A different day on screen: a fresh ghost line for it. */
  let lastDay = '';
  $effect.pre(() => {
    if (day !== lastDay) {
      lastDay = day;
      ghostId = newId();
    }
  });

  /* The ghost line was made real from outside (a photo added to it): the next empty line gets a new id. */
  $effect.pre(() => {
    if (page.some((l) => l.id === ghostId)) ghostId = newId();
  });

  const isGhost = (id: string) => id === ghostId && !page.some((l) => l.id === id);

  /** The ghost line becomes real (with its id, so its textarea stays). */
  function commit(id: string): string {
    if (!isGhost(id)) return id;
    addLine(day, { id });
    ghostId = newId();
    return id;
  }

  async function focusLine(id: string, caret?: number) {
    await tick();
    const el = document.getElementById('ln-' + id) as HTMLTextAreaElement | null;
    if (!el) return;
    el.focus();
    const at = Math.min(caret ?? el.value.length, el.value.length);
    el.setSelectionRange(at, at);
    el.scrollIntoView({ block: 'nearest' });
  }

  /** Split the line at the caret: what's after it becomes a new line below. */
  function enter(id: string, el: HTMLTextAreaElement) {
    const v = el.value;
    const a = el.selectionStart ?? v.length;
    const b = el.selectionEnd ?? a;
    const real = commit(id);
    const keep = v.slice(0, a);
    el.value = keep;
    const next = splitLine(real, keep, [v.slice(b)]);
    focusLine(next, 0);
  }

  function typed(id: string, e: Event) {
    const el = e.currentTarget as HTMLTextAreaElement;
    const v = el.value;
    if (isGhost(id) && !v) return;
    const real = commit(id);
    if (!/[\r\n]/.test(v)) {
      setText(real, v);
      return;
    }
    /* Line breaks typed or pasted: each piece becomes a line, and the caret stays where it was in the text. */
    const parts = v.split(/\r\n|\r|\n/);
    const fromEnd = v.length - (el.selectionEnd ?? v.length);
    el.value = parts[0];
    const last = splitLine(real, parts[0], parts.slice(1));
    const lastText = parts[parts.length - 1];
    focusLine(last, Math.max(0, lastText.length - fromEnd));
  }

  /** Backspace at the start: join the line above. A ghost or empty first line just moves up or stays. */
  function backAtStart(id: string): boolean {
    const i = rows.findIndex((r) => r.id === id);
    if (i <= 0) return false;
    if (isGhost(id)) {
      focusLine(rows[i - 1].id);
      return true;
    }
    const r = joinUp(id);
    if (!r) return false;
    focusLine(r.into, r.caret);
    return true;
  }

  const atStart = (el: HTMLTextAreaElement) => el.selectionStart === 0 && el.selectionEnd === 0;

  function keydown(id: string, e: KeyboardEvent) {
    const el = e.currentTarget as HTMLTextAreaElement;
    if (e.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
      if (page.some(hasContent)) {
        e.preventDefault();
        void selectWhole();
      }
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
      /* Pin or unpin this line (and never the print window). */
      e.preventDefault();
      const l = page.find((x) => x.id === id);
      if (l) setPin(id, !l.pin);
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      enter(id, el);
    } else if (e.key === 'Backspace' && atStart(el)) {
      if (backAtStart(id)) e.preventDefault();
    } else if (e.key === 'ArrowUp' && atStart(el)) {
      const i = rows.findIndex((r) => r.id === id);
      if (i > 0) {
        e.preventDefault();
        focusLine(rows[i - 1].id);
      }
    } else if (e.key === 'ArrowDown' && el.selectionStart === el.value.length) {
      const i = rows.findIndex((r) => r.id === id);
      if (i >= 0 && i < rows.length - 1) {
        e.preventDefault();
        focusLine(rows[i + 1].id, 0);
      }
    }
  }

  /* Phone keyboards often say nothing useful on keydown: catch Enter and Backspace here instead. */
  function beforeinput(id: string, e: InputEvent) {
    const el = e.currentTarget as HTMLTextAreaElement;
    if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') {
      e.preventDefault();
      enter(id, el);
    } else if (e.inputType === 'deleteContentBackward' && atStart(el)) {
      if (backAtStart(id)) e.preventDefault();
    }
  }

  function focused(id: string) {
    editing.id = id;
    editing.day = day;
    const l = page.find((x) => x.id === id);
    editing.empty = !l || l.x.trim() === '';
  }

  /** Caret left a line: an empty one goes (unless a photo is on its way to it). */
  function left(id: string) {
    setTimeout(() => {
      const active = document.activeElement as HTMLElement | null;
      if (active?.id === 'ln-' + id) return;
      if (editing.id === id && !active?.id?.startsWith('ln-')) editing.id = '';
      if (pinned.has(id) || isGhost(id)) return;
      const l = S.lines.find((x) => x.id === id && !x.gone);
      if (l && !hasContent(l)) removeLine(id);
    }, 0);
  }

  /* Keep `editing.empty` right while typing, for the photo bar's big-or-small choice. */
  $effect(() => {
    if (!editing.id) return;
    const l = page.find((x) => x.id === editing.id);
    editing.empty = !l || l.x.trim() === '';
  });

  /* ---------- swipe a line left: pin or unpin it ---------- */

  /*
   * A finger moving clearly sideways to the left over a line drags it along a little, showing the pin; let go
   * past PIN_AT and the line is pinned (or unpinned). Up-and-down moves are left to scrolling, and a move to the
   * right is left to the page (the Pinned page). `dx` is how far it has gone left.
   */
  const PIN_AT = 64;
  let slide = $state<{ id: string; dx: number } | null>(null);
  let touch: { id: string; x: number; y: number; p: number; way: '' | 'side' | 'no' } | null = null;
  function slideDown(id: string, e: PointerEvent) {
    if (e.pointerType !== 'touch' || !e.isPrimary || whole || isGhost(id)) return;
    touch = { id, x: e.clientX, y: e.clientY, p: e.pointerId, way: '' };
  }
  function slideMove(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.p || touch.way === 'no') return;
    const dx = e.clientX - touch.x;
    const dy = e.clientY - touch.y;
    if (!touch.way) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      touch.way = dx < 0 && Math.abs(dx) > Math.abs(dy) * 2 ? 'side' : 'no';
      if (touch.way === 'no') return;
    }
    slide = { id: touch.id, dx: Math.max(0, Math.min(-dx, PIN_AT * 1.4)) };
  }
  function slideUp(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.p) return;
    const s = slide;
    touch = null;
    slide = null;
    if (!s || s.dx < PIN_AT) return;
    const l = page.find((x) => x.id === s.id);
    if (l && hasContent(l)) setPin(l.id, !l.pin);
  }
  function slideCancel() {
    touch = null;
    slide = null;
  }

    /* ---------- select all: the whole page ---------- */

  /*
   * Each line is its own text box, and a selection can't cross from one to the next. So "Select all" shows the
   * page as one editable block for as long as it's selected: a copy of the lines on screen (pictures too), with
   * everything in it selected, so the phone's own Cut, Copy, Paste and Share work on the whole page.
   * - Copy and Share copy the words, one line each.
   * - Typing, pasting, Cut or Delete replace the whole page (the words become lines again).
   * - Tapping somewhere (the selection goes) puts the caret back in that line, as normal.
   * Only this block's own element belongs to Svelte; its insides are a plain copy, so nothing the phone's
   * keyboard does to them can trip up the page.
   */
  let linesEl = $state<HTMLDivElement>();
  let allEl = $state<HTMLDivElement>();
  let whole = $state(false);

  const pageText = () =>
    page
      .filter((l) => l.x.trim() !== '')
      .map((l) => l.x)
      .join('\n');

  /** Select the whole page. False when there's nothing on it to select. */
  export async function selectWhole(): Promise<boolean> {
    if (whole) return true;
    if (!linesEl || !page.some(hasContent)) return false;
    const copy = linesEl.cloneNode(true) as HTMLElement;
    const live = Array.from(linesEl.querySelectorAll('textarea'));
    Array.from(copy.querySelectorAll('textarea')).forEach((ta, i) => {
      const id = ta.id.slice(3);
      if (isGhost(id)) {
        ta.closest('.line')?.remove();
        return;
      }
      const t = document.createElement('div');
      t.className = 'txt';
      t.dataset.id = id;
      t.textContent = live[i]?.value ?? '';
      ta.replaceWith(t);
    });
    for (const el of Array.from(copy.querySelectorAll('button, img, video, svg'))) {
      el.setAttribute('contenteditable', 'false');
      el.setAttribute('tabindex', '-1');
    }
    whole = true;
    await tick();
    if (!allEl) return false;
    allEl.replaceChildren(...Array.from(copy.childNodes));
    allEl.focus({ preventScroll: true });
    getSelection()?.selectAllChildren(allEl);
    return true;
  }

  /** Back to the lines: the caret goes into `at` (a line and where in it), or nowhere. */
  function leaveWhole(at?: { id: string; caret: number }) {
    if (!whole) return;
    whole = false;
    allEl?.replaceChildren();
    if (at && page.some((l) => l.id === at.id)) focusLine(at.id, at.caret);
  }

  /** The whole page becomes `text` (empty: the page is cleared), and the caret goes to its end. */
  function replaceWhole(text: string) {
    for (const l of page) removeLine(l.id);
    const parts = text.replace(/\s+$/, '').split(/\r\n|\r|\n/);
    let last = '';
    if (parts.join('') !== '') {
      last = addLine(day, { text: parts[0] });
      for (const p of parts.slice(1)) last = addLine(day, { after: last, text: p });
    }
    whole = false;
    allEl?.replaceChildren();
    if (last) focusLine(last);
    else typeAtEnd();
  }

  function wholeBeforeInput(e: InputEvent) {
    /* A keyboard still putting a word together can't be stopped: wholeInput takes what it typed. */
    if (e.inputType === 'insertCompositionText') return;
    e.preventDefault();
    const t = e.inputType;
    if (t.startsWith('delete')) replaceWhole('');
    else if (t === 'insertText' || t === 'insertReplacementText') replaceWhole(e.data ?? e.dataTransfer?.getData('text/plain') ?? '');
    else if (t === 'insertFromPaste' || t === 'insertFromDrop') replaceWhole(e.dataTransfer?.getData('text/plain') ?? '');
    else if (t === 'insertParagraph' || t === 'insertLineBreak') replaceWhole('');
  }
  function wholeInput() {
    if (whole && allEl) replaceWhole(allEl.innerText ?? '');
  }
  function wholeCopy(e: ClipboardEvent, cut: boolean) {
    e.preventDefault();
    e.clipboardData?.setData('text/plain', pageText());
    if (cut) replaceWhole('');
  }
  function wholePaste(e: ClipboardEvent) {
    e.preventDefault();
    replaceWhole(e.clipboardData?.getData('text/plain') ?? '');
  }
  function wholeKey(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') e.preventDefault();
    else if (e.key === 'Escape') leaveWhole();
    else if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const up = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
      const l = up ? page[0] : page[page.length - 1];
      leaveWhole(l ? { id: l.id, caret: up ? 0 : l.x.length } : undefined);
    }
  }

  /*
   * The PC's right-click menu has its own "Select all", which only knows the one text box. There's no event for
   * it, so: right after that menu opened on a line (no click or key since), the whole line becoming selected
   * means Select all was picked. Not on phones: holding a word opens the menu there too, and MainActivity.kt
   * already passes the phone's Select all on.
   */
  let menuAt = 0;
  function menuOpened() {
    if (!onPhone()) menuAt = Date.now();
  }
  function selected(e: Event) {
    const el = e.currentTarget as HTMLTextAreaElement;
    if (!menuAt || Date.now() - menuAt > 60_000) return;
    if (!el.value || el.selectionStart !== 0 || el.selectionEnd !== el.value.length) return;
    menuAt = 0;
    void selectWhole();
  }

  /* The selection went (a tap somewhere): back to the lines, with the caret where the tap was. */
  onMount(() => {
    const changed = () => {
      if (!whole || !allEl) return;
      const sel = getSelection();
      if (!sel || !sel.rangeCount) return leaveWhole();
      if (!sel.isCollapsed && allEl.contains(sel.anchorNode)) return;
      if (!allEl.contains(sel.anchorNode)) return leaveWhole();
      const node = sel.anchorNode;
      const el = (node instanceof Element ? node : node?.parentElement) ?? null;
      const txt = el?.closest('.txt') as HTMLElement | null;
      const id = txt?.dataset.id ?? (el?.closest('.line')?.querySelector('.txt') as HTMLElement | null)?.dataset.id ?? '';
      let caret = 0;
      if (txt && node) {
        const r = document.createRange();
        r.setStart(txt, 0);
        r.setEnd(node, sel.anchorOffset);
        caret = r.toString().length;
      }
      leaveWhole(id ? { id, caret } : undefined);
    };
    document.addEventListener('selectionchange', changed);

    /* Ctrl+A with no line being typed in (after a click beside the page, say): the page, not the whole window. */
    const key = (e: KeyboardEvent) => {
      menuAt = 0;
      if (whole || e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'a') return;
      const a = document.activeElement as HTMLElement | null;
      const free = !a || a === document.body || (!!linesEl?.closest('main')?.contains(a) && !a.matches('input, textarea, [contenteditable="true"]'));
      if (!free || !page.some(hasContent)) return;
      e.preventDefault();
      void selectWhole();
    };
    const pressed = () => (menuAt = 0);
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', pressed, true);
    /* "Select all" from the phone's text menu (MainActivity.kt): only for a line being typed in. */
    const w = window as unknown as { fuwaSelectAll?: () => boolean };
    w.fuwaSelectAll = () => {
      if (!document.activeElement?.id?.startsWith('ln-')) return false;
      void selectWhole();
      return true;
    };
    return () => {
      document.removeEventListener('selectionchange', changed);
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', pressed, true);
      delete w.fuwaSelectAll;
    };
  });

  /** Tapping the empty space below the lines: type at the end. */
  export function typeAtEnd() {
    if (whole) {
      whole = false;
      allEl?.replaceChildren();
    }
    const last = rows[rows.length - 1];
    if (last) focusLine(last.id);
  }

  /* Grow each textarea with its words (for WebViews without field-sizing). */
  function grow(el: HTMLTextAreaElement) {
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
    };
    fit();
    el.addEventListener('input', fit);
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return {
      destroy() {
        el.removeEventListener('input', fit);
        ro.disconnect();
      }
    };
  }
</script>

{#if whole}
  <!-- The page while all of it is selected (selectWhole). Its insides are a copy, put in by hand. -->
  <div
    bind:this={allEl}
    class="lines whole"
    role="textbox"
    aria-multiline="true"
    aria-label="The whole page, selected"
    tabindex="-1"
    contenteditable="true"
    spellcheck="false"
    onbeforeinput={wholeBeforeInput}
    oninput={wholeInput}
    oncopy={(e) => wholeCopy(e, false)}
    oncut={(e) => wholeCopy(e, true)}
    onpaste={wholePaste}
    onkeydown={wholeKey}
    onblur={() => setTimeout(() => document.activeElement !== allEl && leaveWhole(), 0)}
  ></div>
{/if}
<div class="lines" class:off={whole} bind:this={linesEl}>
  {#each rows as l (l.id)}
    {@const big = l.m.filter((m) => m.big)}
    {@const small = l.m.filter((m) => !m.big)}
    {@const sl = slide?.id === l.id ? slide.dx : 0}
    <div
      class="line"
      role="group"
      class:bare={big.length > 0 && !l.x}
      class:sliding={sl > 0}
      style:transform={sl ? `translateX(${-sl * 0.6}px)` : null}
      onpointerdown={(e) => slideDown(l.id, e)}
      onpointermove={slideMove}
      onpointerup={slideUp}
      onpointercancel={slideCancel}
    >
      {#if sl}
        <svg class="pinHint" class:ready={sl >= PIN_AT} viewBox="0 0 24 24" aria-hidden="true" style:opacity={Math.min(1, sl / PIN_AT)}
          ><path d="M12 17v5" /><path d="M9 10.8V6h6v4.8l2.6 2.2c.6.5.3 1.5-.5 1.5H6.9c-.8 0-1.1-1-.5-1.5z" /><path d="M8 3h8" /></svg
        >
      {/if}
      {#each big as m (m.key)}
        <Pic {m} onopen={() => onopen(l, m)} />
      {/each}
      <div class="words">
        <textarea
          id={'ln-' + l.id}
          rows="1"
          value={l.x}
          aria-label="Note"
          placeholder={rows.length === 1 && !l.m.length ? '…' : ''}
          spellcheck="true"
          autocapitalize="sentences"
          enterkeyhint="enter"
          oninput={(e) => typed(l.id, e)}
          onkeydown={(e) => keydown(l.id, e)}
          onbeforeinput={(e) => beforeinput(l.id, e)}
          onfocus={() => focused(l.id)}
          onblur={() => left(l.id)}
          oncontextmenu={menuOpened}
          onselect={selected}
          use:grow
        ></textarea>
        {#each small as m (m.key)}
          <Pic {m} onopen={() => onopen(l, m)} />
        {/each}
        {#if l.pin}
          <svg class="pinned" viewBox="0 0 24 24" role="img" aria-label="Pinned"><path d="M12 17v5" /><path d="M9 10.8V6h6v4.8l2.6 2.2c.6.5.3 1.5-.5 1.5H6.9c-.8 0-1.1-1-.5-1.5z" /><path d="M8 3h8" /></svg>
        {/if}
      </div>
    </div>
  {/each}
</div>

<style>
  .lines {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .line {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
    touch-action: pan-y;
    transition: transform 0.18s ease;
  }
  .line.sliding {
    transition: none;
  }
  /* The pin that shows beside a line being swiped left; filled once letting go would pin it. */
  .pinHint {
    position: absolute;
    right: -30px;
    top: 4px;
    width: 18px;
    height: 22px;
    fill: none;
    stroke: var(--mark);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .pinHint.ready path:nth-child(2) {
    fill: var(--mark);
  }
  /* A full-width picture with no words: its empty line stays out of sight until the caret goes into it. */
  .line.bare:not(:focus-within) .words {
    height: 0;
    margin-top: -10px;
    overflow: hidden;
  }
  .words {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  textarea {
    flex: 1;
    min-width: 0;
    display: block;
    border: 0;
    padding: 0;
    margin: 0;
    resize: none;
    overflow: hidden;
    background: transparent;
    font-family: var(--display);
    font-size: 19px;
    line-height: 1.45;
    color: var(--ink);
    caret-color: var(--accent);
    field-sizing: content;
    min-height: 1.45em;
  }
  textarea:focus {
    outline: none;
  }
  .lines.off {
    display: none;
  }
  .whole {
    outline: none;
    caret-color: transparent;
  }
  /* The words of each line in the selected page look just like the text boxes they stand in for. */
  .whole :global(.txt) {
    flex: 1;
    min-width: 0;
    min-height: 1.45em;
    font-family: var(--display);
    font-size: 19px;
    line-height: 1.45;
    color: var(--ink);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .pinned {
    align-self: flex-start;
    flex: none;
    width: 14px;
    height: 14px;
    margin-top: 7px;
    fill: var(--mark);
    stroke: var(--mark);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.7;
  }
  .lines :global(.pinned) {
    pointer-events: none;
  }
  textarea::placeholder {
    color: var(--ink-soft);
    opacity: 0.5;
  }
</style>
