<script lang="ts">
  import { pick, t } from "../i18n.svelte";
  import { store, undo } from "./progress.svelte";
  let { ondismiss }: { ondismiss: () => void } = $props();
  const n = $derived(store.notice);
</script>

<div class="toast surface" role="status">
  {#if store.trouble}
    <span class="warn">{t(`progress.${store.trouble}`)}</span>
  {:else if n}
    <span>{pick(n.quest)}: {t(n.mark ? `state.${n.mark}` : "mark.cleared")}</span>
    <button class="link" onclick={undo}>{t("action.undo")}</button>
  {/if}
  <button class="close" aria-label={t("action.close")} onclick={ondismiss}>×</button>
</div>

<style>
  .toast {
    position: absolute;
    left: 50%;
    bottom: 40px;
    z-index: 1;
    translate: -50% 0;
    display: flex;
    gap: 14px;
    align-items: center;
    max-width: calc(100% - 140px);
    padding: 8px 10px 8px 16px;
    box-shadow: 0 6px 24px #0008;
  }
  .link {
    color: var(--green);
  }
  .warn {
    color: var(--orange);
  }
  .close {
    padding: 0 6px;
    font-size: 19px;
    line-height: 1;
    color: var(--muted);
  }
</style>
