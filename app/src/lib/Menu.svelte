<script lang="ts">
  import { menu, type MenuItem } from "./contextmenu.svelte";

  let { x, y, items }: { x: number; y: number; items: MenuItem[] } = $props();
  let box: HTMLElement;
  let width = $state(0);
  let height = $state(0);
  $effect(() => box.focus());

  function choose(item: MenuItem) {
    menu.close();
    item.action();
  }
  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape" || event.key === "Tab") menu.close();
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const all = [...box.querySelectorAll<HTMLElement>("button:enabled")];
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[(at + (event.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + all.length) % all.length]?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<svelte:window onblur={menu.close} onpointerdowncapture={(e) => !box.contains(e.target as Node) && menu.close()} />

<div
  class="menu" role="menu" tabindex="-1" bind:this={box} bind:offsetWidth={width} bind:offsetHeight={height} onkeydown={onKey} oncontextmenu={(e) => e.preventDefault()}
  style:left="{Math.max(4, Math.min(x, innerWidth - width - 6))}px" style:top="{Math.max(4, Math.min(y, innerHeight - height - 6))}px"
>
  {#each items as item, i (i)}<button role="menuitem" disabled={item.off} onclick={() => choose(item)}>{item.label}</button>{/each}
</div>

<style>
  .menu {
    position: fixed;
    z-index: 30;
    min-width: 190px;
    max-width: 380px;
    padding: 5px;
    border-radius: 8px;
    background: var(--pop);
    box-shadow: 0 8px 26px #0009, 0 0 0 1px #0004;
    outline: none;
  }
  button {
    display: block;
    width: 100%;
    padding: 7px 11px;
    border-radius: 5px;
    font-size: 14px;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button:hover:enabled,
  button:focus-visible {
    background: #ffffff14;
    outline: none;
  }
  button:disabled {
    color: #777;
    cursor: default;
  }
</style>
