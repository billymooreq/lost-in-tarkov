<script lang="ts">
  // «Предметы»: что оставить, а что можно продать. Счётчики общие с карточками квестов
  import { iconUrl } from "../api";
  import { app, inNewTab, live, touch } from "../app.svelte";
  import { lang, pick, t, tongue } from "../i18n.svelte";
  import { stepOf } from "./book";
  import StateMark from "../StateMark.svelte";
  import Icon from "./Icon.svelte";
  import { itemName, itemOf, loadItems } from "./items.svelte";
  import { addStock, store } from "./progress.svelte";
  import { buildIndex, rank } from "./search";
  import { type Line, type Stock, stockOf } from "./stock";

  let ready = $state(false);
  let box = $state<HTMLElement>();
  void loadItems().then(() => (ready = true));
  const filter = app.filter;
  $effect(() => {
    const own = box ?? null;
    if (!own) return;
    live.list = own;
    return () => {
      if (live.list === own) live.list = null;
    };
  });
  $effect(() => {
    const { view } = app.arrival;
    if (box && view.screen === "quests" && !view.quest) box.scrollTop = view.items;
  });

  const all = $derived(ready && store.book ? stockOf(store.book, store.progress) : []);
  const index = $derived(buildIndex(all.map((s) => ({ ...itemName(s.id), id: s.id }))));
  const found = $derived(filter.text.trim() ? new Set(rank(index, filter.text).map((f) => f.item.id)) : null);
  const full = (s: Stock) => s.have >= s.want;
  const shown = $derived(
    all.filter(
      (s) =>
        (!found || found.has(s.id)) && (!filter.active || s.active) && (!filter.kappa || s.kappa) && (!filter.fir || s.fir) && (!filter.keys || !!itemOf(s.id)?.key) && (!filter.trader || s.traders.includes(filter.trader)) && (!filter.got || !full(s)),
    ),
  );
  /** Квестов у предмета бывает и двадцать: лишние под кнопкой */
  const FEW = 4;
  let more = $state<string[]>([]);
  const key = (s: Stock, line: Line) => `${s.id}|${line.fir ? 1 : 0}`;
  const shortOf = (id: string) => (lang() === "ru" ? itemOf(id)?.sr : itemOf(id)?.se) ?? "";
</script>

