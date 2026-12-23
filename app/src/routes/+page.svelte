<script lang="ts">
  /*
   * Fuwa Note: one page. The ✿ and the date at the top, today's notes under them. Hold the ✿ for past days
   * (and ⚙ Settings from there). A new page starts at midnight. Swipe right for the Pinned page (Pins.svelte).
   */
  import { onMount } from 'svelte';
  import '../app.css';
  import type { Line, Media } from '$lib/types';
  import { S, storage, openStorage, saveNow, save, addLine } from '$lib/store.svelte';
  import { longDay } from '$lib/days';
  import { clock, startClock } from '$lib/clock.svelte';
  import { applyLook } from '$lib/look.svelte';
  import { clearUnused, fromFile } from '$lib/media.svelte';
  import { appDrawn, syncReadLink, syncPair, takePairLink, onPhone, updateInfo, updateStart, takeWidgetAsk, widgetPhoto, showKeyboard } from '$lib/native';
  import { startWidgets, pushWidgets } from '$lib/widgets';
  import { refreshNoteHubToday, startNoteHub } from '$lib/hubRun';
  import { sync, startAutoSync, startSyncHost, answerPair, refreshPeers, syncWith, newestElsewhere, olderElsewhere, updateFromPc } from '$lib/syncRun.svelte';
  import Flower from '$lib/Flower.svelte';
  import Lines from '$lib/Lines.svelte';
  import MediaBar from '$lib/MediaBar.svelte';
  import Menu from '$lib/Menu.svelte';
  import Pins from '$lib/Pins.svelte';
  import { swipe } from '$lib/swipe';
  import { tick, untrack } from 'svelte';
  import Viewer from '$lib/Viewer.svelte';
  import WhatsNew from '$lib/WhatsNew.svelte';
  import { NEWS_VERSION } from '$lib/whatsNew';
  import Onboarding from '$lib/Onboarding.svelte';
  import { needsOnboarding, shouldAutoMarkNews } from '$lib/onboarding';

  /** The page on screen: '' is today (and follows it past midnight). */
  let picked = $state('');
  const day = $derived(picked && picked !== clock.today ? picked : clock.today);
  const past = $derived(day !== clock.today);

  let menu = $state(false);

  /* The Pinned page: swipe right (Alt+← on the PC). Picking a line there opens its day, scrolled to it. */
  let pins = $state(false);
  function openPins() {
    if (menu || view || pins) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    pins = true;
  }
  async function fromPin(d: string, id: string) {
    pins = false;
    picked = d === clock.today ? '' : d;
    await tick();
    const line = document.getElementById('ln-' + id)?.closest('.line') as HTMLElement | null;
    if (!line) return;
    line.scrollIntoView({ block: 'center' });
    line.classList.remove('flash');
    void line.offsetWidth;
    line.classList.add('flash');
    setTimeout(() => line.classList.remove('flash'), 1600);
  }
  /*
   * A home-screen widget was tapped (NoteWidgets.kt): open today or the Pinned page, start a new line with the
   * keyboard up ("Write"), or put the photo its camera button took on a new line of today's page, big.
   */
  async function fromWidget() {
    if (!storage.ready) return;
    const ask = takeWidgetAsk();
    if (!ask) return;
    menu = false;
    view = null;
    picked = '';
    if (ask === 'pins') {
      if (!pins) openPins();
      return;
    }
    pins = false;
    await tick();
    if (ask === 'write') {
      lines?.typeAtEnd();
      showKeyboard();
    } else if (ask === 'photo') {
      const file = widgetPhoto();
      if (!file) return;
      try {
        const id = addLine(clock.today, { media: [await fromFile(file, true)] });
        await tick();
        document.getElementById('ln-' + id)?.closest('.line')?.scrollIntoView({ block: 'center' });
      } catch {
        /* not enough room for it: the camera app keeps its own copy only if it chose to */
      }
    }
  }

  /* A new day: widgets and the desktop hub summary follow `clock.today`. */
  $effect(() => {
    if (!storage.ready) return;
    pushWidgets(clock.today);
    refreshNoteHubToday();
  });

  function pageKey(e: KeyboardEvent) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      openPins();
    }
  }
  let newsClosed = $state(false);

  /*
   * Versions across paired devices, the same as Fuwa Focus (each sync passes along the newest version heard of
   * anywhere). A newer one: "Update" / "Later" (Later waits for an even newer one, or, when they can't sync until
   * this device updates, for the next time the app opens). An older one elsewhere: "OK".
   */
  const offer = $derived(newestElsewhere());
  const older = $derived(olderElsewhere());
  let later = $state(false);
  const showNewer = $derived(!!offer && !later && (offer.must || S.updLater !== offer.version));
  const showOlder = $derived(!!older && S.oldOk !== older.name + '|' + older.version);
  function laterNewer() {
    if (!offer) return;
    if (offer.must) later = true;
    else {
      S.updLater = offer.version;
      save();
    }
  }
  function okOlder() {
    if (!older) return;
    S.oldOk = older.name + '|' + older.version;
    save();
  }
  /* The PC with the project folder updates itself from it (Settings → Updates does the same). */
  let canUpdate = $state(false);
  $effect(() => {
    if (offer && !onPhone()) updateInfo().then((u) => (canUpdate = !!u));
  });
  async function updateNow() {
    await saveNow();
    if (!(await updateStart())) canUpdate = false;
  }
  /* A fresh install has nothing new to hear about: only after onboarding (not while waiting to sync). */
  $effect.pre(() => {
    if (storage.ready && shouldAutoMarkNews(S)) {
      S.news = NEWS_VERSION;
      save();
    }
  });
  let view = $state<{ line: string; m: Media } | null>(null);
  let lines = $state<ReturnType<typeof Lines>>();

  $effect(() => applyLook());

  const startNoteServices = $derived.by(() => storage.ready && S.onboarded);
  let noteServices = false;
  $effect(() => {
    if (!startNoteServices || noteServices) return;
    noteServices = true;
    const stopAll = untrack(() => {
      clearUnused();
      const stopAuto = startAutoSync();
      const stopW = startWidgets(() => clock.today);
      const stopHub = startNoteHub();
      fromWidget();
      return () => {
        stopAuto();
        stopW();
        stopHub();
      };
    });
    return () => {
      noteServices = false;
      stopAll();
    };
  });

  /* Phone: a pairing link the camera opened the app with. */
  let link = $state<{ link: string; name: string } | null>(null);
  let linkMsg = $state('');
  let linking = $state(false);
  async function checkLink() {
    const l = takePairLink();
    if (!l) return;
    const info = await syncReadLink(l);
    if (info) link = { link: l, name: info.name };
  }
  async function pairFromLink() {
    if (!link) return;
    linking = true;
    linkMsg = '';
    try {
      const p = await syncPair({ link: link.link });
      link = null;
      await refreshPeers();
      await syncWith(p.id).catch(() => {});
    } catch (e) {
      linkMsg = (e as Error).message;
    } finally {
      linking = false;
    }
  }

  onMount(() => {
    const stops: (() => void)[] = [];
    let gone = false;
    (async () => {
      await openStorage();
      if (gone) return;
      stops.push(startClock());
      requestAnimationFrame(() => appDrawn());
      (window as unknown as { fuwaWidgetAsk?: () => void }).fuwaWidgetAsk = () => void fromWidget();
      stops.push(() => delete (window as unknown as { fuwaWidgetAsk?: () => void }).fuwaWidgetAsk);
      fromWidget();
      const host = await startSyncHost();
      if (gone) host();
      else stops.push(host);
      checkLink();
    })();
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      checkLink();
      fromWidget();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      stops.forEach((f) => f());
      document.removeEventListener('visibilitychange', back);
      saveNow();
    };
  });

  function open(line: Line, m: Media) {
    (document.activeElement as HTMLElement | null)?.blur?.();
    view = { line: line.id, m };
  }
