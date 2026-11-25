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
   */
  import { tick } from 'svelte';
  import type { Line, Media } from './types';
  import { S, linesOn, hasContent, addLine, setText, splitLine, joinUp, removeLine, newId } from './store.svelte';
  import Pic from './Pic.svelte';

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
    if (e.key === 'Enter' && !e.shiftKey) {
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

  /** Tapping the empty space below the lines: type at the end. */
  export function typeAtEnd() {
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

<div class="lines">
  {#each rows as l (l.id)}
    {@const big = l.m.filter((m) => m.big)}
    {@const small = l.m.filter((m) => !m.big)}
    <div class="line" class:bare={big.length > 0 && !l.x}>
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
          use:grow
        ></textarea>
        {#each small as m (m.key)}
          <Pic {m} onopen={() => onopen(l, m)} />
        {/each}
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
    display: flex;
    flex-direction: column;
    gap: 10px;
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
  textarea::placeholder {
    color: var(--ink-soft);
    opacity: 0.5;
  }
</style>
