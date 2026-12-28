<script lang="ts">
  // Кнопки состояния: повторное нажатие снимает отметку
  import { t } from "../i18n.svelte";
  import { allDone, type Mark, type Quest, stateOf } from "./book";
  import { setMark, store } from "./progress.svelte";

  let { quest }: { quest: Quest } = $props();
  const MARKS: Mark[] = ["active", "done", "failed"];
  const state = $derived(stateOf(store.book!, store.progress, quest));
</script>

{#if state === "active" && allDone(store.progress, quest)}<p>{t("quest.ready")}</p>{/if}
<div class="marks" role="group" aria-label={t("quest.state")}>
  {#each MARKS as mark (mark)}
    <button class={mark} data-mark={mark} aria-pressed={state === mark} onclick={() => setMark(quest, store.progress.quests[quest.id] === mark ? null : mark)}>{t(`mark.${mark}`)}</button>
  {/each}
</div>

<style>
  .marks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  button {
    height: 42px;
    border-radius: 3px;
    background: #383838;
    color: #dcdcdc;
    font-weight: 600;
  }
  button:hover {
    background: #454545;
  }
  .failed {
    grid-column: 1 / -1;
    height: 34px;
    background: none;
    border: 1px solid #444;
    color: var(--muted);
  }
  .active[aria-pressed="true"] {
    background: var(--now);
    color: #1b1804;
  }
  .done[aria-pressed="true"] {
    background: #00855f;
    color: #fff;
  }
  .failed[aria-pressed="true"] {
    background: #a83f3f;
    border-color: #a83f3f;
    color: #fff;
  }
  p {
    margin: 0 0 8px;
    font-size: 14px;
    color: var(--green);
  }
</style>
