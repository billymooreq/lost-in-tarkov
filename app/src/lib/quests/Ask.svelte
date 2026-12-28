<script lang="ts">
  import { pick, t } from "../i18n.svelte";
  import type { Plan } from "./book";
  import { answer, store } from "./progress.svelte";

  let { plan }: { plan: Plan } = $props();
  const book = $derived(store.book!);
  const fails = $derived(plan.fails.map((id) => pick(book.get(id))));
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={(e) => e.target === e.currentTarget && answer(false)}>
  <div class="ask surface" role="alertdialog" aria-label={pick(plan.quest)}>
    <h2>{pick(plan.quest)}</h2>
    <p class="warn">{t("ask.fails")}</p>
    <ul>{#each fails as name, i (i)}<li>{name}</li>{/each}</ul>
    <div class="buttons">
      <button class="primary" onclick={() => answer(true)}>{t("ask.anyway")}</button>
      <button class="plain" onclick={() => answer(false)}>{t("action.cancel")}</button>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    place-items: center;
    background: var(--shade, #0b0d0fb0);
  }
  .ask {
    width: 480px;
    max-height: calc(100% - 40px);
    overflow-y: auto;
    padding: 22px 24px;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 21px;
    font-weight: 600;
  }
  p {
    margin: 10px 0 4px;
  }
  .warn {
    color: var(--orange);
  }
  ul {
    max-height: 170px;
    overflow-y: auto;
    margin: 0;
    padding-left: 20px;
    color: var(--muted);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 18px;
  }
  .plain {
    padding: 6px 13px;
    border: 1px solid var(--line);
    border-radius: 4px;
  }
  .plain:hover {
    border-color: var(--muted);
  }
</style>
