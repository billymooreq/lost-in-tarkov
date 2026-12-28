<script lang="ts">
  import { getTree, report } from "../api";
  import { app, inNewTab, live, raid, touch } from "../app.svelte";
  import { linkMenu } from "../aside";
  import { lang, pick, t } from "../i18n.svelte";
  import { stateOf, stepOf } from "./book";
  import { itemName, itemOf, loadItems } from "./items.svelte";
  import { count, setMark, store } from "./progress.svelte";
  import { buildIndex, search } from "./search";
  import { TreeEngine } from "./tree";
  import type { TreeData, TreeNode, Words, Zone } from "./treeLayout";

  const book = $derived(store.book!);
  let canvas: HTMLCanvasElement;
  let engine = $state.raw<TreeEngine | null>(null);
  let data = $state.raw<TreeData | null>(null);
  const filter = app.filter;
  let place = $state(0);
  let folded = $state(false);
  let tip = $state.raw<{ text: string; x: number; y: number; h: number } | null>(null);
  let tipWidth = $state(0);
  let tipHeight = $state(0);
  let width = $state(0);

  // Латиница и кириллица лежат в разных файлах шрифта
  const LETTERS = "A\u044f";
  const fonts = Promise.all([document.fonts.load('700 20px "Inter Variable"', LETTERS), document.fonts.load('400 17px "Inter Variable"', LETTERS)]);
  $effect(() => {
    let gone = false;
    let made: TreeEngine | null = null;
    // Раскладка меряет слова, поэтому шрифт должен быть готов
    Promise.all([getTree(), loadItems(), fonts]).then(
      ([tree]) => {
        if (gone) return;
        data = tree;
        made = engine = new TreeEngine(canvas, tree, app.arrival.view.tree, raid);
        engine.onMove = touch;
        engine.onPress = press;
        engine.onTip = (at) => (tip = at && { text: tipOf(at.node, at.zone), x: at.x, y: at.y, h: at.h });
        engine.onMenu = (node, x, y) => linkMenu(x, y, () => app.openQuest(book.get(node.id)));
        live.tree = () => made!.camera;
      },
      (error) => void report(`tree: ${error}`),
    );
    return () => {
      gone = true;
      made?.destroy();
      live.tree = null;
    };
  });

  $effect(() => {
    const { view, how } = app.arrival;
    if (how === "switch" && view.screen === "quests" && view.tab === "tree") engine?.setCamera(view.tree);
  });

  /** Русские слова из базы, английские из целей */
  function words(node: TreeNode): Words {
    const quest = book.get(node.id);
    const need = quest.need ?? [];
    if (lang() === "ru") return { name: quest.ru, about: node.ru, lines: Infinity, need };
    const about = quest.onlyRu || quest.section ? (quest.section ? "" : node.ru) : quest.goals.map((g) => g.en).join(". ");
    // Места под английский текст столько же, сколько занимал русский
    const lines = Math.max(1, Math.ceil(node.ru.length / 40));
    return { name: quest.en, about, lines, need: need.map(([id, short, n, mark]) => [id, itemOf(id)?.se ?? short, n, mark]) };
  }
  function tipOf(node: TreeNode, zone: Zone): string {
    if (zone.part === "item") {
      const [id, short, n, mark] = book.get(node.id).need![zone.i!];
      return `${pick(itemName(id)) || short}${n > 1 ? ` x${n}` : ""}${mark === "G" ? `. ${t("tree.fir")}` : ""}`;
    }
    if (zone.part === "tab") return t("menu.openTab");
    if (zone.tip === "noKappa") return t("tree.noKappa");
    if (zone.tip?.startsWith("need:")) return t("tree.need", { names: zone.tip.slice(5) });
    return lang() === "ru" ? zone.tip! : t("tree.group");
  }
  function press(node: TreeNode, zone: Zone | null, aside: boolean) {
    const quest = book.get(node.id);
    const mark = store.progress.quests[node.id];
    if (aside || zone?.part === "tab") inNewTab(() => (zone?.part === "item" ? app.openOverlay({ item: quest.need![zone.i!][0] }) : app.openQuest(quest)));
    else if (zone?.part === "how") app.openQuest(quest);
    else if (zone?.part === "active") setMark(quest, mark === "active" ? null : "active");
    else if (zone?.part === "done") setMark(quest, mark === "done" ? null : "done");
    else if (zone?.part === "plus" || zone?.part === "minus") count(quest, zone.i!, (zone.part === "plus" ? 1 : -1) * stepOf(quest.need![zone.i!][2]));
    else if (zone?.part === "item") app.openOverlay({ item: quest.need![zone.i!][0] });
    else {
      filter.chosen = filter.chosen === node.id ? null : node.id;
      touch();
    }
  }

  const states = $derived(new Map([...book.byId.values()].map((q) => [q.id, stateOf(book, store.progress, q)])));
  let spoken = "";
  $effect(() => {
    if (!engine) return;
    const fresh = spoken !== lang();
    spoken = lang();
    engine.update(
      {
        book, progress: store.progress, state: (id) => states.get(id)!, words, traderName: (id) => pick(book.traders.get(id)!),
        labels: { how: t("tree.how"), level: (n) => t("tree.level", { level: n }), active: t("tree.active"), done: t("tree.done") },
      },
      fresh,
    );
  });

  // ---------- Поиск ----------
  const index = $derived(buildIndex([...book.byId.values()]));
  const found = $derived(filter.find.trim() ? search(index, filter.find) : []);
  const hit = $derived(found.length ? found[place % found.length] : null);
  $effect(() => {
    engine?.highlight(hit?.id ?? null, filter.chosen ? book.path(filter.chosen) : new Set());
  });
  /** Набрали слово или нажали «Следующий»: дерево подъезжает */
  const come = () => hit && engine?.toNode(hit.id);
  $effect(() => {
    if (!engine || !app.flight) return;
    engine.toNode(app.flight.id);
    app.landed();
  });
  function next(by: number) {
    if (!found.length) return;
    place = (place + by + found.length) % found.length;
    come();
  }

  /** Кнопки торговцев стоят в общей строке над деревом */
  export const traders = () => data?.roots.map(([id]) => id) ?? [];
  export const toTrader = (id: string) => engine?.toTrader(id);

  const kappa = $derived(book.quests.filter((q) => q.kappa).length);
  const done = $derived(book.quests.filter((q) => states.get(q.id) === "done").length);
