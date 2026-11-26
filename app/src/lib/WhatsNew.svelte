<script lang="ts">
  import { onMount } from 'svelte';
  import { fade, scale } from 'svelte/transition';
  import { S, save } from './store.svelte';
  import { opened } from './back.svelte';
  import { NEWS } from './whatsNew';

  /*
   * "What's new": the same card as Fuwa Focus's, with the flower where Fuwa Focus has its companion. One change per
   * card, dots, Skip / Next. Shown once per device after an update (+page.svelte decides when); closing it in any
   * way marks it seen.
   */
  let { onclose }: { onclose: () => void } = $props();
  const items = NEWS[0].items;
  let i = $state(0);
  const item = $derived(items[i]);
  const last = $derived(i === items.length - 1);
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  let done = () => {};
  /* The phone's back gesture closes it too. */
  onMount(() => {
    done = opened(() => close(false));
  });

  function close(fromButton = true) {
    S.news = NEWS[0].v;
    save();
    if (fromButton) done();
    onclose();
  }
  function next() {
    if (last) close();
    else i++;
  }
  function onkey(e: KeyboardEvent) {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft' && i > 0) i--;
  }
</script>

<svelte:window onkeydown={onkey} />

<div class="dim" transition:fade={{ duration: reduce ? 0 : 160 }}></div>
<div class="wn" role="dialog" aria-modal="true" aria-labelledby="wnTitle" transition:scale={{ duration: reduce ? 0 : 180, start: 0.96 }}>
  <span class="kicker">New in {NEWS[0].v} · {i + 1} of {items.length}</span>
  <div class="pic">
    <span class="flower" aria-hidden="true">✿</span>
    <span class="badge" aria-hidden="true">{item.icon}</span>
  </div>
  {#key i}
    <div class="body" in:fade={{ duration: reduce ? 0 : 140 }}>
      <h2 id="wnTitle">{item.title}</h2>
      <p>{item.text}</p>
    </div>
  {/key}
  <div class="dots" aria-hidden="true">
    {#each items as _, k (k)}<i class:on={k === i}></i>{/each}
  </div>
  <div class="row">
    {#if last}
      <button type="button" class="btn go grow" onclick={() => close()}>Lovely!</button>
    {:else}
      <button type="button" class="btn grow" onclick={() => close()}>Skip</button>
      <button type="button" class="btn go grow" onclick={next}>Next</button>
    {/if}
  </div>
</div>

<style>
  .dim { position: fixed; inset: 0; z-index: 60; background: var(--dim); }
  .wn {
    position: fixed; left: 50%; top: 50%; z-index: 61; transform: translate(-50%, -50%);
    width: min(342px, calc(100vw - 48px)); box-sizing: border-box;
    display: grid; justify-items: center; gap: 12px; padding: 22px; border-radius: 26px;
    background: var(--sheet); color: var(--ink); text-align: center; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.22);
  }
  .kicker { font-size: 0.78rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-soft); }
  .pic { position: relative; }
  .flower {
    width: 110px; height: 110px; border-radius: 50%; background: var(--accent-soft); color: var(--accent);
    display: flex; align-items: center; justify-content: center; font-size: 56px; line-height: 1;
  }
  .badge {
    position: absolute; right: -6px; bottom: -2px; width: 44px; height: 44px; border-radius: 14px;
    background: var(--sheet); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
    display: flex; align-items: center; justify-content: center; font-size: 1.35rem;
  }
  .body { display: grid; gap: 6px; min-height: 5.5em; align-content: start; }
  h2 { margin: 0; font-family: var(--display); font-weight: 500; font-size: 1.35rem; }
  p { margin: 0; font-size: 0.92rem; color: var(--ink-soft); }
  .dots { display: flex; gap: 6px; }
  .dots i { width: 8px; height: 8px; border-radius: 9px; background: var(--rule); transition: width 0.2s, background 0.2s; }
  .dots i.on { width: 18px; background: var(--accent); }
  .row { display: flex; gap: 10px; width: 100%; }
  .grow { flex: 1; }
</style>
