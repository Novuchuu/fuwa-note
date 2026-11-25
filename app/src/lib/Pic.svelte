<script lang="ts">
  /*
   * A photo or video on a line: full width when it was added on an empty line, a small square at the end of the
   * line otherwise. Tapping it opens it full screen (Viewer.svelte).
   */
  import type { Media } from './types';
  import { urlOf, clipLength } from './media.svelte';

  let { m, onopen }: { m: Media; onopen: () => void } = $props();

  const video = $derived(m.kind.startsWith('video/'));
  const src = $derived(video ? (m.poster ? urlOf(m.poster, 'image/webp') : '') : urlOf(m.key, m.kind));
  /* Full width keeps the picture's shape, but never taller than most of the screen. */
  const ratio = $derived(m.w && m.h ? `${m.w} / ${m.h}` : '4 / 3');
</script>

<button
  type="button"
  class="pic"
  class:big={m.big}
  style:aspect-ratio={m.big ? ratio : undefined}
  aria-label={video ? `Video, ${clipLength(m.dur)}` : 'Photo'}
  onpointerdown={(e) => e.preventDefault()}
  onclick={onopen}
>
  {#if src}<img {src} alt="" draggable="false" />{/if}
  {#if video}
    <span class="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg></span>
    {#if m.dur}<span class="len" aria-hidden="true">{clipLength(m.dur)}</span>{/if}
  {/if}
</button>

<style>
  .pic {
    all: unset;
    position: relative;
    flex: none;
    width: 52px;
    height: 52px;
    border-radius: 12px;
    overflow: hidden;
    background: var(--tile);
    cursor: pointer;
  }
  .pic.big {
    display: block;
    width: 100%;
    height: auto;
    max-height: 62vh;
    border-radius: 16px;
  }
  .pic:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .play {
    position: absolute;
    inset: 0;
    margin: auto;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #ffffffe0;
    display: grid;
    place-items: center;
  }
  .play svg {
    width: 10px;
    height: 10px;
    fill: #2c2b36;
  }
  .big .play {
    width: 48px;
    height: 48px;
  }
  .big .play svg {
    width: 18px;
    height: 18px;
  }
  .len {
    position: absolute;
    right: 6px;
    bottom: 6px;
    padding: 1px 6px;
    border-radius: 6px;
    background: #000000a0;
    color: #fff;
    font-size: 11px;
    line-height: 1.5;
  }
  .pic:not(.big) .len {
    display: none;
  }
</style>