</script>

<svelte:window onkeydown={pageKey} />

{#if storage.ready && needsOnboarding(S)}
  <Onboarding />
{:else if storage.ready}
  <main class="page" inert={pins} use:swipe={{ right: openPins }}>
    <header>
      <Flower onhold={() => (menu = true)} />
      <span class="date">{longDay(day)}</span>
      {#if past}
        <button type="button" class="today" onclick={() => (picked = '')}>back to today</button>
      {/if}
    </header>

    {#if offer && showNewer}
      {@const upd = offer.from && sync.update?.id === offer.from.id ? sync.update : null}
      <div class="newer" role="status">
        <b>{offer.by} has a newer version {offer.version}</b>
        {#if upd?.step === 'copying'}<small>Getting it{upd.total ? ` · ${Math.round((upd.got / upd.total) * 100)}%` : '…'}</small>
        {:else if upd?.msg}<small>{upd.msg}</small>{/if}
        <div class="row">
          {#if onPhone() && offer.from}
            <button type="button" class="btn go" disabled={!!sync.busy || upd?.step === 'copying'} onclick={() => offer.from && updateFromPc(offer.from.id)}>Update</button>
          {:else if !onPhone() && canUpdate}
            <button type="button" class="btn go" onclick={updateNow}>Update</button>
          {/if}
          <button type="button" class="btn" onclick={laterNewer}>Later</button>
        </div>
      </div>
    {:else if older && showOlder}
      <div class="newer" role="status">
        <b>{older.name} has an older version {older.version}</b>
        <div class="row"><button type="button" class="btn" onclick={okOlder}>OK</button></div>
      </div>
    {/if}

    <Lines bind:this={lines} {day} onopen={open} />

    <button type="button" class="below" aria-label="Write at the end" tabindex="-1" onclick={() => lines?.typeAtEnd()}></button>
  </main>

  <MediaBar />

  {#if storage.failed}
    <p class="saveTrouble" role="alert">Couldn't save. Free up some space on this device; nothing is lost while the app stays open.</p>
  {/if}

  {#if menu}
    <Menu
      viewing={day}
      onpick={(d) => {
        picked = d === clock.today ? '' : d;
        menu = false;
      }}
      onclose={() => (menu = false)}
    />
  {/if}

  {#if pins}
    <Pins onpick={fromPin} onclose={() => (pins = false)} />
  {/if}

  {#if view}
    {@const v = view}
    {@const still = S.lines.find((l) => l.id === v.line && !l.gone)?.m.find((x) => x.key === v.m.key)}
    {#if still}
      <Viewer lineId={v.line} m={still} onclose={() => (view = null)} />
    {/if}
  {/if}

  <!-- "What's new" once after an update. A fresh install (nothing written yet) skips it. -->
  {#if S.news !== NEWS_VERSION && !newsClosed && !link && !sync.ask}
    <WhatsNew onclose={() => (newsClosed = true)} />
  {/if}

  {#if sync.ask}
    <div class="ask">
      <div class="box" role="alertdialog" aria-label="Pair">
        <p>Pair with {sync.ask.name}?</p>
        <div class="row">
          <button type="button" class="btn" onclick={() => answerPair(false)}>No</button>
          <button type="button" class="btn go" onclick={() => answerPair(true)}>Pair</button>
        </div>
      </div>
    </div>
  {/if}

  {#if link}
    <div class="ask">
      <div class="box" role="alertdialog" aria-label="Pair">
        <p>Pair with {link.name}?</p>
        {#if linkMsg}<p class="sub">{linkMsg}</p>{/if}
        <div class="row">
          <button type="button" class="btn" onclick={() => (link = null)}>Cancel</button>
          <button type="button" class="btn go" onclick={pairFromLink} disabled={linking}>{linking ? 'Pairing…' : 'Pair'}</button>
        </div>
      </div>
    </div>
  {/if}
{/if}

<style>
  .newer {
    display: grid;
    gap: 6px;
    margin: -14px 0 22px;
    padding: 12px 14px;
    border-radius: 16px;
    background: var(--card);
    font-size: 14px;
  }
  .newer small {
    color: var(--ink-soft);
  }
  .newer .row {
    display: flex;
    gap: 8px;
  }
  .page {
    touch-action: pan-y;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    max-width: 640px;
    margin: 0 auto;
    padding: calc(16px + env(safe-area-inset-top, 0px)) max(32px, env(safe-area-inset-right, 0px)) 0 max(32px, env(safe-area-inset-left, 0px));
  }
  header {
    align-self: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-top: 20px;
    margin-bottom: 30px;
  }
  .date {
    min-height: 28px;
    display: flex;
    align-items: center;
    font-family: var(--display);
    font-size: 14px;
    color: var(--ink-soft);
  }
  .today {
    margin-top: 4px;
    min-height: 32px;
    padding: 4px 14px;
    border: 0;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent-ink);
    font-family: var(--body);
    font-size: 12px;
    font-weight: 700;
  }
  .below {
    all: unset;
    flex: 1;
    min-height: 40vh;
    cursor: text;
  }
  .saveTrouble {
    position: fixed;
    top: env(safe-area-inset-top, 0px);
    left: 12px;
    right: 12px;
    margin: 8px 0 0;
    padding: 10px 14px;
    border-radius: 12px;
    background: #f6dcc2;
    color: #4a2b20;
    font-family: var(--body);
    font-size: 13px;
    z-index: 30;
  }
</style>
