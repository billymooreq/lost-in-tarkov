<script lang="ts">
  // Клетка предмета, как в инвентаре: значок, короткое имя, количество. Нажатие открывает карточку предмета
  import { iconUrl } from "../api";
  import { app } from "../app.svelte";
  import { lang, pick, tongue } from "../i18n.svelte";
  import { itemName, itemOf } from "./items.svelte";

  interface Props {
    id: string;
    /** короткое имя из базы: у некоторых мест оно своё */
    short?: string;
    note?: string;
    size?: "m" | "lg" | "row" | "";
    /** подпись справа внизу, а не слева */
    right?: boolean;
  }
  let { id, short = "", note = "", size = "", right = false }: Props = $props();
  const item = $derived(itemOf(id));
  const name = $derived(pick(itemName(id)));
  const label = $derived(lang() === "ru" && short ? short : (lang() === "ru" ? item?.sr : item?.se) ?? (short || name));
</script>

<button data-go class={["tile", size]} title={name} aria-label={name} onclick={() => app.openOverlay({ item: id })}>
  {#if item?.icon}<img src={iconUrl(id)} alt="" loading="lazy" draggable="false" />{/if}
  <span lang={tongue(label)}>{label}</span>
  {#if note}<i class={[right && "right"]}>{note}</i>{/if}
</button>

<style>
  .tile {
    position: relative;
    width: 84px;
    height: 84px;
    flex: none;
    border: 1px solid #495057;
    background: #1b1b1f;
    overflow: hidden;
    text-align: left;
  }
  .tile:hover {
    border-color: #8d959c;
  }
  .m {
    width: 52px;
    height: 52px;
  }
  .lg {
    width: 150px;
  }
  .row {
    width: 128px;
    height: 80px;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  span,
  i {
    position: absolute;
    font: 600 12px/16px var(--font);
    color: #fff;
    text-shadow: 0 0 2px #000, 0 0 3px #000, 0 1px 2px #000;
    white-space: nowrap;
  }
  span {
    top: 1px;
    right: 2px;
    max-width: calc(100% - 4px);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  i {
    left: 3px;
    bottom: 3px;
  }
  i.right {
    left: auto;
    right: 3px;
  }
</style>
