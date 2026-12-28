<script lang="ts" module>
  import { getMap, iconUrl, report } from "./api";
  import { app, inNewTab, settings } from "./app.svelte";
  import type { ExitKind } from "./kinds";
  import type { Text } from "./i18n.svelte";
  import { buildIndex, type Index, rank } from "./quests/search";
  import { allItems, loadItems } from "./quests/items.svelte";
  import type { Quest } from "./quests/book";
  import { store } from "./quests/progress.svelte";

  interface Exit extends Text {
    id: string;
    map: string;
    variant: string;
    kind: ExitKind;
    pos: [number, number, number];
  }
  /** Выходы всех карт. Собираются при первом поиске */
  let exits = $state.raw<Index<Exit> | null>(null);
  /** вариант карты → названия выходов в нём */
  let ways = new Map<string, Set<string>>();
  let loading: Promise<void> | undefined;
  const loadExits = () =>
    (loading ??= Promise.all(app.catalog.flatMap((map) => map.variants.map(async ({ id }) => ({ map: map.id, id, data: await getMap(id) })))).then(
      (all) => {
        // Один и тот же выход бывает в нескольких вариантах карты: хватит первого
        const found = new Map<string, Exit>();
        for (const { map, id: variant, data } of all) {
          const add = (exit: Exit) => {
            const key = `${map}|${exit.kind}|${exit.en}`;
            if (!found.has(key)) found.set(key, exit);
          };
          for (const e of data?.extracts ?? []) add({ ...e.name, id: e.id, map, variant, kind: e.kind, pos: e.pos });
          for (const tr of data?.transits ?? []) add({ ...tr.name, id: `transit-${tr.id}`, map, variant, kind: "transit", pos: tr.pos });
        }
        ways = new Map(all.map(({ id, data }) => [id, new Set([...(data?.extracts ?? []), ...(data?.transits ?? [])].map((e) => e.name.en))]));
        exits = buildIndex([...found.values()]);
      },
      (error) => void report(`поиск выходов: ${error}`),
    ));
  const quests = $derived(buildIndex(store.book?.quests ?? []));
  const items = $derived(buildIndex(allItems()));
  const maps = $derived(buildIndex(app.catalog.map((m) => ({ ...m.name, id: m.id }))));
</script>

