<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Point } from "./geo";

  interface Props {
    /** положение значка на карте */
    anchor: Point;
    /** края карты, занятые панелью и кнопками */
    insets: { left: number; right: number };
    color: string;
    label: string;
    children: Snippet;
  }
  let { anchor, insets, color, label, children }: Props = $props();

  let card: HTMLElement;
  let width = $state(0);
  let height = $state(0);
  let room = $state.raw({ w: 1000, h: 650 });
  $effect(() => {
    const area = card.offsetParent as HTMLElement;
    const watch = new ResizeObserver(() => area.clientWidth && (room = { w: area.clientWidth, h: area.clientHeight }));
    watch.observe(area);
    return () => watch.disconnect();
  });
  const GAP = 22;
  // Справа от значка, не влезает: слева, не влезает и там: под ним или над ним
  const place = $derived.by(() => {
    const [from, to] = [insets.left, room.w - insets.right - width];
    const y = Math.max(12, Math.min(anchor.y - 24, room.h - height - 44));
    if (anchor.x + GAP <= to) return { x: anchor.x + GAP, y };
    if (anchor.x - GAP - width >= from) return { x: anchor.x - GAP - width, y };
    const below = anchor.y + GAP + height <= room.h - 40 || anchor.y < room.h / 2;
    return {
      x: Math.max(from, Math.min(to, anchor.x - width / 2)),
      y: below ? Math.min(anchor.y + GAP, room.h - height - 40) : Math.max(12, anchor.y - GAP - height),
    };
  });
</script>

<div
  class="card surface"
  role="dialog"
  aria-label={label}
  bind:this={card}
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  style:left="{place.x}px"
  style:top="{place.y}px"
  style:--kind={color}
>
  {@render children()}
</div>

<style>
  .card {
    position: absolute;
    width: 316px;
    max-height: calc(100% - 56px);
    overflow: auto;
    padding: 12px 14px 14px;
    border-color: var(--kind);
    box-shadow: 0 6px 24px #0008;
  }
</style>
