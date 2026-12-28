<script lang="ts">
  // Где взять: торговец с лояльностью или станция убежища. line: одной строкой
  import { pick, t } from "../i18n.svelte";
  import type { From } from "./book";
  import { store } from "./progress.svelte";
  import Trader from "./Trader.svelte";

  let { row, line = false, size = 62 }: { row: From; line?: boolean; size?: number } = $props();
  const ROMAN = ["", "I", "II", "III", "IV"];
  const bench = $derived(row.b ? t(`bench.${row.b}`) : t("bench.any"));
  const level = $derived(row.b ? row.l : row.bench);
</script>

{#if line}
  {row.tr ? pick(store.book!.traders.get(row.tr)!) : bench}{#if row.tr && row.l}<b>{ROMAN[row.l]}</b>{:else if level}{`, ${t("bench.level", { level })} `}{/if}
{:else if row.tr}
  <Trader id={row.tr} level={row.l} {size} />
{:else}
  <span class="bench">
    <svg width="48" height="48" viewBox="0 0 28 28" fill="none" stroke="#00b285" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2 25 8v12l-11 6-11-6V8z" fill="#383838" stroke="none" /><path d="m9 9 10 10M19 9 9 19M9 9c-1 2 0 4 2 4M17 9l2 2" /></svg>
    <span>{bench}{#if level}<br />{t("bench.level", { level })}{/if}</span>
  </span>
{/if}

<style>
  b {
    display: inline-block;
    min-width: 15px;
    height: 15px;
    margin: 0 8px;
    background: #cfd2ce;
    color: #222;
    font: 700 9px/15px Georgia, serif;
    text-align: center;
  }
  .bench {
    display: grid;
    justify-items: center;
    font-size: 14px;
    line-height: 18px;
    text-align: center;
  }
</style>
