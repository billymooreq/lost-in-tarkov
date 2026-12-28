<script lang="ts">
  // Число квестов «делаю сейчас». Нет квестов: нет и значка
  import { t } from "./i18n.svelte";
  let { names }: { names: string[] } = $props();
</script>

{#if names.length}
  <span class="badge" title={`${t("state.active")}: ${names.join(", ")}`}>{names.length}</span>
{/if}

<style>
  .badge {
    flex: none;
    min-width: 20px;
    padding: 0 6px;
    border-radius: 10px;
    background: var(--now);
    box-shadow: 0 0 8px #ffd83a70;
    color: #1b1804;
    font-size: 13px;
    line-height: 20px;
    font-weight: 700;
    text-align: center;
  }
</style>
