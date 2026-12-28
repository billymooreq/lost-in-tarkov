<script lang="ts">
  // Текст карточки: {3} это ссылка номер 3
  import type { Link, Quest } from "./book";
  import { follow, titleOf } from "./follow";
  import Icon from "./Icon.svelte";

  let { text, links, quest }: { text: string; links: Link[]; quest: Quest } = $props();
  const parts = $derived(text.split(/\{(\d+)\}/));
  /** Ссылка на карту отдельной строкой: рядом булавка, как в образце */
  const alone = $derived(parts.length === 3 && !parts[0].trim() && !parts[2].trim());
</script>

{#each parts as part, i (i)}{#if i % 2}{const link = $derived(links[+part])}<button
      class={["to", link.k]} data-go data-link={part} title={titleOf(link)} onclick={() => follow(link, quest)}>{link.t}</button
    >{#if alone && link.k === "map"}<span class="pin"><Icon name="pin" size={19} color="#aaa" /></span>{/if}{:else}{part}{/if}{/each}

<style>
  .to {
    display: inline;
    text-align: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
    user-select: text;
  }
  .to:hover {
    text-decoration-thickness: 2px;
  }
  .map {
    color: var(--orange);
  }
  .item,
  .box {
    color: #fff;
  }
  .quest,
  .section {
    color: var(--sand);
  }
  .pin {
    margin-left: 12px;
  }
  .pin :global(svg) {
    vertical-align: -4px;
  }
</style>
