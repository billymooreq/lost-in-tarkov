<script lang="ts">
  // Поверх игры вместо левой панели только название карты. Щелчок открывает список карт
  import Badge from "../Badge.svelte";
  import type { CatalogEntry } from "../config";
  import { pick, t } from "../i18n.svelte";
  import { store } from "../quests/progress.svelte";

  let { map, catalog, onmap }: { map: CatalogEntry; catalog: CatalogEntry[]; onmap: (id: string) => void } = $props();
  let open = $state(false);
  let root: HTMLElement;
  const workOn = (id: string) => (store.work?.maps.get(id) ?? []).map((quest) => pick(quest));

  function key(event: KeyboardEvent) {
    if (!open || event.key !== "Escape") return;
    event.stopImmediatePropagation();
    open = false;
  }
</script>

<svelte:window onkeydowncapture={key} onpointerdowncapture={(e) => open && !root.contains(e.target as Node) && (open = false)} />

<div class={["name", open ? "surface" : "faint"]} bind:this={root}>
  <button class="now" aria-expanded={open} title={t("map.pick")} onclick={() => (open = !open)}>{pick(map.name)}<Badge names={workOn(map.id)} /></button>
  {#if open}
    <nav>
      {#each catalog as m (m.id)}
        <button
          class={m.id === map.id ? "current" : ""}
          onclick={() => {
            open = false;
            onmap(m.id);
          }}><span>{pick(m.name)}</span><Badge names={workOn(m.id)} /></button
        >
      {/each}
    </nav>
  {/if}
</div>

<style>
  .name {
    position: absolute;
    top: 12px;
    left: 12px;
    max-height: calc(100% - 24px);
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding: 6px 14px;
    text-align: left;
    white-space: nowrap;
  }
  .now {
    font-size: 19px;
    font-weight: 600;
  }
  nav button:hover {
    background: var(--panel-2);
  }
  .current {
    color: var(--green);
    font-weight: 600;
  }
</style>
