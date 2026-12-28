<script lang="ts">
  import type { Page } from "./pages";
  import Icon from "./quests/Icon.svelte";
  import Trader from "./quests/Trader.svelte";
  let { page, size = 18 }: { page: Page; size?: number } = $props();
</script>

{#if page.quest}<span><Trader id={page.quest.trader} {size} /></span>{:else}<Icon name={page.icon} {size} width={1.6} />{/if}

<style>
  span {
    display: flex;
    flex: none;
    border-radius: 4px;
    overflow: hidden;
  }
</style>
