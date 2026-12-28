<script lang="ts">
  import { STEP_ICONS } from "./steps";
  let { icon }: { icon: string } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true"><path d={STEP_ICONS[icon] ?? STEP_ICONS.item} /></svg>

<style>
  svg {
    width: 22px;
    height: 22px;
    flex: none;
    fill: none;
    stroke: var(--orange);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
