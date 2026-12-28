<script lang="ts">
  // Прохождение из английской вики. **Так** выделено жирным
  import type { WikiBlock } from "./book";
  let { blocks }: { blocks: WikiBlock[] } = $props();
</script>

{#snippet rich(text: string)}{#each text.split("**") as part, i (i)}{#if i % 2}<strong>{part}</strong>{:else}{part}{/if}{/each}{/snippet}

<div class="wiki" lang="en">
  {#each blocks as block, i (i)}
    {#if block[0] === "h"}
      <h3>{@render rich(block[1])}</h3>
    {:else if block[0] === "p"}
      <p>{@render rich(block[1])}</p>
    {:else if block[0] === "l"}
      <ul>{#each block[1] as [depth, line], n (n)}<li style:margin-left="{depth * 18}px">{@render rich(line)}</li>{/each}</ul>
    {:else}
      <div class="table">
        <table>
          <thead><tr>{#each block[1][0] as cell, n (n)}<th>{@render rich(cell)}</th>{/each}</tr></thead>
          <tbody>{#each block[1].slice(1) as row, r (r)}<tr>{#each row as cell, n (n)}<td>{@render rich(cell)}</td>{/each}</tr>{/each}</tbody>
        </table>
      </div>
    {/if}
  {/each}
</div>

<style>
  .wiki {
    overflow-wrap: anywhere;
  }
  h3 {
    margin: 24px 0 12px;
    font-size: 18px;
    line-height: 26px;
    font-weight: 600;
  }
  h3:first-child {
    margin-top: 0;
  }
  p {
    margin: 0 0 24px;
  }
  ul {
    margin: 0 0 24px;
    padding-left: 22px;
  }
  li {
    margin-bottom: 6px;
  }
  .table {
    margin-bottom: 24px;
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    background: var(--inset, #222);
    font-size: 14px;
    line-height: 20px;
  }
  th,
  td {
    padding: 8px 10px;
    border: 1px solid #555;
    text-align: left;
    vertical-align: top;
    overflow-wrap: normal;
  }
  th {
    font-weight: 600;
  }
  .wiki > :last-child {
    margin-bottom: 0;
  }
</style>
