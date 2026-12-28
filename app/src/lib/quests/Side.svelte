<script lang="ts" module>
  /** Что игрок уже развернул: после «Назад» страница должна быть той же высоты */
  const opened = new Set<string>();
</script>

<script lang="ts">
  import { questPhoto } from "../api";
  import { app } from "../app.svelte";
  import { lang, pick, t, tongue } from "../i18n.svelte";
  import { images } from "../images.svelte";
  import { type CardData, countKey, full, type Goal, type Quest, stateOf, stepOf } from "./book";
  import From from "./From.svelte";
  import Icon from "./Icon.svelte";
  import { itemName } from "./items.svelte";
  import Marks from "./Marks.svelte";
  import Stages from "./Stages.svelte";
  import { count, store, tick } from "./progress.svelte";
  import Tile from "./Tile.svelte";

  let { quest, card, main, wide }: { quest: Quest; card: CardData; main?: HTMLElement; wide: boolean } = $props();
  const book = $derived(store.book!);
  const status = $derived(stateOf(book, store.progress, quest));
  const names = (ids: string[]) => ids.map((id) => book.byId.get(id)).filter((q) => !!q);
  const previous = $derived(names(quest.prev.map(([id]) => id)));
  const next = $derived(names(quest.after ?? []));
  const rivals = $derived(names(quest.excl ?? []));

  const GOALS = 4;
  let more = $state<string[]>([...opened]);
  const isOpen = (key: string) => more.includes(`${quest.id}|${key}`);
  function expand(key: string) {
    opened.add(`${quest.id}|${key}`);
    more = [...opened];
  }
  const goals = $derived(quest.goals.length > GOALS && !isOpen("goals") ? quest.goals.slice(0, GOALS) : quest.goals);
  const ticked = (goal: Goal) => status === "done" || !!store.progress.goals[goal.id];
  const places = (goal: Goal) => goal.places ?? [];

  // Колонка длиннее текста: лишнее прячется под кнопку, как в образце
  let height = $state(0);
  let mainHeight = $state(0);
  let body: HTMLElement;
  let least = $state(0);
  $effect(() => {
    if (!main) return;
    const watch = new ResizeObserver(() => {
      mainHeight = main.offsetHeight;
      const second = body.querySelectorAll<HTMLElement>(":scope > .box")[quest.stages ? 2 : 1] ?? body.querySelector<HTMLElement>(":scope > .box:last-child");
      least = second ? second.offsetTop + second.offsetHeight + 72 : 0;
    });
    watch.observe(main);
    watch.observe(body);
    return () => watch.disconnect();
  });
  const limit = $derived(Math.max(mainHeight - 24 - 66, least));
  const cut = $derived(wide && !isOpen("side") && mainHeight > 0 && height > limit + 160);
</script>

