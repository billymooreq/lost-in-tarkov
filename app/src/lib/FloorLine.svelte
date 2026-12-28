<script lang="ts">
  // Строка карточки: точка стоит на другом этаже. Нажатие открывает его
  import type { Elsewhere } from "./floors";
  import { pick, t } from "./i18n.svelte";

  let { floor, storey = 0 }: { floor: Elsewhere | null; /** выше или ниже входа в дом, этажа на карте нет */ storey?: -1 | 0 | 1 } = $props();
</script>

{#if floor}
  <button class="floor" data-floor-line title={t("card.floorGo")} onclick={floor.open}>
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 13h4v-3h4V7h4V4" /></svg>
    <span>{floor.names.map(pick).join(", ")}</span>
  </button>
{:else if storey}
  <p data-storey>{t(storey > 0 ? "storey.line.up" : "storey.line.down")}</p>
{/if}

<style>
  .floor {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
    color: var(--sand);
    text-align: left;
  }
  .floor:hover {
    color: #fff;
  }
  .floor span {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  svg {
    flex: none;
    width: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
  }
</style>
