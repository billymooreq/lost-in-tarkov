<script lang="ts">
  import { ICONS } from "./icons";
  let { name, size = 20, color = "currentColor", width = 1.4 }: { name: keyof typeof ICONS; size?: number; color?: string; width?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} stroke-width={width} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>

<style>
  svg {
    flex: none;
  }
</style>
