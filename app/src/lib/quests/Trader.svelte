<script lang="ts">
  // Портрет торговца с уровнем лояльности в углу
  import { iconUrl } from "../api";
  import { pick } from "../i18n.svelte";
  import { store } from "./progress.svelte";
  let { id, level = 0, size = 84 }: { id: string; level?: number; size?: number } = $props();
  const ROMAN = ["", "I", "II", "III", "IV"];
  const name = $derived(pick(store.book!.traders.get(id)!));
</script>

<span class="trader" title={name} style:width="{size}px" style:height="{size}px">
  {#if id === "story"}
    <svg viewBox="0 0 216 216" aria-hidden="true"><path d="M108 62c-20-16-46-18-68-14v106c22-4 48-2 68 14 20-16 46-18 68-14V48c-22-4-48-2-68 14zv106" /></svg>
  {:else}
    <img src={iconUrl(`trader-${id}`)} alt={name} loading="lazy" draggable="false" />
  {/if}
  {#if level}<b>{ROMAN[level]}</b>{/if}
</span>

<style>
  .trader {
    position: relative;
    display: inline-block;
    flex: none;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  svg {
    display: block;
    fill: none;
    stroke: #fff;
    stroke-width: 9;
    stroke-linejoin: round;
  }
  b {
    position: absolute;
    left: 0;
    top: 0;
    min-width: 18px;
    height: 18px;
    background: #c9ccc8;
    color: #222;
    font: 700 11px/18px Georgia, serif;
    text-align: center;
  }
</style>
