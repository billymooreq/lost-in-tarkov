<script lang="ts">
  import { type Component, onMount, untrack } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { leave, mapRestore } from "./lib/api";
  import { app, followQuest, raid, settings } from "./lib/app.svelte";
  import { setLang } from "./lib/i18n.svelte";
  import { viewer } from "./lib/lightbox.svelte";
  import { menu } from "./lib/contextmenu.svelte";
  import { hideOnRelease } from "./lib/raid/raid.svelte";
  import { answer, loadBook, store, undo } from "./lib/quests/progress.svelte";
  import About from "./lib/About.svelte";
  import Common from "./lib/Common.svelte";
  import MapScreen from "./lib/MapScreen.svelte";
  import SettingsDialog from "./lib/Settings.svelte";
  import Overlay from "./lib/quests/Overlay.svelte";
  import TopBar from "./lib/TopBar.svelte";

  setLang(settings.lang);
  let dialog = $state<"about" | "settings" | "find" | null>(null);
  let screen = $state<MapScreen>();
  /** Раздел квестов, поиск и новая вкладка загружаются, когда их впервые открыли */
  let Quests = $state.raw<Component | null>(null);
  let Find = $state.raw<Component<{ onclose: () => void }> | null>(null);
  let NewTab = $state.raw<Component<{ onfind: () => void }> | null>(null);
  /** Карту один раз открыли: дальше она только прячется */
  let mapSeen = $state(false);
  $effect(() => {
    if (app.screen === "maps") mapSeen = true;
    else if (app.screen === "quests" && !untrack(() => Quests)) void Promise.all([import("./lib/quests/Quests.svelte"), loadBook()]).then(([module]) => (Quests = module.default));
    else if (app.screen === "new" && !untrack(() => NewTab)) void Promise.all([import("./lib/NewTab.svelte"), loadBook()]).then(([module]) => (NewTab = module.default));
  });
  onMount(() => {
    // Карта важнее: значки квестов появятся сразу после неё, а отдельное окно, если было, следом
    if (raid) void loadBook();
    else setTimeout(() => void loadBook().then(mapRestore).then((open) => open && app.restored()), 60);
  });
  async function openFind() {
    Find ??= (await Promise.all([import("./lib/Find.svelte"), loadBook()]))[0].default;
    dialog = "find";
  }

  /** Квест, который сейчас открыт или выбран в дереве: за ним идёт отдельная карта */
  const picked = $derived(app.screen === "quests" ? (app.quest ?? (app.tab === "tree" ? app.filter.chosen : null)) : null);
  $effect(() => {
    if (picked && app.mapApart) followQuest(picked);
  });

  // Сменили вид поверх игры: то, что было открыто сверху, к нему не относится
  $effect(() => {
    if (!app.bare) return;
    dialog = null;
    viewer.close();
    menu.close();
  });

  async function toggleFullscreen() {
    if (raid) return;
    const win = getCurrentWindow();
    await win.setFullscreen(!(await win.isFullscreen()));
  }

  /** Поверх страницы что-то открыто: клавиши страниц и вкладок ждут */
  const covered = $derived(!!dialog || !!viewer.shown || !!store.question);

  async function onKey(event: KeyboardEvent) {
    const typing = event.target instanceof HTMLInputElement && event.target.type !== "checkbox";
    const map = app.screen === "maps";
    const { ctrlKey: ctrl, shiftKey: shift, code } = event;
    const done = () => event.preventDefault();
    if (event.key === "F11") {
      done();
      void toggleFullscreen();
    } else if (viewer.shown && !event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      done();
      viewer.step(event.key === "ArrowLeft" ? -1 : 1);
    } else if (ctrl && !event.altKey && code === "KeyZ" && !typing) {
      done();
      if (!store.question) undo();
    } else if (app.bare && ctrl && (["KeyK", "KeyT", "KeyW", "Tab"].includes(code) || /^Digit/.test(code))) {
      // Поверх игры только карта: ни поиска, ни вкладок
      done();
    } else if (ctrl && !event.altKey && code === "KeyK") {
      done();
      if (dialog === "find") dialog = null;
      else if (!covered) void openFind();
    } else if (ctrl && !event.altKey && (["KeyT", "KeyW", "Tab"].includes(code) || /^Digit[1-9]$/.test(code))) {
      done();
      if (covered) return;
      if (code === "KeyT") shift ? app.reopen() : app.blank();
      else if (code === "KeyW") app.close([app.strip.active]);
      else if (code === "Tab") app.turn(shift ? -1 : 1);
      // Девятка, как в браузере, это последняя
      else app.frontAt(code === "Digit9" ? -1 : Number(code.slice(5)) - 1);
    } else if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      done();
      travel(event.key === "ArrowLeft" ? -1 : 1);
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      if (map && !covered && !app.overlay) {
        done();
        screen?.key(event.key);
      }
    } else if (event.key === "Escape") {
      if (menu.shown) menu.close();
      else if (viewer.shown) viewer.close();
      else if (store.question) answer(false);
      else if (dialog) dialog = null;
      else if (app.overlay) app.closeOverlay();
      else if (map && (app.bare ? screen?.closeCard() : screen?.key("Escape"))) return;
      else if (app.screen === "quests" && app.quest) app.canBack ? app.back() : app.closeQuest();
      else if (raid) hideOnRelease();
      else if (await getCurrentWindow().isFullscreen()) void toggleFullscreen();
    }
  }

  /** Назад и вперёд. Открытое поверх экрана сначала закрывается */
  function travel(by: -1 | 1) {
    if (store.question) return;
    if (viewer.shown || dialog) {
      viewer.close();
      dialog = null;
    } else if (by < 0) app.back();
    else app.forward();
  }
  /** Боковые кнопки мыши */
  function onSide(event: MouseEvent) {
    if (event.button !== 3 && event.button !== 4) return;
    event.preventDefault();
    if (event.type === "mouseup") travel(event.button === 3 ? -1 : 1);
  }
