<script lang="ts">
  // Этапы квеста: где игрок сейчас, что пройдено и что впереди
  import { app, settings } from "../app.svelte";
  import { pick, t, tongue } from "../i18n.svelte";
  import { full, type Goal, nowStages, type Quest, stageAt, stateOf, stepsOf, tasksOf, wayOf } from "./book";
  import Icon from "./Icon.svelte";
  import { choose, goTo, pass, stepBack, store } from "./progress.svelte";

  let { quest }: { quest: Quest } = $props();
  const stages = $derived(quest.stages!);
  const over = $derived(stateOf(store.book!, store.progress, quest) === "done");
  const way = $derived(wayOf(store.progress, quest));
  const steps = $derived(stepsOf(store.progress, quest));
  const at = $derived(over ? stages.length : stageAt(store.progress, quest));
  const now = $derived(over ? [] : nowStages(store.progress, quest));
  const goals = $derived(new Map(tasksOf(quest).map((g) => [g.id, g])));
  const goalsOf = (i: number) => stages[i].goals.map((id) => goals.get(id)).filter((g): g is Goal => !!g);
  const placesOf = (i: number) => goalsOf(i).flatMap((g) => g.places ?? []);
  const nameOf = (i: number, n: number) => (stages[i].ru ? pick(full(stages[i] as { ru: string })) : t("stage.step", { n: n + 1 }));
  /** Чей это этап, пока путь не выбран */
  const forWhom = (i: number) => (way || !stages[i].only ? "" : quest.ways!.filter((w) => stages[i].only!.includes(w.id)).map(pick).join(", "));
  const all = $derived(settings.allStages.includes(quest.id));
  const toggleAll = () => (settings.allStages = all ? settings.allStages.filter((id) => id !== quest.id) : [...settings.allStages, quest.id]);
</script>

<section class="box" data-stages={quest.id} data-stage={at}>
  <h2>{t("stage.title")}</h2>
  {#if quest.ways}
    <div class="ways" role="group" aria-label={t("stage.way")}>
      <p>{t(way ? "stage.way" : "stage.wayPick")}</p>
      {#each quest.ways as w (w.id)}<button data-way={w.id} aria-pressed={way === w.id} disabled={over} onclick={() => choose(quest, way === w.id ? null : w.id)}>{pick(w)}</button>{/each}
    </div>
  {/if}
  <ol>
    {#each steps as i, n (i)}
      {const current = $derived(now.includes(i))}
      {const passed = $derived(over || (!current && i < at))}
      <li class={[current && "now", passed && "passed"]} aria-current={current ? "step" : undefined}>
        <button class="name" data-stage-go={i} disabled={over} title={over || current ? undefined : t("stage.go")} onclick={() => goTo(quest, i)}>
          <span class="n">{#if passed}<svg viewBox="0 0 12 12" aria-label={t("stage.passed")}><path d="m2 6.5 2.8 2.8L10 3.5" /></svg>{:else}{n + 1}{/if}</span>
          <span class="text">
            <span lang={tongue(nameOf(i, n))}>{nameOf(i, n)}</span>
            {#if forWhom(i)}<small>{forWhom(i)}</small>{/if}
            {#if !stages[i].ru}{#each goalsOf(i) as goal (goal.id)}<small class="goal" title={pick(goal)} lang={tongue(pick(goal))}>{pick(goal)}</small>{/each}{/if}
          </span>
        </button>
        {#if placesOf(i).length}<button class="where" data-go title={t("card.show")} aria-label={t("card.show")} onclick={() => app.showPlaces(placesOf(i), quest, nameOf(i, n))}><Icon name="pin" size={18} /></button>{/if}
      </li>
    {/each}
  </ol>
  {#if !over}
    {#if at >= stages.length}<p class="end">{t("stage.end")}</p>{:else}<button class="pass" data-stage-pass onclick={() => pass(quest)}>{t("stage.pass")}</button>{/if}
    {#if steps.some((i) => i < at)}<button class="back" data-stage-back onclick={() => stepBack(quest)}>{t("stage.back")}</button>{/if}
    <button class="all" role="switch" aria-checked={all} data-stage-all onclick={toggleAll}><i></i>{t("stage.all")}</button>
  {/if}
</section>

<style>
  .box {
    padding: 24px 16px;
    margin-bottom: 16px;
  }
  ol {
    margin: 0 0 14px;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 -8px;
    padding: 0 8px;
    border-radius: 4px;
  }
  li.now {
    background: #343434;
  }
  .name {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 10px;
    padding: 7px 0;
    text-align: left;
    color: #bdbdbd;
  }
  .now .name {
    color: #fff;
    font-weight: 600;
  }
  .passed .name {
    color: var(--muted);
  }
  .name:hover:not(:disabled) {
    color: var(--orange);
  }
  .name:disabled {
    cursor: default;
  }
  .n {
    flex: none;
    width: 20px;
    text-align: right;
    color: #8f8f8f;
    font-weight: 400;
  }
  .n svg {
    width: 14px;
    vertical-align: -2px;
    fill: none;
    stroke: var(--green);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .text {
    min-width: 0;
    overflow-wrap: break-word;
  }
  small {
    display: block;
    font-size: 13px;
    line-height: 18px;
    font-weight: 400;
    color: var(--muted);
  }
  /* Цели целиком видно у текущего шага и ниже, в списке целей */
  li:not(.now) .goal {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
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
    background: #444;
    color: var(--orange);
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 14px;
  }
  .ways p {
    width: 100%;
    margin: 0;
    color: var(--muted);
  }
  .ways button {
    padding: 5px 10px;
    border-radius: 3px;
    background: #383838;
    color: #dcdcdc;
    text-align: left;
  }
  .ways button:hover:not(:disabled) {
    background: #454545;
  }
  .ways button[aria-pressed="true"] {
    background: #5a5344;
    color: #fff;
  }
  .pass {
    width: 100%;
    height: 38px;
    border-radius: 3px;
    background: #383838;
    color: #fff;
    font-weight: 600;
  }
  .pass:hover {
    background: #454545;
  }
  .end {
    margin: 0;
    color: var(--muted);
  }
  .back {
    display: block;
    margin-top: 10px;
    color: var(--sand);
  }
  .back:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .all {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 12px;
    text-align: left;
    color: #bdbdbd;
  }
  .all:hover {
    color: #fff;
  }
  .all i {
    flex: none;
    width: 30px;
    height: 16px;
    border-radius: 8px;
    background: #4a4a4a;
    position: relative;
  }
  .all i::after {
    content: "";
    position: absolute;
    left: 2px;
    top: 2px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #cfcfcf;
  }
  .all[aria-checked="true"] i {
    background: var(--green);
  }
  .all[aria-checked="true"] i::after {
    left: 16px;
  }
</style>
