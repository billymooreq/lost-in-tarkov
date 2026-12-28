<script lang="ts">
  // Таблицы карточки: покупка, обмен, крафт
  import { app } from "../app.svelte";
  import { pick, t } from "../i18n.svelte";
  import { type Cell, full, type Table } from "./book";
  import From from "./From.svelte";
  import Icon from "./Icon.svelte";
  import { itemName } from "./items.svelte";
  import Tile from "./Tile.svelte";

  let { table }: { table: Table } = $props();
  const terms = (x: { ru: string; en?: string }) => pick(full(x));
</script>

{#snippet cells(list: Cell[], small: boolean)}
  {#each list as [id, short, count, tool], i (i)}<Tile {id} {short} note={tool ? t("table.tool") : `x${count}`} size={small ? "m" : ""} />{/each}
{/snippet}

{#if table.buy}
  <div class="shop">
    <div class="h">{t("table.item")}</div>
    {#each table.rows as row, i (i)}
      <div class="li">
        <Tile id={row.need[0][0]} short={row.need[0][1]} size="row" />
        <div>
          <button data-go onclick={() => app.openOverlay({ item: row.need[0][0] })}>{pick(itemName(row.need[0][0])) || row.need[0][1]}</button>
          <!-- Без продавца в базе стоит только «Цена в барахолке» или «Нельзя купить» -->
          <p>{#if row.tr || row.b || row.bench}<From {row} line />{/if}{row.x && terms(row.x)}{#if row.tr || row.b || row.bench} / {t("table.each", { count: row.need[0][2] })}{/if}</p>
        </div>
      </div>
    {/each}
  </div>
{:else}
  <table>
    <thead><tr><th>{t(table.rows.some((r) => r.tr) ? "table.trader" : "table.bench")}</th><th>{t("table.needs")}</th><th></th><th>{t("table.result")}</th></tr></thead>
    <tbody>
      {#each table.rows as row, i (i)}
        <tr>
          <td>
            <From {row} />
          </td>
          <td><div class="cells">{@render cells(row.need, true)}</div></td>
          <td><Icon name="next" color="#00b285" width={2.6} /></td>
          <td><div class="cells">{@render cells(row.res ?? [], false)}</div>{#if row.x}<span class="price">{terms(row.x)}</span>{/if}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .shop {
    margin-bottom: 24px;
    border: 1px solid #555;
    border-radius: 3px;
    background: var(--inset, #222);
  }
  .h {
    padding: 10px 30px;
    border-bottom: 1px solid #555;
  }
  .li {
    display: flex;
    gap: 16px;
    align-items: center;
    padding: 12px 30px;
    border-bottom: 1px solid #555;
  }
  .li:last-child {
    border: 0;
  }
  .li button {
    color: var(--orange);
    font-weight: 600;
    text-align: left;
  }
  .li button:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .li p {
    margin: 16px 0 0;
    font-size: 14px;
    line-height: 20px;
  }
  table {
    width: 100%;
    margin-bottom: 24px;
    border: 1px solid #555;
    border-collapse: collapse;
    background: var(--inset, #222);
    font-size: 18px;
    text-align: center;
  }
  th {
    padding: 6px 12px;
    border-bottom: 1px solid #555;
    font-weight: 400;
  }
  td {
    padding: 16px 12px;
    font-size: 16px;
    line-height: 20px;
  }
  .cells {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
  }
  .price {
    display: inline-block;
    margin-top: 10px;
    padding: 3px 12px;
    border-radius: 3px;
    background: #383838;
    color: var(--green);
  }
</style>
