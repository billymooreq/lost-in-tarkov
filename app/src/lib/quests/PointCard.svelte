<script lang="ts">
  // Карточка точки предмета на карте: что это за место и как оно выглядит
  import { apart, app } from "../app.svelte";
  import FloatCard from "../FloatCard.svelte";
  import type { Point } from "../geo";
  import { lang, pick, t, tongue } from "../i18n.svelte";
  import FloorLine from "../FloorLine.svelte";
  import { images, questShot } from "../images.svelte";
  import { KINDS } from "../kinds";
  import { viewer } from "../lightbox.svelte";
  import type { Elsewhere } from "../floors";
  import type { ItemPoint } from "./finds";
  import { itemName } from "./items.svelte";

  let { point, item, unsure, floor, storey, anchor, insets, onclose }: { point: ItemPoint; item: string; /** этаж не точно */ unsure: boolean; /** точка на другом этаже */ floor: Elsewhere | null; storey: -1 | 0 | 1; anchor: Point; insets: { left: number; right: number }; onclose: () => void } = $props();
  const name = $derived(pick(itemName(item)));
  const words = $derived((lang() === "en" && point.en) || point.t);
  const door = $derived(point.kind === "door" && !point.put);
  const shots = $derived(images.on ? (point.ph ?? []).map(([file]) => questShot(file, point.t ?? name)) : []);
</script>

<FloatCard {anchor} {insets} color={KINDS[point.kind].color} label={name}>
  <button class="close" aria-label={t("action.close")} onclick={onclose}>
    <svg viewBox="0 0 12 12"><path d="m2 2 8 8M10 2l-8 8" /></svg>
  </button>
  {#if apart}<h2>{name}</h2>{:else}<h2><button class="link" data-go title={t("link.item")} onclick={() => app.openOverlay({ item })}>{name}</button></h2>{/if}
  {#if point.put}<p>{t("point.put")}</p>{/if}
  {#if point.info}<p>{t("item.info")}</p>{/if}
  {#if door}<p>{t("point.door")}</p>{/if}
  {#if point.kind === "boss"}<p>{t("point.boss")}</p>{/if}
  {#if point.sure}<p class="sure">{t("point.sure")}</p>{/if}
  {#if point.cat}<p>{t("point.maybe")}: {pick(point.cat)}</p>{/if}
  {#if words}<p class="text" lang={tongue(words)}>{words}</p>{/if}
  <FloorLine {floor} {storey} />
  {#if point.approx}<p class="weak">{t("point.approx")}</p>{/if}
  {#if unsure}<p>{t("spot.floorUnsure")}</p>{/if}
  {#if shots.length}
    <div class="shots">
      {#each shots as shot, i (shot.src)}
        <button title={t("photo.open")} aria-label={t("photo.open")} onclick={() => viewer.open(shots, i)}><img src={shot.thumb} alt={shot.name} loading="lazy" /></button>
      {/each}
      <small>{t(door ? "point.photoDoor" : "point.photo")}</small>
    </div>
  {/if}
</FloatCard>

<style>
  .close {
    float: right;
    padding: 7px 4px;
    color: var(--muted);
  }
  .close:hover {
    color: var(--text);
  }
  .close svg {
    display: block;
    width: 12px;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  h2 {
    margin: 0;
    font-size: 17px;
    line-height: 1.3;
    font-weight: 600;
  }
  h2 .link {
    text-align: left;
    font: inherit;
  }
  p {
    margin: 6px 0 0;
    font-size: 14px;
    line-height: 1.35;
    color: var(--muted);
  }
  .text {
    color: var(--text);
  }
  .sure {
    color: #4fd08a;
  }
  .weak {
    color: var(--orange);
  }
  .shots {
    display: grid;
    gap: 8px;
    margin-top: 10px;
  }
  .shots button {
    cursor: zoom-in;
  }
  .shots small {
    font-size: 13px;
    color: var(--muted);
  }
  img {
    display: block;
    width: 100%;
    border-radius: 4px;
  }
</style>
