<script lang="ts">
  // Поверх экрана: карточка предмета или список карт с контейнером
  import { app, type Overlay } from "../app.svelte";
  import Dialog from "../Dialog.svelte";
  import { pick, t } from "../i18n.svelte";
  import ItemCard from "./ItemCard.svelte";
  import { itemOf, loadItems } from "./items.svelte";
  import { loadBook } from "./progress.svelte";

  let { overlay }: { overlay: Overlay } = $props();
  void loadItems();
  void loadBook();
  const id = $derived("item" in overlay ? overlay.item : null);
  const box = $derived("box" in overlay ? overlay.box : null);
  const item = $derived(id ? itemOf(id) : undefined);
</script>

{#if box}
  <Dialog title={box.t} onclose={() => app.closeOverlay()}>
    {#if box.maps?.length}
      <p>{t("box.where")}</p>
      <div class="maps">
        {#each box.maps as m (m)}<button class="action" data-go onclick={() => app.showOnMap({ map: m, places: [], quest: null, layer: box.layer, title: box.t })}>{pick(app.mapName(m))}</button>{/each}
      </div>
    {:else}<p>{t("box.none")}</p>{/if}
  </Dialog>
{:else if id && item}
  <ItemCard {id} {item} />
{/if}

<style>
  .maps {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
</style>