{#snippet list(key: string, title: string, quests: Quest[])}
  {#if quests.length}
    <div class="r">
      {title}
      <div>
        {#each isOpen(key) ? quests : quests.slice(0, 1) as q (q.id)}<button class="to" data-go lang={tongue(pick(q))} title={t("link.quest")} onclick={() => app.openQuest(q)}>{t("text.quoted", { text: pick(q) })}</button>{/each}
        {#if quests.length > 1 && !isOpen(key)}
          <button class="more1" title={t("quest.more")} aria-label={t("quest.more")} onclick={() => expand(key)}><Icon name="down" size={16} color="#00b285" width={2} /></button>
        {/if}
      </div>
    </div>
  {/if}
{/snippet}

<aside>
  <div class={["body", cut && "cut"]} style:max-height={cut ? `${limit}px` : undefined}>
    <div bind:this={body} bind:offsetHeight={height}>
      <section class="box inf">
        {#if card.cover && images.on}<img class="cover" src={questPhoto(`3/${quest.id}/cover`, true)} alt="" width={card.cover[0]} height={card.cover[1]} draggable="false" />{/if}
        {#if quest.trader !== "story"}<div class="r">{t("quest.giver", { name: pick(book.traders.get(quest.trader)!) })}</div>{/if}
        <div class="r">{t("quest.modes")} <span class="all">{quest.season ? t("quest.season") : "ALL"}</span></div>
        {#if quest.req.length || quest.kappa || quest.coop || quest.faction}
          <div class="r">
            {t("quest.needs")}
            {#each quest.req as need, i (i)}<span class="lv">{pick(need)}</span>{/each}
            {#if quest.faction}<span class="lv">{t(`side.${quest.faction as "bear" | "usec"}`)}</span>{/if}
            {#if quest.kappa}
              <div class="ic">
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="3" fill="#00b285" /><path d="M6 8.5 8 6h8l2 2.5V18H6zM6 11h12M10 11v3h4v-3" fill="none" stroke="#1c1c1c" stroke-width="1.6" /></svg>
                <span>{t("quest.kappa")}</span>
              </div>
            {/if}
            {#if quest.coop}
              <div class="ic">
                <svg width="24" height="24" viewBox="0 0 18 18" fill="#cfcfcf" aria-hidden="true"><circle cx="6" cy="6" r="2.7" /><circle cx="12.5" cy="6.5" r="2.2" /><path d="M1 15c0-3.5 2-5 5-5s5 1.5 5 5zM12 15c0-2-.4-3.4-1.3-4.5 3.3-.8 6.3.6 6.3 4.5z" /></svg>
                <span>{pick(quest.coop)}</span>
              </div>
            {/if}
          </div>
        {/if}
        {@render list("previous", t("quest.previous"), previous)}
        {@render list("next", t("quest.next"), next)}
        {@render list("rivals", t("quest.rivals"), rivals)}
      </section>

      {#if quest.stages}<Stages {quest} />{/if}

      {#if quest.goals.length || quest.need?.length || quest.hunt?.length}
        <section class="box">
          <h2>{t("quest.goals")}</h2>
          {#each goals as goal (goal.id)}
            {const at = $derived(places(goal))}
            <div class="g">
              <button class={["goal", ticked(goal) && "done"]} role="checkbox" aria-checked={ticked(goal)} disabled={status === "done"} data-goal={goal.id} onclick={() => tick(quest, goal)}>
                <Icon name="goal" color={ticked(goal) ? "#00b285" : "#ffc165"} />
                <span lang={tongue(pick(goal))}>{pick(goal)}{#if goal.opt}<i lang={lang()}>{t("goal.optional")}</i>{/if}</span>
              </button>
              {#if at.length}<button class="where" data-go title={t("card.show")} aria-label={t("card.show")} onclick={() => app.showPlaces(at, quest, pick(goal))}><Icon name="pin" size={18} /></button>{/if}
            </div>
          {/each}
          {#if goals.length < quest.goals.length}<button class="more" onclick={() => expand("goals")}>{t("quest.showMore")} <Icon name="down" size={16} width={2} /></button>{/if}
          {#if quest.hunt?.length}
            <h3>{t("quest.hunt")}</h3>
            <div class="hunt">{#each [...new Set(quest.hunt)] as id (id)}<button class="to" data-go data-hunt={id} lang={tongue(pick(itemName(id)))} title={t("link.item")} onclick={() => app.openOverlay({ item: id })}>{pick(itemName(id))}</button>{/each}</div>
          {/if}
          {#if quest.need?.length}
            <div class="cn">
              {#each quest.need as [id, short, one, mark, more], i (i)}
                {const n = $derived(more ?? one)}
                <div class="c" title={mark === "G" ? t("goal.fir") : undefined}>
                  <Tile {id} {short} right note="{store.progress.counts[countKey(quest, i)] ?? 0} / {n}" />
                  {#if mark}<span class="fir"><Icon name="goal" size={17} color={mark === "G" ? "#4fd08a" : "#fff"} width={1.8} /></span>{/if}
                  <button class="step" aria-label={t("count.add")} onclick={() => count(quest, i, stepOf(n))}>+</button><button class="step less" aria-label={t("count.less")} onclick={() => count(quest, i, -stepOf(n))}>−</button>
                </div>
              {/each}
            </div>
          {/if}
        </section>
      {/if}

      {#each card.panels as panel, i (i)}
        {#if panel.str?.length || panel.items?.length || (panel.h === "reward" && card.unlocks.length)}
          <section class="box">
            <h2>{t(`panel.${panel.h}`)}</h2>
            {#each panel.str ?? [] as [kind, text], n (n)}
              <div class="a">{#if kind === "xp"}<b>EXP:</b>{:else if kind === "rep"}<b>REP:</b>{:else}<Icon name={kind === "money" ? "money" : "gift"} size={18} color="#ffc165" />{/if}<span>{pick(full(text))}</span></div>
            {/each}
            {#if panel.items?.length}
              <div class={["tiles", panel.h !== "reward" && "far"]}>
                {#each panel.items as [id, n], k (k)}<Tile {id} note={panel.h === "reward" || n > 1 ? `x${n}` : ""} />{/each}
              </div>
            {/if}
            {#if panel.h === "reward"}
              {#each card.unlocks as unlock, k (k)}
                <div class="un">
                  <h3>{unlock.early ? t(`early.${unlock.h}`) : t(`unlock.${unlock.h}`)}</h3>
                  {#each unlock.u as row, r (r)}
                    <div class="u"><Tile id={row.i} note="x{row.n}" /><Icon name="next" color="#00b285" width={2.6} /><From {row} size={84} /></div>
                  {/each}
                </div>
              {/each}
            {/if}
          </section>
        {/if}
      {/each}
    </div>
    {#if cut}<button class="wide" onclick={() => expand("side")}>{t("quest.showMore")} <Icon name="down" width={2} /></button>{/if}
  </div>
  <Marks {quest} />
</aside>

<style>
  .hunt {
    margin-bottom: 12px;
  }
  aside {
    font-size: 14px;
    line-height: 20px;
    color: #fff;
  }
  .body {
    position: relative;
  }
  .cut {
    overflow: hidden;
    margin-bottom: 16px;
    border-radius: 5px;
  }
  .wide {
    position: absolute;
    inset: auto 0 0;
    height: 80px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    font-size: 20px;
    color: var(--green);
    background: linear-gradient(#2a2a2a00, #363636 40%);
  }
  .box {
    padding: 24px 16px;
    margin-bottom: 16px;
  }
  .cover {
    float: right;
    display: block;
    width: 96px;
    height: auto;
    margin: 0 0 8px 10px;
  }
  .r {
    margin-bottom: 12px;
  }
  .r:last-child {
    margin-bottom: 0;
  }
  .to {
    color: var(--sand);
    text-align: left;
  }
  .to:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .to + .to {
    display: block;
    margin-top: 4px;
  }
  .all {
    margin-left: 8px;
    padding: 0 4px;
    border: 1px solid var(--green);
    border-radius: 4px;
    color: var(--green);
    font-size: 12px;
  }
  .lv {
    display: inline-block;
    margin: 0 0 4px 8px;
    padding: 4px 11px;
    border-radius: 3px;
    background: #383838;
  }
  .ic {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-top: 8px;
  }
  .ic svg {
    flex: none;
  }
  .more1 {
    display: inline-grid;
    place-items: center;
    width: 24px;
    height: 24px;
    margin-left: 8px;
    border-radius: 3px;
    background: #383838;
    vertical-align: middle;
  }
  .g {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-bottom: 10px;
  }
  .goal {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 12px;
    align-items: center;
    text-align: left;
  }
  .goal:disabled {
    cursor: default;
  }
  .goal span {
    min-width: 0;
    overflow-wrap: break-word;
  }
  .goal:hover:not(:disabled) span {
    color: var(--orange);
  }
  .goal.done span {
    color: var(--muted);
    text-decoration: line-through;
  }
  .goal i {
    margin-left: 6px;
    font-style: normal;
    color: var(--muted);
  }
  .where {
    flex: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 3px;
    color: #aaa;
  }
  .where:hover {
    background: #383838;
    color: var(--orange);
  }
  .more {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    width: 100%;
    color: var(--green);
  }
  .cn {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
  }
  .c {
    position: relative;
    width: 100px;
    padding: 8px 8px 10px;
    background: #1f1f1f;
  }
  .fir {
    position: absolute;
    left: 13px;
    top: 72px;
    line-height: 0;
    filter: drop-shadow(0 0 2px #000);
    pointer-events: none;
  }
  .step {
    width: 24px;
    height: 24px;
    margin: 8px 4px 0 0;
    border-radius: 3px;
    background: var(--green);
    color: #fff;
    font-size: 18px;
    line-height: 22px;
    font-weight: 700;
  }
  .step:hover {
    filter: brightness(1.15);
  }
  .less {
    margin-left: 3px;
    background: var(--red);
  }
  .a {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-bottom: 10px;
  }
  .a b {
    color: var(--orange);
    font-weight: 600;
  }
  .tiles {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .far {
    gap: 10px 22px;
  }
  .un {
    margin-top: 10px;
    padding-top: 20px;
    border-top: 1px solid #444;
  }
  .un:first-of-type {
    margin-top: 10px;
  }
  .un h3 {
    margin: 0 0 16px;
    font-size: 14px;
    line-height: 16px;
    font-weight: 600;
    color: #bdbdbd;
  }
  .u {
    display: flex;
    align-items: center;
    gap: 22px;
    margin-bottom: 16px;
  }
  .u:last-child {
    margin-bottom: 0;
  }
</style>