</script>

<svelte:window onkeydown={onKey} onmousedown={onSide} onmouseup={onSide} />

<div class={["shell", app.bare && "bare"]}>
  {#if !app.bare}<TopBar ontravel={travel} onfind={openFind} onsettings={() => (dialog = dialog === "settings" ? null : "settings")} />{/if}
  <main>
    {#if mapSeen}<div class="screen" hidden={app.screen !== "maps"}><MapScreen bind:this={screen} onfullscreen={toggleFullscreen} /></div>{/if}
    {#if app.screen === "quests"}
      {#if Quests}<Quests />{:else}<div class="screen loading"></div>{/if}
    {:else if app.screen === "new"}
      {#if NewTab}<NewTab onfind={openFind} />{:else}<div class="screen loading"></div>{/if}
    {/if}

    {#if app.overlay}{#key app.overlay}<Overlay overlay={app.overlay} />{/key}{/if}
    {#if dialog === "about"}
      <About onclose={() => (dialog = null)} />
    {:else if dialog === "settings"}
      <SettingsDialog onclose={() => (dialog = null)} onabout={() => (dialog = "about")} />
    {:else if dialog === "find" && Find}
      <Find onclose={() => (dialog = null)} />
    {/if}
    <Common onclosing={raid ? undefined : leave} />
  </main>
</div>

<style>
  .shell {
    height: 100%;
    display: grid;
    grid-template-rows: 40px minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
  }
  .bare {
    grid-template-rows: minmax(0, 1fr);
  }
  main {
    position: relative;
    min-width: 0;
    overflow: hidden;
  }
  .screen {
    position: absolute;
    inset: 0;
  }
  .screen[hidden] {
    display: none;
  }
  .loading {
    background: var(--bg);
  }
</style>
