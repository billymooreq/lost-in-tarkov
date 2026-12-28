<script lang="ts">
  import { t } from "./i18n.svelte";
  import type { State } from "./quests/book";
  import { STATE_SIGN } from "./quests/icons";
  let { state, size = 15 }: { state: State; size?: number } = $props();
</script>

<svg class={state} width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={t(`state.${state}`)}><path d={STATE_SIGN[state]} /></svg>

<style>
  svg {
    flex: none;
    fill: none;
    stroke: #8b8b8b;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .open {
    stroke: #cfcfcf;
  }
  .active {
    stroke: var(--now);
  }
  .done {
    stroke: var(--green);
  }
  .failed {
    stroke: var(--red);
  }
</style>