</script>

<div class="tree">
  <div class="view" bind:clientWidth={width}>
    <canvas bind:this={canvas} aria-label={t("tree.label")}></canvas>

    <div class={["find", folded && "min"]} role="search">
      {#if !folded}
        <input
          type="text" placeholder={t("quests.search")} aria-label={t("quests.search")} autocomplete="off" spellcheck="false" bind:value={filter.find}
          oninput={() => ((place = 0), come(), touch())}
          onkeydown={(e) => {
            if (e.key === "Enter") next(e.shiftKey ? -1 : 1);
            else if (e.key === "Escape" && filter.find) (e.stopPropagation(), (filter.find = ""));
          }}
        />
        {#if filter.find.trim()}<span>{found.length ? place + 1 : 0}/{found.length}</span>{/if}
        {#if found.length > 1}<button aria-label={t("tree.next")} title={t("tree.next")} onclick={() => next(1)}>↓</button>{/if}
        {#if filter.find}<button aria-label={t("tree.clear")} title={t("tree.clear")} onclick={() => (filter.find = "")}>✕</button>{/if}
      {/if}
      <button class="fold" aria-label={t("tree.fold")} title={t("tree.fold")} aria-expanded={!folded} onclick={() => (folded = !folded)}>{folded ? "›" : "‹"}</button>
    </div>

    <section class="stat" aria-label={t("stat.title")}>
      <h3>{t("stat.title")}</h3>
      <div>{t("stat.all")} <span>{book.quests.length}</span></div>
      <div>{t("stat.other")} <span>{book.quests.length - kappa}</span></div>
      <div>{t("stat.kappa")} <span class="o">{kappa}</span></div>
      <div>{t("stat.done")} <span class="g">{done}</span></div>
    </section>

    {#if tip}
      <div
        class="tip" role="tooltip" bind:offsetWidth={tipWidth} bind:offsetHeight={tipHeight}
        style:left="{Math.max(6, Math.min(width - tipWidth - 6, tip.x - tipWidth / 2))}px"
        style:top="{tip.y - tipHeight - 6 < 4 ? tip.y + tip.h + 6 : tip.y - tipHeight - 6}px"
      >{tip.text}</div>
    {/if}
  </div>
</div>

<style>
  .tree {
    position: absolute;
    inset: 0;
  }
  .view {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: grab;
    touch-action: none;
  }
  .find {
    position: absolute;
    left: 12px;
    top: 10px;
    display: flex;
    align-items: center;
    width: 460px;
    max-width: calc(100% - 24px);
    height: 46px;
    overflow: hidden;
    background: var(--float, #222);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 4px 14px #0006;
  }
  .find.min {
    width: 46px;
  }
  .find:focus-within {
    border-color: var(--green);
  }
  .find input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 14px;
    background: none;
    border: 0;
    outline: 0;
    color: #fff;
    font-weight: 600;
  }
  .find input::placeholder {
    color: #a0a0a0;
  }
  .find span {
    padding: 0 6px;
    font-size: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .find button {
    flex: none;
    width: 38px;
    height: 100%;
    font-size: 18px;
    color: #ccc;
  }
  .find button:hover {
    color: #fff;
  }
  .find .fold {
    width: 44px;
    border-left: 1px solid var(--line);
    background: var(--inset, #2a2a2a);
    color: var(--green);
  }
  .min .fold {
    border: 0;
  }
  .stat {
    position: absolute;
    right: 16px;
    bottom: 16px;
    width: 280px;
    padding: 14px 16px 10px;
    background: var(--float, #111);
    border-radius: 8px;
    font: 13px/1.4 Consolas, "Courier New", monospace;
  }
  .stat h3 {
    margin: 0 0 10px;
    font-size: 16px;
    font-weight: 600;
  }
  .stat div {
    display: flex;
    justify-content: space-between;
    padding: 7px 0;
    border-top: 1px solid #333;
  }
  .stat h3 + div {
    border: 0;
  }
  .o {
    color: #ffb95c;
  }
  .g {
    color: #1fc797;
  }
  .tip {
    position: absolute;
    max-width: 340px;
    padding: 8px 11px;
    border-radius: 5px;
    background: #a65a4c;
    color: #fff;
    font-size: 14px;
    line-height: 1.35;
    pointer-events: none;
  }
</style>
