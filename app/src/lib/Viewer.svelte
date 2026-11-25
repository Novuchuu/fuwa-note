<script lang="ts">
  /*
   * A photo or video, full screen. Swipe down, tap ✕ or use the back gesture to close. "Remove" takes it off its
   * line after asking first.
   */
  import { onMount } from 'svelte';
  import type { Media } from './types';
  import { urlOf } from './media.svelte';
  import { removeMedia } from './store.svelte';
  import { opened } from './back.svelte';

  let { lineId, m, onclose }: { lineId: string; m: Media; onclose: () => void } = $props();

  const video = $derived(m.kind.startsWith('video/'));
  const src = $derived(urlOf(m.key, m.kind));
  const poster = $derived(m.poster ? urlOf(m.poster, 'image/webp') : '');
  let asking = $state(false);

  let release: () => void = () => {};
  onMount(() => {
    release = opened(onclose);
  });
  function close() {
    release();
    onclose();
  }

  function remove() {
    removeMedia(lineId, m.key);
    close();
  }

  /* Swipe down to close. */
  let startY = 0;
  let drag = $state(0);
  let dragging = false;
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button, video')) return;
    dragging = true;
    startY = e.clientY;
  }
  function move(e: PointerEvent) {
    if (dragging) drag = Math.max(0, e.clientY - startY);
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    if (drag > 120) close();
    else drag = 0;
  }
</script>

<div
  class="viewer"
  role="dialog"
  aria-modal="true"
  aria-label={video ? 'Video' : 'Photo'}
  tabindex="-1"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onkeydown={(e) => e.key === 'Escape' && close()}
  style:--drag="{drag}px"
  style:opacity={1 - drag / 600}
>
  <div class="top">
    <button type="button" class="icon" aria-label="Close" onclick={close}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
    <button type="button" class="rm" onclick={() => (asking = true)}>Remove</button>
  </div>
  <div class="stage">
    {#if video}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video src={src || undefined} poster={poster || undefined} controls autoplay playsinline></video>
    {:else if src}
      <img {src} alt="" draggable="false" />
    {/if}
  </div>
</div>

{#if asking}
  <div class="ask">
    <div class="box" role="alertdialog" aria-label="Remove">
      <p>Remove this {video ? 'video' : 'photo'} from the note?</p>
      <div class="row">
        <button type="button" class="btn" onclick={() => (asking = false)}>Keep</button>
        <button type="button" class="btn go" onclick={remove}>Remove</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .viewer {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: #000;
    display: flex;
    flex-direction: column;
    touch-action: none;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: calc(6px + env(safe-area-inset-top, 0px)) 10px 6px;
  }
  .icon {
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: #fff;
    display: grid;
    place-items: center;
  }
  .icon svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
  }
  .rm {
    height: 40px;
    padding: 0 16px;
    border: 0;
    border-radius: 999px;
    background: #ffffff22;
    color: #fff;
    font-family: var(--body);
    font-size: 14px;
    font-weight: 700;
  }
  .stage {
    flex: 1;
    min-height: 0;
    display: grid;
    place-items: center;
    padding-bottom: env(safe-area-inset-bottom, 0px);
    transform: translateY(var(--drag));
  }
  img,
  video {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
  }
</style>
