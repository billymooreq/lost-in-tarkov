<script lang="ts">
  // Отдельное окно карты: тонкая полоса и карта. Всё общее с основным окном приходит из одного места
  import { onMount } from "svelte";
  import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
  import { mapPin, mapReturn } from "./lib/api";
  import { app, flush, setFollower, settings } from "./lib/app.svelte";
  import { pick, setLang, t } from "./lib/i18n.svelte";
  import { viewer } from "./lib/lightbox.svelte";
  import { menu } from "./lib/contextmenu.svelte";
  import { placesLeft, placesOn, tasksOf } from "./lib/quests/book";
  import Icon from "./lib/quests/Icon.svelte";
  import { answer, loadBook, store, undo } from "./lib/quests/progress.svelte";
  import Common from "./lib/Common.svelte";
  import MapScreen from "./lib/MapScreen.svelte";
  import WindowButtons from "./lib/WindowButtons.svelte";

  let { pinned: before }: { pinned: boolean } = $props();
  setLang(settings.lang);
  const win = getCurrentWebviewWindow();
  let screen = $state<MapScreen>();
  // svelte-ignore state_referenced_locally
  let pinned = $state(before);
  const map = $derived(app.mapOf(app.map ?? "") ?? app.catalog[0]);

  /** Квест, открытый в основном окне. Мест нет: карта не двигается */
  let latest: string | null = null;
  /** Квест пришёл раньше, чем прочитаны квесты */
  let owed = false;
  function follow(id: string, move = true) {
    latest = id;
    if (!store.book) owed = move;
    if (!move) return;
    const quest = store.book?.byId.get(id);
    if (!settings.follow || !quest) return;
    const maps = [map.id, ...new Set(tasksOf(quest).flatMap((goal) => goal.places ?? []).map((place) => place.m))];
    // Сперва места текущего этапа на любой карте, потом остальные
    for (const on of [placesLeft, placesOn]) {
      const target = maps.find((m) => app.mapOf(m) && on(store.progress, quest, m).length);
      if (target) return app.follow({ map: target, places: on(store.progress, quest, target), quest: id });
    }
  }
  setFollower(follow);
  onMount(() => void loadBook().then(() => owed && latest && follow(latest)));

  function onBar(event: MouseEvent) {
    if (event.button || (event.target as Element).closest("button")) return;
    if (event.detail === 2) void win.toggleMaximize();
    else void win.startDragging();
  }
  async function toggleFullscreen() {
    await win.setFullscreen(!(await win.isFullscreen()));
  }
  async function onKey(event: KeyboardEvent) {
    const travel = event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight");
    if (event.key === "F11") void toggleFullscreen();
    else if (viewer.shown && !event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) viewer.step(event.key === "ArrowLeft" ? -1 : 1);
    else if (event.ctrlKey && event.code === "KeyZ") store.question || undo();
    else if (travel) event.key === "ArrowLeft" ? app.back() : app.forward();
    else if (event.key === "PageUp" || event.key === "PageDown") viewer.shown || store.question || screen?.key(event.key);
    else if (event.key === "Escape") {
      if (menu.shown) menu.close();
      else if (viewer.shown) viewer.close();
      else if (store.question) answer(false);
      else if (!screen?.key("Escape") && (await win.isFullscreen())) void toggleFullscreen();
    } else return;
    event.preventDefault();
  }
  const onSide = (event: MouseEvent) => {
    if (event.button !== 3 && event.button !== 4) return;
    event.preventDefault();
    if (event.type === "mouseup") event.button === 3 ? app.back() : app.forward();
  };
  $effect(() => {
    document.title = `${pick(map.name)}: Lost in Tarkov`;
    void win.setTitle(document.title);
  });
</script>

<svelte:window onkeydown={onKey} onmousedown={onSide} onmouseup={onSide} />

<div class="shell">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="bar" onmousedown={onBar}>
    <strong>{pick(map.name)}</strong>
    <button class="follow" role="switch" aria-checked={settings.follow} title={t("map.followHint")} onclick={() => ((settings.follow = !settings.follow), latest && follow(latest))}><i></i><span>{t("map.follow")}</span></button>
    <div class="space"></div>
    <button class="tool" aria-pressed={pinned} title={t("map.pin")} aria-label={t("map.pin")} onclick={() => void mapPin((pinned = !pinned))}><Icon name="pin" size={17} width={1.6} /></button>
    <button class="tool" title={t("map.return")} aria-label={t("map.return")} onclick={() => void flush().then(mapReturn)}><Icon name="into" size={17} width={1.6} /></button>
    <WindowButtons />
  </div>
  <main>
    <MapScreen bind:this={screen} onfullscreen={toggleFullscreen} />
    <Common />
  </main>
</div>

<style>
  .shell {
    height: 100%;
    display: grid;
    grid-template-rows: 40px minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding-left: 14px;
    background: #191919;
    user-select: none;
  }
  strong {
    min-width: 0;
    overflow: hidden;
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .follow {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 30px;
    margin-left: 8px;
    padding: 0 10px;
    border-radius: 7px;
    font-size: 13.5px;
    color: #a4a4a4;
    transition: background-color 0.13s;
  }
  .follow span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .follow i {
    flex: none;
    position: relative;
    width: 28px;
    height: 16px;
    border-radius: 8px;
    background: #4a4a4a;
    transition: background-color 0.13s;
  }
  .follow i::after {
    content: "";
    position: absolute;
    left: 2px;
    top: 2px;
    width: 12px;
    height: 12px;
    border-radius: 6px;
    background: #ddd;
    transition: translate 0.13s;
  }
  .follow[aria-checked="true"] i {
    background: var(--green-deep);
  }
  .follow[aria-checked="true"] i::after {
    translate: 12px 0;
  }
  .follow:hover,
  .tool:hover {
    color: #e6e6e6;
    background: #ffffff0d;
  }
  .tool {
    flex: none;
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 7px;
    color: #a4a4a4;
    transition: background-color 0.13s;
  }
  .tool[aria-pressed="true"] {
    color: #f2f2f2;
    background: #ffffff1c;
  }
  .space {
    flex: 1 0 8px;
    height: 100%;
  }
  main {
    position: relative;
    min-width: 0;
    overflow: hidden;
  }
</style>
