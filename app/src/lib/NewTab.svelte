<script lang="ts">
  // Страница «Новая вкладка»
  import { app } from "./app.svelte";
  import { pick, t } from "./i18n.svelte";
  import { pageOf } from "./pages";
  import PageIcon from "./PageIcon.svelte";
  import Icon from "./quests/Icon.svelte";
  import { store } from "./quests/progress.svelte";
  import Trader from "./quests/Trader.svelte";
  import { QUEST_TABS } from "./tabs";

  let { onfind }: { onfind: () => void } = $props();
  const now = $derived((store.book?.quests ?? []).filter((q) => store.progress.quests[q.id] === "active"));
  const closed = $derived(app.strip.closed.map(({ tab }, i) => ({ i, page: pageOf(tab.view) })).reverse().slice(0, 8));
</script>

<div class="new">
  <div class="in">
    <button class="search" onclick={onfind}><Icon name="search" size={19} width={1.7} />{t("find.placeholder")}<kbd>Ctrl K</kbd></button>
    <div class="big">
      <button data-go onclick={() => app.openScreen("maps")}><Icon name="map" size={26} />{t("rail.maps")}</button>
      {#each QUEST_TABS as tab (tab)}<button data-go data-new={tab} onclick={() => app.openSection(tab)}><Icon name={tab} size={26} />{t(`tab.${tab}`)}</button>{/each}
    </div>
    {#if now.length}
      <h2>{t("state.active")}</h2>
      <ul>
        {#each now as quest (quest.id)}<li><button data-go onclick={() => app.openQuest(quest)}><Trader id={quest.trader} size={26} /><span>{pick(quest)}</span></button></li>{/each}
      </ul>
    {/if}
    {#if closed.length}
      <h2>{t("tabs.closed")}</h2>
      <ul>
        {#each closed as { i, page } (i)}<li><button onclick={() => app.reopen(i)}><PageIcon {page} size={26} /><span>{page.name}</span></button></li>{/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .new {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    background: var(--bg);
  }
  .in {
    width: min(760px, 100% - 48px);
    margin: 0 auto;
    padding: 7vh 0 40px;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
    height: 50px;
    padding: 0 16px;
    border-radius: 10px;
    background: var(--panel);
    color: var(--muted);
    cursor: text;
  }
  .search:hover {
    background: #303030;
  }
  kbd {
    margin-left: auto;
    font: 12.5px var(--font);
  }
  .big {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin-top: 12px;
  }
  .big button {
    display: grid;
    justify-items: center;
    gap: 9px;
    padding: 18px 8px 14px;
    border-radius: 10px;
    background: var(--float, #292929);
    color: #d0d0d0;
  }
  .big button:hover,
  li button:hover {
    color: #fff;
    background: #323232;
  }
  h2 {
    margin: 26px 0 6px;
    font-size: 15px;
    line-height: 22px;
    color: var(--muted);
  }
  ul {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px 10px;
    margin: 0 -10px;
    padding: 0;
    list-style: none;
  }
  li {
    min-width: 0;
  }
  li button {
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
    padding: 6px 10px;
    border-radius: 7px;
    text-align: left;
  }
  li span {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
</style>
