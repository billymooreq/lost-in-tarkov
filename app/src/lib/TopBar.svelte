<script lang="ts">
  // Верхняя полоса вместо заголовка окна: переходы, поиск, разделы, вкладки, кнопки окна
  import { flip } from "svelte/animate";
  import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
  import { app, raid, settings } from "./app.svelte";
  import { t } from "./i18n.svelte";
  import { menu } from "./contextmenu.svelte";
  import { pageOf } from "./pages";
  import PageIcon from "./PageIcon.svelte";
  import { labelOf } from "./raid/hotkeys";
  import { raidMode, toggleRaid } from "./raid/raid.svelte";
  import { stateOf } from "./quests/book";
  import Icon from "./quests/Icon.svelte";
  import { store } from "./quests/progress.svelte";
  import StateMark from "./StateMark.svelte";
  import type { Tab } from "./tabs";
  import WindowButtons from "./WindowButtons.svelte";

  let { ontravel, onfind, onsettings }: { ontravel: (by: -1 | 1) => void; onfind: () => void; onsettings: () => void } = $props();
  const win = getCurrentWebviewWindow();
  const busy = $derived(store.book ? Object.values(store.progress.quests).filter((mark) => mark === "active").length : 0);
  const stateFor = (tab: Tab) => {
    const { quest } = pageOf(tab.view);
    return quest && stateOf(store.book!, store.progress, quest);
  };

  /** За пустое место окно двигают, двойной щелчок разворачивает */
  function onBar(event: MouseEvent) {
    if (event.button || raid || (event.target as Element).closest("button, [role=tab]")) return;
    if (event.detail === 2) void win.toggleMaximize();
    else void win.startDragging();
  }

  const keysNote = $derived(t("raid.note", { map: labelOf(settings.raidMap), app: labelOf(settings.raidApp) }));

  // ---------- Вкладки ----------
  let strip: HTMLElement;
  const GAP = 2;
  /** Ниже полосы вкладка карты превращается в окно */
  const OUT = 34;
  let drag = $state.raw<{ id: number; grab: number; x0: number; y0: number; moved: boolean; shift: number; out: boolean; x: number; y: number; name: string } | null>(null);
  let dragged = false;

  function down(event: PointerEvent, tab: Tab) {
    dragged = false;
    if (event.button || (event.target as Element).closest(".x")) return;
    const { left } = (event.currentTarget as Element).getBoundingClientRect();
    drag = { id: tab.id, grab: event.clientX - left, x0: event.clientX, y0: event.clientY, moved: false, shift: 0, out: false, x: event.clientX, y: event.clientY, name: pageOf(tab.view).name };
  }
  function move(event: PointerEvent) {
    if (!drag) return;
    const { clientX: x, clientY: y } = event;
    if (!(event.buttons & 1)) return drop();
    if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) < 6) return;
    const box = strip.getBoundingClientRect();
    const wide = strip.querySelector<HTMLElement>("[role=tab]")!.offsetWidth + GAP;
    const count = app.strip.tabs.length;
    const left = Math.max(0, Math.min((count - 1) * wide, x - drag.grab - box.left + strip.scrollLeft));
    const index = Math.round(left / wide);
    app.move(drag.id, index);
    const map = app.strip.tabs[index].view.screen === "maps";
    drag = { ...drag, moved: true, shift: left - index * wide, x, y, out: map && !raid && y > box.bottom + OUT };
    // Край полосы: вкладки подъезжают
    if (x < box.left + 24) strip.scrollLeft -= 14;
    else if (x > box.right - 24) strip.scrollLeft += 14;
  }
  function drop() {
    const done = drag;
    drag = null;
    dragged = !!done?.moved;
    if (done?.out) void app.detach(done.id, true);
  }
  function press(tab: Tab) {
    if (!dragged) app.front(tab.id);
    dragged = false;
  }
  function onMenu(event: MouseEvent, tab: Tab) {
    event.preventDefault();
    const { tabs, closed } = app.strip;
    const index = tabs.indexOf(tab);
    const others = tabs.filter((x) => x.id !== tab.id).map((x) => x.id);
    const right = tabs.slice(index + 1).map((x) => x.id);
    const done = tabs.filter((x) => stateFor(x) === "done").map((x) => x.id);
    menu.open(event.clientX, event.clientY, [
      ...(tab.view.screen === "maps" ? [...(raid ? [] : [{ label: t("map.apart"), action: () => void app.detach(tab.id, false) }]), { label: t("tabs.copy"), action: () => app.copy(tab.id) }] : []),
      { label: t("tabs.close"), action: () => app.close([tab.id]) },
      { label: t("tabs.closeOthers"), off: !others.length, action: () => app.close(others) },
      { label: t("tabs.closeRight"), off: !right.length, action: () => app.close(right) },
      { label: t("tabs.closeDone"), off: !done.length, action: () => app.close(done) },
      { label: t("tabs.reopen"), off: !closed.length, action: () => app.reopen() },
    ]);
  }
  // Открытая вкладка всегда на виду, что её не видно: значит, полоса прокручена
  $effect(() => {
    const { active, tabs } = app.strip;
    void tabs.length;
    if (!drag) strip.querySelector(`[data-tab="${active}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  let room = $state(0);
  let sides = $state("");
  const look = () => {
    const left = strip.scrollLeft > 2;
    const right = strip.scrollLeft < strip.scrollWidth - strip.clientWidth - 2;
    sides = `${left ? "left" : ""} ${right ? "right" : ""}`;
  };
  $effect(() => {
    void [room, app.strip.tabs.length];
    look();
  });
</script>

<svelte:window onpointermove={move} onpointerup={drop} onblur={() => (drag = null)} />

{#snippet tool(label: string, hint: string, icon: Parameters<typeof Icon>[1]["name"], action: () => void, off = false)}
  <button class="tool" disabled={off} title={hint} aria-label={label} onclick={action}><Icon name={icon} size={18} width={1.7} /></button>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="bar" onmousedown={onBar}>
  <div class="travel">
    {@render tool(t("nav.back"), t("nav.backHint"), "back", () => ontravel(-1), !app.canBack)}
    {@render tool(t("nav.forward"), t("nav.forwardHint"), "next", () => ontravel(1), !app.canForward)}
  </div>
  <div class="find-open">{@render tool(t("find.title"), t("find.hint"), "search", onfind)}</div>
  <nav aria-label={t("rail.sections")}>
    {#each ["maps", "quests"] as const as id (id)}
      <button data-section={id} data-go class="section" title={t(`rail.${id}`)} aria-label={t(`rail.${id}`)} aria-current={app.screen === id ? "page" : undefined} onclick={() => app.openScreen(id)}>
        <Icon name={id === "maps" ? "map" : "quests"} size={19} width={1.6} />
        {#if id === "quests" && busy}<i title={t("state.active")}>{busy}</i>{/if}
      </button>
    {/each}
  </nav>

  <div class={["strip", sides]} role="tablist" aria-label={t("tabs.title")} bind:this={strip} bind:clientWidth={room} onscroll={look} onwheel={(e) => (strip.scrollLeft += e.deltaY + e.deltaX)}>
    {#each app.strip.tabs as tab (tab.id)}
      {const page = $derived(pageOf(tab.view))}
      {const on = $derived(tab.id === app.strip.active)}
      {const state = $derived(stateFor(tab))}
      <div
        class={["tab", drag?.moved && drag.id === tab.id && "held", drag?.out && drag.id === tab.id && "out"]} role="tab" tabindex="0" aria-selected={on} title={page.name} data-tab={tab.id} data-page={tab.view.quest ?? tab.view.map}
        style:transform={drag?.moved && drag.id === tab.id ? `translateX(${drag.shift}px)` : undefined}
        animate:flip={{ duration: drag?.id === tab.id ? 0 : 130 }}
        onpointerdown={(e) => down(e, tab)} onclick={() => press(tab)} onauxclick={(e) => e.button === 1 && app.close([tab.id])} oncontextmenu={(e) => onMenu(e, tab)}
        onkeydown={(e) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), app.front(tab.id))}
      >
        <PageIcon {page} />
        <span class="name">{page.name}</span>
        {#if state && state !== "open"}<span class="mark"><StateMark {state} /></span>{/if}
        <button class="x" tabindex="-1" title={t("tabs.closeHint")} aria-label={t("tabs.close")} onclick={(e) => (e.stopPropagation(), app.close([tab.id]))}><svg viewBox="0 0 12 12"><path d="m2.5 2.5 7 7M9.5 2.5l-7 7" /></svg></button>
      </div>
    {/each}
  </div>
  <div class="add">{@render tool(t("tabs.new"), t("tabs.newHint"), "plus", app.blank)}</div>
  <div class="space"></div>
  <div class="raid">
    <button role="switch" aria-checked={raidMode.on} data-raid title="{t('raid.title')}. {keysNote}" aria-label={t("raid.title")} onclick={toggleRaid}>
      <Icon name="layers" size={18} width={1.6} />{#if raidMode.on}<span>{t("raid.title")}</span>{/if}
    </button>
    {#if raidMode.fresh}
      <p role="status">
        {keysNote}
        {#each raidMode.busy as view (view)}<b>{t("raid.busy", { key: labelOf(view === "map" ? settings.raidMap : settings.raidApp) })}</b>{/each}
      </p>
    {/if}
  </div>
  <div class="settings">{@render tool(t("settings.title"), t("settings.title"), "gear", onsettings)}</div>
  <WindowButtons />
</div>

{#if drag?.out}
  <div class="ghost" style:left="{drag.x - 70}px" style:top="{drag.y - 12}px">
    <p><Icon name="map" size={16} width={1.6} />{drag.name}</p>
    <span>{t("map.drop")}</span>
  </div>
{/if}

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 2px;
    height: 40px;
    min-width: 0;
    padding-left: 6px;
    background: var(--top);
    user-select: none;
  }
  .travel,
  nav {
    display: flex;
    flex: none;
  }
  .tool,
  .section {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 30px;
    border-radius: 7px;
    color: #a4a4a4;
    transition:
      background-color 0.13s,
      color 0.13s;
  }
  .tool {
    width: 30px;
  }
  .tool:hover:enabled,
  .section:hover {
    color: #e6e6e6;
    background: #ffffff0d;
  }
  .tool:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .section {
    gap: 5px;
    min-width: 34px;
    padding: 0 7px;
  }
  .section[aria-current] {
    color: #f0f0f0;
    background: #303030;
  }
  .section i {
    min-width: 17px;
    padding: 0 5px;
    border-radius: 9px;
    background: var(--now);
    color: #1b1804;
    font: 700 11px/17px var(--font);
    text-align: center;
  }
  .raid {
    position: relative;
    flex: none;
  }
  .raid button {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 30px;
    padding: 0 7px;
    border-radius: 7px;
    font-size: 13.5px;
    white-space: nowrap;
    color: #a4a4a4;
    transition:
      background-color 0.13s,
      color 0.13s;
  }
  .raid button:hover {
    color: #e6e6e6;
    background: #ffffff0d;
  }
  .raid button[aria-checked="true"] {
    padding: 0 10px 0 8px;
    color: #fff;
    font-weight: 600;
    background: var(--green-deep);
  }
  .raid p {
    position: absolute;
    z-index: 5;
    top: 38px;
    right: 0;
    width: 270px;
    margin: 0;
    padding: 9px 12px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--pop);
    font-size: 14px;
    line-height: 1.35;
    box-shadow: 0 6px 20px #0008;
  }
  .raid b {
    display: block;
    margin-top: 6px;
    font-weight: 400;
    color: var(--orange);
  }
  .strip {
    flex: 0 1 auto;
    display: flex;
    gap: 2px;
    min-width: 0;
    height: 100%;
    margin-left: 6px;
    align-items: center;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    --left: 0px;
    --right: 0px;
    mask-image: linear-gradient(to right, transparent, #000 var(--left), #000 calc(100% - var(--right)), transparent);
  }
  .strip.left {
    --left: 22px;
  }
  .strip.right {
    --right: 22px;
  }
  .tab {
    container-type: inline-size;
    position: relative;
    flex: 1 1 190px;
    min-width: 128px;
    max-width: 190px;
    scroll-margin-inline: 24px;
    width: 190px;
    height: 30px;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 0 5px 0 8px;
    border-radius: 8px;
    font-size: 13.5px;
    color: #9d9d9d;
    cursor: default;
    transition:
      background-color 0.13s,
      color 0.13s;
  }
  .tab:hover {
    color: #d2d2d2;
    background: #ffffff0a;
  }
  .tab[aria-selected="true"] {
    color: #ececec;
    background: #2b2b2b;
  }
  .tab:focus-visible,
  .tool:focus-visible,
  .section:focus-visible {
    outline-offset: -2px;
  }
  .held {
    z-index: 1;
    background: #303030;
    color: #ececec;
  }
  .out {
    opacity: 0.35;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .mark {
    flex: none;
    display: grid;
  }
  /* В узкой вкладке крестик занимает место метки: названию важнее */
  @container (max-width: 150px) {
    .tab:hover .mark,
    .tab[aria-selected="true"] .mark {
      display: none;
    }
  }
  .x {
    flex: none;
    display: none;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    color: #a0a0a0;
  }
  .tab:hover .x,
  .tab[aria-selected="true"] .x {
    display: grid;
  }
  .x:hover {
    color: #fff;
    background: #ffffff1a;
  }
  .x svg {
    width: 11px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
  }
  .space {
    flex: 1 0 24px;
    height: 100%;
  }
  .ghost {
    position: fixed;
    z-index: 20;
    width: 250px;
    height: 150px;
    display: grid;
    grid-template-rows: 30px 1fr;
    border-radius: 9px;
    background: #222e;
    box-shadow: 0 10px 30px #000a;
    pointer-events: none;
    overflow: hidden;
  }
  .ghost p {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    padding: 0 10px;
    background: #191919;
    font-size: 13px;
  }
  .ghost span {
    place-self: center;
    padding: 0 20px;
    text-align: center;
    color: #cfcfcf;
    font-size: 14px;
  }
</style>
