<script lang="ts">
  import { questPhoto } from "../api";
  import { app, inNewTab, live, settings, touch } from "../app.svelte";
  import { pick, t } from "../i18n.svelte";
  import { images } from "../images.svelte";
  import StateMark from "../StateMark.svelte";
  import { questMaps, type Quest, type State, stateOf } from "./book";
  import Icon from "./Icon.svelte";
  import { advance, store } from "./progress.svelte";
  import { buildIndex, search } from "./search";
  import Trader from "./Trader.svelte";

  /** только сюжет: главы, концовки и записки */
  let { story = false }: { story?: boolean } = $props();
  const book = $derived(store.book!);
  const filter = app.filter;
  let box: HTMLElement;
  $effect(() => {
    live.list = box;
    return () => {
      if (live.list === box) live.list = null;
    };
  });
  // Другая вкладка или «Назад»: список на том же месте
  $effect(() => {
    const { view } = app.arrival;
    if (box && view.screen === "quests" && !view.quest) box.scrollTop = story ? view.story : view.list;
  });

  const traders = $derived(book.data.traders.filter((x) => (x.id === "story") === story));
  const own = (trader: string) => (book.data.order[trader] ?? []).map(([id, quests]) => ({ id, quests: quests.map((q) => book.get(q)) }));
  const all = $derived(traders.flatMap((x) => own(x.id).flatMap((part) => part.quests)));
  const states = $derived(new Map<Quest, State>(all.map((q) => [q, stateOf(book, store.progress, q)])));
  const index = $derived(buildIndex(all));
  /** Порядок и при поиске как на дереве */
  const found = $derived(filter.text.trim() ? new Set(search(index, filter.text)) : null);
  const shown = $derived(
    new Set(
      all.filter((q) => {
        const state = states.get(q)!;
        if (found && !found.has(q)) return false;
        if (filter.hide && (state === "done" || state === "failed")) return false;
        if (filter.active && state !== "active") return false;
        return story || ((!filter.trader || q.trader === filter.trader) && (!filter.map || questMaps(q).includes(filter.map)) && (!filter.kappa || q.kappa));
      }),
    ),
  );
  const count = (quests: Quest[]) => ({ all: quests.length, done: quests.filter((q) => states.get(q) === "done").length });
  const groups = $derived(
    traders
      .map((trader) => {
        const parts = own(trader.id);
        return {
          trader, ...count(parts.flatMap((part) => part.quests)),
          // Раздел один: подзаголовок ничего не скажет
          titled: parts.length > 1,
          parts: parts.map(({ id, quests }) => ({ id, key: `${trader.id}${id}`, ...count(quests), quests: quests.filter((q) => shown.has(q)) })).filter((part) => part.quests.length),
        };
      })
      .filter((g) => g.parts.length),
  );
  function titleOf(id: string): { name: string; note?: string } {
    if (!id) return { name: t("section.rest") };
    const { l, note } = book.data.sections.find((s) => s.id === id)!;
    return { name: l ? t("section.level", { level: l }) : t("section.key"), note };
  }
  /** Ищут: свёрнутое не прячем, иначе найденного не видно */
  const isFolded = (key: string) => !found && settings.folded.includes(key);
  const fold = (key: string) => (settings.folded = settings.folded.includes(key) ? settings.folded.filter((x) => x !== key) : [...settings.folded, key]);
</script>

