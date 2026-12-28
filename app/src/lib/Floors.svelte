<script lang="ts">
  import Badge from "./Badge.svelte";
  import type { MapConfig } from "./config";
  import { type FloorId, floorName, floorOrder } from "./floors";
  import { pick, t } from "./i18n.svelte";

  interface Props {
    config: MapConfig;
    floor: FloorId;
    /** этаж → квесты «делаю сейчас» на нём */
    work: Map<FloorId, string[]>;
    /** этаж под курсором, undefined: курсора здесь нет */
    peek: FloorId | undefined;
    width: number;
    /** еле заметный: поверх игры, пока на него не навели */
    faint?: boolean;
    onfloor: (floor: FloorId) => void;
    onpeek: (floor: FloorId | undefined) => void;
  }
  let { config, floor, work, peek, width = $bindable(), faint = false, onfloor, onpeek }: Props = $props();
  const list = $derived(floorOrder(config).reverse());
</script>

<div class={["floors", faint ? "faint" : "surface"]} role="group" aria-label={t("floors.title")} title={t("floors.hint")} bind:offsetWidth={width} onpointerleave={() => onpeek(undefined)}>
  {#each list as id (id)}
    <button aria-pressed={id === floor} class={[id === peek && id !== floor && "peek"]} onpointerenter={(e) => e.pointerType === "mouse" && onpeek(id)} onclick={() => onfloor(id)}>
      {pick(floorName(config, id))}<Badge names={work.get(id) ?? []} />
    </button>
  {/each}
</div>

<style>
  .floors {
    position: absolute;
    top: 12px;
    right: 12px;
    display: grid;
    max-height: calc(100% - 74px);
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 5px 14px;
    text-align: left;
    white-space: nowrap;
    color: var(--muted);
  }
  .peek {
    background: var(--panel-2);
    color: var(--text);
  }
  button[aria-pressed="true"] {
    background: var(--green-deep);
    color: #fff;
    font-weight: 600;
  }
</style>
