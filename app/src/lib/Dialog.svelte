<script lang="ts">
  import type { Snippet } from "svelte";
  import { t } from "./i18n.svelte";

  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="dialog surface" role="dialog" aria-label={title}>
    <h2>{title}</h2>
    {@render children()}
    <button class="primary" onclick={onclose}>{t("action.close")}</button>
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
  .dialog {
    width: 720px;
    max-width: calc(100% - 24px);
    max-height: calc(100% - 24px);
    overflow-y: auto;
    padding: 16px 26px 18px;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 23px;
    font-weight: 600;
  }
  .dialog :global(h3) {
    margin: 13px 0 4px;
    font-size: 16px;
    font-weight: 600;
  }
  .dialog :global(p) {
    margin: 0 0 6px;
    color: #dcdcdc;
  }
  .primary {
    margin-top: 14px;
  }
</style>