<div class="list" bind:this={box} onscroll={touch} data-items={shown.length}>
  <div class="in">
    <p class="hint">{t("items.hint")}</p>
    {#if ready && !shown.length}<p class="empty">{t("items.nothing")}</p>{/if}
    <ul>
      {#each shown as s (s.id)}
        {const name = $derived(pick(itemName(s.id)))}
        <li class={[full(s) && "full"]} data-stock={s.id}>
          <button class="picture" data-go title={name} aria-label={name} onclick={() => app.openOverlay({ item: s.id })}>{#if itemOf(s.id)?.icon}<img src={iconUrl(s.id)} alt="" loading="lazy" draggable="false" />{:else}<Icon name="item" size={28} color="#6d6d6d" width={1} />{/if}</button>
          <div class="about">
            <button class="name" data-go lang={tongue(name)} onclick={() => app.openOverlay({ item: s.id })}><strong>{name}</strong><small>{shortOf(s.id)}</small></button>
            {#each s.lines as line (line.fir)}
              {const open = $derived(more.includes(key(s, line)))}
              <div class="line" data-fir={line.fir}>
                <div class="sum">
                  <button class="step" aria-label={t("count.less")} disabled={!line.have} onclick={() => addStock(s.id, line.fir, -stepOf(line.want))}>−</button>
                  <b class={[line.have >= line.want && "enough"]} title={t("items.sum")}>{line.have} / {line.want}</b>
                  <button class="step" aria-label={t("count.add")} disabled={line.have >= line.want} onclick={() => addStock(s.id, line.fir, stepOf(line.want))}>+</button>
                  <small class={[line.fir && "fir"]}>{t(line.fir ? "item.fir" : line.shares.every((x) => x.carry) ? "item.carry" : "item.any")}</small>
                </div>
                <div class="quests">
                  {#each open ? line.shares : line.shares.slice(0, FEW) as share (`${share.quest.id}|${share.at}`)}
                    <button class={["quest", share.state === "active" && "now", share.rival && "rival", share.have >= share.want && "enough"]} data-go data-share={`${share.quest.id}|${share.at}`} title={share.rival ? t("items.rival") : t(`state.${share.state}`)} onclick={() => app.openQuest(share.quest)}>
                      <StateMark state={share.state} size={15} /><span lang={tongue(pick(share.quest))}>{pick(share.quest)}</span><i>{share.have}/{share.want}</i>
                    </button>
                  {/each}
                  {#if line.shares.length > FEW && !open}<button class="more" onclick={() => (more = [...more, key(s, line)])}>{t("items.more", { count: line.shares.length - FEW })}</button>{/if}
                </div>
              </div>
            {/each}
          </div>
          <button class="to-tab" title={t("menu.openTab")} aria-label={t("menu.openTab")} onclick={() => inNewTab(() => app.openOverlay({ item: s.id }))}><Icon name="tab" size={17} width={1.6} /></button>
        </li>
      {/each}
    </ul>
  </div>
</div>

<style>
  .list {
    position: absolute;
    inset: 0;
    overflow-y: scroll;
  }
  .in {
    width: min(1110px, 100% - 32px);
    margin: 0 auto;
    padding: 0 0 40px;
  }
  .hint,
  .empty {
    margin: 14px 0;
    font-size: 14px;
    color: var(--muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: 14px;
    align-items: flex-start;
    padding: 10px 12px;
    margin-bottom: 6px;
    border-radius: 5px;
    background: var(--inset, #2a2a2a);
    content-visibility: auto;
    contain-intrinsic-size: auto 92px;
  }
  .full {
    opacity: 0.55;
  }
  .picture {
    flex: none;
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border: 1px solid #495057;
    background: #1b1b1f;
  }
  .picture:hover {
    border-color: #8d959c;
  }
  .picture img {
    max-width: 100%;
    max-height: 100%;
  }
  .about {
    flex: 1;
    min-width: 0;
  }
  .name {
    display: block;
    max-width: 100%;
    margin-bottom: 4px;
    text-align: left;
  }
  .name:hover strong {
    color: #fff;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .name strong {
    font-size: 16px;
    font-weight: 600;
  }
  .name small {
    margin-left: 10px;
    font-size: 13px;
    color: var(--muted);
  }
  .line {
    display: flex;
    gap: 14px;
    align-items: flex-start;
    margin-top: 6px;
  }
  .sum {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    width: 276px;
  }
  .sum b {
    min-width: 58px;
    font-size: 15px;
    font-weight: 600;
    text-align: center;
  }
  .sum .enough {
    color: var(--green);
  }
  .sum small {
    white-space: nowrap;
    margin-left: 4px;
    font-size: 13px;
    color: var(--muted);
  }
  .sum .fir {
    color: #4fd08a;
  }
  .step {
    width: 28px;
    height: 28px;
    border-radius: 4px;
    background: #3a3a3a;
    font-size: 17px;
    line-height: 26px;
  }
  .step:hover:enabled {
    background: #4a4a4a;
  }
  .step:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .quests {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .quest,
  .more {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    height: 28px;
    padding: 0 9px;
    border-radius: 4px;
    background: #333;
    font-size: 13px;
    color: #c9c9c9;
  }
  .quest:hover,
  .more:hover {
    background: #414141;
    color: #fff;
  }
  .quest span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .quest i {
    font-style: normal;
    font-weight: 600;
    color: #fff;
  }
  .quest.enough i {
    color: var(--green);
  }
  .now {
    background: #4a431d;
    color: #ffe98a;
  }
  .now:hover {
    background: #5b5324;
  }
  .rival {
    opacity: 0.5;
    text-decoration: line-through;
  }
  .to-tab {
    flex: none;
    padding: 6px;
    border-radius: 5px;
    line-height: 0;
    color: #8f8f8f;
  }
  .to-tab:hover {
    color: #fff;
    background: #ffffff12;
  }
  @media (max-width: 900px) {
    .line {
      flex-direction: column;
      gap: 6px;
    }
  }
</style>