<div class="list" bind:this={box} onscroll={touch}>
  <div class="in">
    {#if !shown.size}<p class="empty">{t("quests.nothing")}</p>{/if}
    {#each groups as { trader, parts, titled, all, done } (trader.id)}
      <section>
        <h2>{#if !story}<Trader id={trader.id} size={36} />{/if}<span>{pick(trader)}</span><small title={t("quests.doneOf")}>{done} / {all}</small></h2>
        {#each parts as part (part.key)}
          {const title = $derived(titleOf(part.id))}
          {const folded = $derived(titled && isFolded(part.key))}
          {#if titled}
            <h3 data-section-of={part.key}>
              <button aria-expanded={!folded} title={t(folded ? "section.unfold" : "section.fold")} onclick={() => fold(part.key)}>
                <svg class={[folded && "folded"]} viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5" /></svg>
                <span>{title.name}{#if title.note}<small lang="ru">{title.note}</small>{/if}</span>
                <b title={t("quests.doneOf")}>{part.done} / {part.all}</b>
              </button>
            </h3>
          {/if}
          {#if !folded}
            <ul>
              {#each part.quests as quest (quest.id)}
                {const state = $derived(states.get(quest)!)}
                <li data-quest={quest.id}>
                  <button class="row" data-go onclick={() => app.openQuest(quest)}>
                    <span class="cover">{#if images.on && !quest.bare}<img src={questPhoto(`3/${quest.id}/cover`, true)} alt="" loading="lazy" draggable="false" />{/if}</span>
                    <span class="name">
                      <strong>{pick(quest)}</strong>
                      <small>{questMaps(quest).map((m) => pick(app.mapName(m))).join(", ")}</small>
                    </span>
                    {#if quest.level}<span class="lv">{t("quest.level", { level: quest.level })}</span>{/if}
                    {#if quest.kappa}<span class="kappa" title={t("quest.kappa")}>{t("filter.kappa")}</span>{/if}
                  </button>
                  <button class="to-tab" title={t("menu.openTab")} aria-label={t("menu.openTab")} onclick={() => inNewTab(() => app.openQuest(quest))}><Icon name="tab" size={17} width={1.6} /></button>
                  <button class="state" data-state={state} title={t(`state.${state}`)} aria-label={t(`state.${state}`)} onclick={() => advance(quest)}><StateMark {state} size={21} /></button>
                </li>
              {/each}
            </ul>
          {/if}
        {/each}
      </section>
    {/each}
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
  h2 {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 16px 0 10px;
  }
  h2 small {
    margin-left: auto;
    font-size: 14px;
    font-weight: 500;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  h3 {
    margin: 0;
  }
  h3 button {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    padding: 11px 8px 7px 4px;
    text-align: left;
    font-size: 15px;
    line-height: 20px;
    font-weight: 600;
    color: #cfcfcf;
  }
  h3 button:hover {
    color: #fff;
  }
  h3 span {
    flex: 1;
    min-width: 0;
  }
  h3 small {
    margin-left: 10px;
    font-size: 13.5px;
    font-weight: 400;
    color: var(--muted);
  }
  h3 b {
    flex: none;
    font-size: 13px;
    font-weight: 500;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  h3 svg {
    flex: none;
    width: 18px;
    fill: none;
    stroke: #9a9a9a;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: rotate 0.13s;
  }
  h3 .folded {
    rotate: -90deg;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    border-radius: 5px;
    overflow: hidden;
  }
  li {
    display: flex;
    align-items: center;
    background: var(--panel);
    border-bottom: 1px solid #222;
    content-visibility: auto;
    contain-intrinsic-size: auto 61px;
  }
  li:hover {
    background: var(--panel-2, #343434);
  }
  .row {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 6px 8px 6px 6px;
    text-align: left;
  }
  .cover {
    flex: none;
    width: 85px;
    height: 48px;
    border-radius: 3px;
    overflow: hidden;
    background: #1b1b1f;
  }
  .cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .name {
    flex: 1;
    min-width: 0;
    display: grid;
  }
  strong {
    font-size: 16px;
    line-height: 22px;
    font-weight: 600;
    color: #fff;
  }
  .name small {
    font-size: 13px;
    line-height: 18px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .name small:empty {
    display: none;
  }
  .lv,
  .kappa {
    flex: none;
    padding: 3px 9px;
    border-radius: 3px;
    background: #3a3a3a;
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;
  }
  .kappa {
    background: none;
    border: 1px solid var(--green);
    color: var(--green);
    padding: 2px 8px;
  }
  .state {
    flex: none;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    margin-right: 8px;
    border-radius: 3px;
  }
  .to-tab {
    flex: none;
    display: grid;
    place-items: center;
    width: 34px;
    height: 40px;
    border-radius: 3px;
    color: #7d7d7d;
  }
  .to-tab:hover {
    color: #fff;
  }
  .to-tab:hover,
  .state:hover {
    background: #464646;
  }
  .empty {
    color: var(--muted);
  }
</style>
