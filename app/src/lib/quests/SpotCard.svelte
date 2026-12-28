<script lang="ts">
  import { app } from "../app.svelte";
  import FloatCard from "../FloatCard.svelte";
  import { viewer } from "../lightbox.svelte";
  import type { Point } from "../geo";
  import { lang, pick, t } from "../i18n.svelte";
  import { captionOf, hasCaption, images, questShot } from "../images.svelte";
  import { KINDS } from "../kinds";
  import type { Elsewhere } from "../floors";
  import FloorLine from "../FloorLine.svelte";
  import { full, nowStages, type Quest, type Spot, stateOf, stepsOf } from "./book";
  import { pass, setMark, store, tick } from "./progress.svelte";

  let { spot, unsure, floor, storey, anchor, insets, onclose }: { spot: Spot; /** этаж не точно */ unsure: boolean; /** точка на другом этаже */ floor: Elsewhere | null; storey: -1 | 0 | 1; anchor: Point; insets: { left: number; right: number }; onclose: () => void } = $props();
  const book = $derived(store.book!);
  const shots = $derived(images.on ? (spot.place.shots ?? []).map((f) => questShot(f, lang() === "ru" && hasCaption(f) ? captionOf(f) : pick(spot.tasks[0].goals[0]))) : []);
  const LIMIT = 6;
  /** Этап, к которому относится точка: текущий, а если точка не его, то ближайший из своих */
  function stageOf(quest: Quest, goals: string[]) {
    if (!quest.stages) return null;
    if (goals.every((id) => quest.unsure?.includes(id))) return { name: t("stage.unsure"), now: false };
    const steps = stepsOf(store.progress, quest);
    const mine = steps.filter((i) => quest.stages![i].goals.some((id) => goals.includes(id)));
    if (!mine.length) return null;
    const current = nowStages(store.progress, quest);
    const at = mine.find((i) => current.includes(i)) ?? mine[0];
    const stage = quest.stages[at];
    return { name: stage.ru ? pick(full(stage as { ru: string })) : t("stage.of", { n: steps.indexOf(at) + 1, count: steps.length }), now: current.includes(at) };
  }
</script>

<FloatCard {anchor} {insets} color={KINDS[spot.group].color} label={pick(spot.tasks[0].quest)}>
  <button class="close" aria-label={t("action.close")} onclick={onclose}>
    <svg viewBox="0 0 12 12"><path d="m2 2 8 8M10 2l-8 8" /></svg>
  </button>
  {#each spot.tasks.slice(0, LIMIT) as { quest, goals, fac } (quest.id + (fac ?? ""))}
    {const state = $derived(stateOf(book, store.progress, quest))}
    {const stage = $derived(stageOf(quest, goals.map((g) => g.id)))}
    <section>
      <header>
        <button class="link" data-go title={t("quest.open")} onclick={() => app.openQuest(quest)}>{pick(quest)}</button>
        <button class={["now", state === "active" && "on"]} aria-pressed={state === "active"} onclick={() => setMark(quest, state === "active" ? null : "active")}>{t("state.active")}</button>
        {#if fac}<small>{t(`side.${fac as "bear" | "usec"}`)}</small>{/if}
      </header>
      {#each goals as goal (goal.id)}
        <label>
          <input type="checkbox" checked={state === "done" || !!store.progress.goals[goal.id]} onchange={() => tick(quest, goal)} />
          <span>{pick(goal)}</span>
        </label>
      {/each}
      {#if stage}
        <div class="stage" data-spot-stage={stage.now}>
          <span><small>{t("stage.one")}</small> {stage.name}</span>
          {#if stage.now && state !== "done"}<button data-stage-pass onclick={() => pass(quest)}>{t("stage.pass")}</button>{/if}
        </div>
      {/if}
    </section>
  {/each}
  {#if spot.tasks.length > LIMIT}<p>{t("spot.more", { count: spot.tasks.length - LIMIT })}</p>{/if}
  {#if spot.place.r}<p>{t("spot.rough", { meters: spot.place.r })}</p>{/if}
  {#if spot.place.edge}<p>{t("card.edge")}</p>{/if}
  <FloorLine {floor} {storey} />
  {#if unsure}<p>{t("spot.floorUnsure")}</p>{/if}
  {#if shots.length}
    <div class="shots">
      {#each shots as shot, i (shot.src)}<button title={t("photo.open")} aria-label={t("photo.open")} onclick={() => viewer.open(shots, i)}><img src={shot.thumb} alt={shot.name} loading="lazy" /></button>{/each}
    </div>
  {/if}
</FloatCard>

<style>
  .close {
    float: right;
    padding: 7px 4px;
    color: var(--muted);
  }
  .close:hover {
    color: var(--text);
  }
  .close svg {
    display: block;
    width: 12px;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  section + section {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  header .link {
    font-size: 17px;
    font-weight: 600;
    text-align: left;
  }
  header small {
    color: var(--muted);
  }
  label {
    display: flex;
    gap: 9px;
    margin-top: 6px;
    line-height: 1.3;
    cursor: pointer;
  }
  input {
    flex: none;
    width: 17px;
    height: 17px;
    margin: 1px 0 0;
    accent-color: var(--green);
  }
  p {
    margin: 8px 0 0;
    font-size: 14px;
    color: var(--muted);
  }
  .now {
    flex: none;
    margin-left: auto;
    padding: 4px 9px;
    border-radius: 3px;
    background: #383838;
    font-size: 13px;
  }
  .now.on {
    background: var(--now);
    color: #1b1804;
    font-weight: 600;
  }
  .stage {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: 10px;
    font-size: 14px;
    line-height: 1.3;
  }
  .stage small {
    color: var(--muted);
  }
  .stage button {
    flex: none;
    padding: 5px 10px;
    border-radius: 3px;
    background: #383838;
  }
  .stage button:hover {
    background: #454545;
  }
  .shots button {
    cursor: zoom-in;
  }
  img {
    display: block;
    width: 100%;
    border-radius: 4px;
  }
  .shots {
    display: grid;
    gap: 8px;
    margin-top: 10px;
  }
</style>
