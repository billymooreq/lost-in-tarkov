<script lang="ts">
  import type { Note } from "./api";
  import { pick, t } from "./i18n.svelte";
  import StepIcon from "./StepIcon.svelte";

  interface Props {
    note: Note;
    /** шаг, который сейчас показан на карте */
    shown?: number | null;
    /** нажата кнопка «Показать на карте» у шага, null: вернуться к выходу */
    onshow?: (step: number | null) => void;
  }
  let { note, shown = null, onshow }: Props = $props();
</script>

{#if note.steps.length}
  <ul>
    {#each note.steps as step, i (i)}
      <li>
        <StepIcon icon={step.icon} />
        <div>
          {pick(step)}
          {#if step.at && onshow}
            <button class="link" onclick={() => onshow(shown === i ? null : i)}>
              {t(shown === i ? "card.back" : "card.show")}
            </button>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
{/if}
{#each note.facts as fact, i (i)}
  <p>{pick(fact)}</p>
{/each}

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 9px;
  }
  li {
    display: flex;
    gap: 9px;
    line-height: 1.3;
  }
  li button {
    display: block;
    margin-top: 2px;
    font-size: 14px;
    color: var(--orange);
  }
  p {
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--muted);
  }
</style>
