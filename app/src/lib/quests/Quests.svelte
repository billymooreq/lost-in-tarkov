<script lang="ts">
  import { app, touch } from "../app.svelte";
  import { pick, t } from "../i18n.svelte";
  import { QUEST_TABS } from "../tabs";
  import { questMaps } from "./book";
  import { store } from "./progress.svelte";
  import ItemList from "./ItemList.svelte";
  import QuestCard from "./QuestCard.svelte";
  import QuestList from "./QuestList.svelte";
  import TreeView from "./TreeView.svelte";

  const book = $derived(store.book!);
  const quest = $derived(app.quest ? book.byId.get(app.quest) : undefined);
  const filter = app.filter;
  const story = $derived(app.tab === "story");
  const goods = $derived(app.tab === "items");
  let tree = $state<TreeView>();
  const listed = $derived(!quest && app.tab !== "tree");
  const maps = $derived(app.catalog.filter((m) => book.quests.some((q) => questMaps(q).includes(m.id))));
  $effect(() => {
    void $state.snapshot(filter);
    touch();
  });
</script>

<div class="quests">
  <header>
    <div class="sections" role="tablist">
      {#each QUEST_TABS as tab (tab)}
        <button role="tab" data-go aria-selected={tab === app.tab && !quest} onclick={() => app.openSection(tab)}>{t(`tab.${tab}`)}</button>
      {/each}
    </div>
    {#if listed || (tree && !quest)}<i class="rule"></i>{/if}
    {#if listed}
      <div class="filters">
        <input type="search" placeholder={t(goods ? "items.search" : "quests.search")} aria-label={t(goods ? "items.search" : "quests.search")} bind:value={filter.text} />
        {#if !story}
          <select bind:value={filter.trader} aria-label={t("filter.trader")}>
            <option value="">{t("filter.anyTrader")}</option>
            {#each book.data.traders.filter((x) => goods || x.id !== "story") as x (x.id)}<option value={x.id}>{pick(x)}</option>{/each}
          </select>
          {#if !goods}
            <select bind:value={filter.map} aria-label={t("filter.map")}>
              <option value="">{t("filter.anyMap")}</option>
              {#each maps as m (m.id)}<option value={m.id}>{pick(m.name)}</option>{/each}
            </select>
          {/if}
          <label><input type="checkbox" bind:checked={filter.kappa} />{t("filter.kappa")}</label>
        {/if}
        <label><input type="checkbox" bind:checked={filter.active} />{t("state.active")}</label>
        {#if goods}
          <label><input type="checkbox" bind:checked={filter.fir} />{t("filter.fir")}</label>
          <label><input type="checkbox" bind:checked={filter.keys} />{t("filter.keys")}</label>
          <label><input type="checkbox" bind:checked={filter.got} />{t("filter.got")}</label>
        {:else}
          <label><input type="checkbox" bind:checked={filter.hide} />{t("filter.hide")}</label>
        {/if}
      </div>
    {/if}
    {#if tree && !quest}
      <div class="traders" role="group" aria-label={t("tree.traders")}>
        {#each tree.traders() as id (id)}<button onclick={() => tree?.toTrader(id)}>{pick(book.traders.get(id)!)}</button>{/each}
      </div>
    {/if}
  </header>

  <div class="body">
    <!-- Под открытой карточкой дерево и список остаются как были -->
    <div class="tab" hidden={!!quest}>
      {#if app.tab === "tree"}
        <TreeView bind:this={tree} />
      {:else if goods}
        <ItemList />
      {:else}
        {#key app.tab}<QuestList {story} />{/key}
      {/if}
    </div>
    {#if quest}{#key `${app.strip.active} ${quest.id}`}<QuestCard {quest} />{/key}{/if}
  </div>
</div>

<style>
  .quests {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
    background: var(--bg);
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px 16px;
    min-height: 46px;
    padding: 5px 16px 5px 10px;
    background: var(--bar);
  }
  .sections {
    flex: none;
    display: flex;
    gap: 2px;
  }
  .sections button {
    height: 32px;
    padding: 0 12px;
    border-radius: 7px;
    font-size: 15px;
    color: #a8a8a8;
    transition:
      background-color 0.13s,
      color 0.13s;
  }
  .sections button:hover {
    color: #e6e6e6;
    background: #ffffff0a;
  }
  .sections [aria-selected="true"] {
    color: #f0f0f0;
    background: #363636;
  }
  /* Черта отделяет разделы от того, что к ним не относится */
  .rule {
    flex: none;
    align-self: stretch;
    width: 1px;
    margin: 3px 2px;
    background: var(--line);
  }
  .filters {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    font-size: 14px;
  }
  input[type="search"] {
    flex: 1 1 130px;
    min-width: 110px;
    max-width: 280px;
    height: 32px;
    padding: 0 10px;
  }
  select {
    height: 32px;
    max-width: 150px;
    padding: 0 4px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    cursor: pointer;
  }
  input[type="checkbox"] {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--green);
  }
  .traders {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 2px;
    overflow-x: auto;
    scrollbar-width: thin;
  }
  .traders button {
    height: 32px;
    padding: 0 9px;
    border-radius: 7px;
    white-space: nowrap;
    font-size: 14px;
    color: #c4c4c4;
    transition: background-color 0.13s;
  }
  .traders button:hover {
    background: #ffffff0f;
    color: #fff;
  }
  /* Торговцы в одну строку с остальным не помещаются: своя строка */
  @media (max-width: 1439px) {
    header:has(.traders) {
      flex-wrap: wrap;
    }
    header:has(.traders) .rule {
      order: 1;
      flex-basis: 100%;
      height: 1px;
      margin: 0;
    }
    .traders {
      order: 1;
      flex-basis: 100%;
    }
  }
  .body,
  .tab {
    position: relative;
    min-height: 0;
  }
  .tab {
    position: absolute;
    inset: 0;
  }
  .tab[hidden] {
    display: none;
  }
</style>