<script lang="ts">
  // Поиск по всему сразу: квесты, карты, выходы, предметы
  import { pick, t } from "./i18n.svelte";
  import KindIcon from "./KindIcon.svelte";
  import { questMaps, stateOf } from "./quests/book";
  import Icon from "./quests/Icon.svelte";
  import Trader from "./quests/Trader.svelte";
  import StateMark from "./StateMark.svelte";

  let { onclose }: { onclose: () => void } = $props();
  void loadItems();
  void loadExits();

  let text = $state("");
  let at = $state(0);
  let field: HTMLInputElement;
  let box: HTMLElement;
  $effect(() => field.focus());

  interface Row {
    key: string;
    name: string;
    about: string;
    quest?: Quest;
    kind?: ExitKind;
    icon?: string;
    open: () => void;
  }
  const MOST = 6;
  /** Самое точное сверху: по нему и нажимают Enter */
  const groups = $derived.by(() => {
    if (!text.trim()) return [];
    const group = <T extends Text>(name: "quests" | "maps" | "exits" | "items", index: Index<T>, row: (item: T) => Row) => {
      const found = rank(index, text);
      return { name, best: found[0]?.score ?? Infinity, rows: found.slice(0, MOST).map((f) => row(f.item)) };
    };
    return [
      group("maps", maps, (m) => ({ key: `m${m.id}`, name: pick(m), about: "", open: () => app.openMap(m.id) })),
      group("quests", quests, (q) => ({
        key: `q${q.id}`, name: pick(q), about: [pick(store.book!.traders.get(q.trader)!), ...questMaps(q).map((m) => pick(app.mapName(m)))].join(", "), quest: q, open: () => app.openQuest(q),
      })),
      group("exits", exits ?? [], (e) => ({ key: `e${e.map}${e.id}`, name: pick(e), about: `${pick(app.mapName(e.map))}, ${t(`kind.${e.kind}`)}`, kind: e.kind, open: () => showExit(e) })),
      group("items", items, (i) => ({ key: `i${i.id}`, name: pick(i), about: i.quest ? t("item.quest") : "", icon: i.icon ? i.id : undefined, open: () => app.openOverlay({ item: i.id }) })),
    ]
      .filter((g) => g.rows.length)
      .sort((a, b) => a.best - b.best);
  });
  const rows = $derived(groups.flatMap((g) => g.rows));

  function showExit(exit: Exit) {
    const map = app.mapOf(exit.map)!;
    const now = settings.variants[map.id] ?? map.variants[0].id;
    // Выход есть не в каждом варианте карты
    if (!ways.get(now)?.has(exit.en)) settings.variants[map.id] = exit.variant;
    if (settings.hidden.includes(exit.kind)) settings.hidden = settings.hidden.filter((k) => k !== exit.kind);
    app.showOnMap({ map: exit.map, places: [{ m: exit.map, p: exit.pos, top: exit.pos[1], bottom: exit.pos[1] }], quest: null, title: pick(exit), exit: exit.id });
  }

  function choose(row: Row, aside: boolean) {
    onclose();
    if (aside) inNewTab(row.open);
    else row.open();
  }
  function onKey(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      at = rows.length ? (at + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length : 0;
      queueMicrotask(() => box.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }));
    } else if (event.key === "Enter") {
      if (rows[at]) choose(rows[at], event.ctrlKey);
    } else if (event.key === "Escape") onclose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="find-box" role="dialog" aria-label={t("find.title")}>
    <div class="field">
      <Icon name="search" size={19} width={1.7} />
      <input
        bind:this={field} bind:value={text} type="text" placeholder={t("find.placeholder")} aria-label={t("find.title")} autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="found"
        oninput={() => (at = 0)} onkeydown={onKey}
      />
    </div>
    <div class="found" id="found" role="listbox" bind:this={box}>
      {#each groups as group (group.name)}
        <h3>{t(`find.${group.name}`)}</h3>
        {#each group.rows as row (row.key)}
          {const n = $derived(rows.indexOf(row))}
          <button
            role="option" aria-selected={n === at} tabindex="-1" onpointermove={() => (at = n)} onclick={(e) => choose(row, e.ctrlKey)} onauxclick={(e) => e.button === 1 && choose(row, true)}
          >
            <span class="pic">
              {#if row.quest}<Trader id={row.quest.trader} size={26} />{:else if row.kind}<KindIcon kind={row.kind} />{:else if row.icon}<img src={iconUrl(row.icon)} alt="" />{:else}<Icon name={group.name === "maps" ? "map" : "item"} />{/if}
            </span>
            <span class="name">{row.name}{#if row.about}<small>{row.about}</small>{/if}</span>
            {#if row.quest}<StateMark state={stateOf(store.book!, store.progress, row.quest)} size={17} />{/if}
          </button>
        {/each}
      {:else}
        {#if text.trim()}<p>{t("find.nothing")}</p>{/if}
      {/each}
    </div>
    <p class="keys">{t("find.keys")}</p>
  </div>
</div>

<style>
  .back {
    position: absolute;
    inset: 0;
    z-index: 5;
    background: var(--shade, #0b0d0f80);
  }
  .find-box {
    width: min(620px, 100% - 40px);
    max-height: min(640px, 100% - 24px);
    margin: 8px auto 0;
    display: flex;
    flex-direction: column;
    border-radius: 10px;
    background: var(--float, #292929);
    box-shadow: 0 14px 44px #000b;
    overflow: hidden;
  }
  .field {
    flex: none;
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 0 16px;
    color: var(--muted);
  }
  input {
    flex: 1;
    height: 50px;
    padding: 0;
    border: 0;
    outline: none;
    background: none;
    font-size: 17px;
    color: #fff;
  }
  .found {
    overflow-y: auto;
    padding: 0 8px;
  }
  h3 {
    margin: 8px 8px 4px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
  }
  button {
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
    min-height: 42px;
    padding: 4px 10px;
    border-radius: 7px;
    text-align: left;
  }
  button[aria-selected="true"] {
    background: #ffffff12;
  }
  .pic {
    flex: none;
    width: 28px;
    display: grid;
    place-items: center;
    color: #bdbdbd;
  }
  .pic img {
    width: 28px;
    height: 28px;
    object-fit: contain;
  }
  .name {
    flex: 1;
    min-width: 0;
    line-height: 1.25;
  }
  small {
    display: block;
    font-size: 12.5px;
    color: var(--muted);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  p {
    margin: 0;
    padding: 8px 10px 12px;
    color: var(--muted);
  }
  .keys {
    flex: none;
    padding: 9px 16px 11px;
    font-size: 12.5px;
  }
</style>
