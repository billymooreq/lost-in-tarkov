<script lang="ts">
  import { INK, KINDS, type Kind } from "./kinds";
  let { kind }: { kind: Kind } = $props();
</script>

<svg viewBox="-1 -1 26 26" aria-hidden="true">
  <path d={KINDS[kind].shape} fill={KINDS[kind].color} />
  <path d={KINDS[kind].glyph} fill="none" stroke={INK} stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
</svg>

<style>
  svg {
    width: 22px;
    height: 22px;
    flex: none;
    display: block;
  }
</style>
