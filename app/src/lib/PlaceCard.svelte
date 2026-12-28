<script lang="ts">
  // Карточка лута, ящика, двери, рычага или места из ссылки
  import { signUrl } from "./api";
  import { apart, app } from "./app.svelte";
  import FloatCard from "./FloatCard.svelte";
  import FloorLine from "./FloorLine.svelte";
  import type { Elsewhere } from "./floors";
  import type { Point } from "./geo";
  import { lang, pick, t, tongue } from "./i18n.svelte";
  import { images, questShot } from "./images.svelte";
  import KindIcon from "./KindIcon.svelte";
  import { KINDS } from "./kinds";
  import type { Look } from "./marks.svelte";
  import { lies as liesHere } from "./twins";
  import { viewer } from "./lightbox.svelte";
  import type { Quest } from "./quests/book";
  import { itemName, loadItems } from "./quests/items.svelte";

  interface Props {
    /** нет: обычное место из ссылки, у него только слова */
    look?: Look;
    /** категория меток */
    cat?: string;
    /** слова ссылки, по которой пришли */
    words?: string;
    /** фото из прохождения */
    shots?: string[];
    quest?: Quest | null;
    rough: boolean;
    /** вещь лежит здесь в каждом рейде */
    sure?: boolean;
    edge?: boolean;
    /** этаж не точно */
    unsure: boolean;
    /** выше или ниже входа в дом, этажа на карте нет */
    storey: -1 | 0 | 1;
    /** точка на другом этаже */
    floor: Elsewhere | null;
    anchor: Point;
    insets: { left: number; right: number };
    onexit: (name: string) => void;
    onclose: () => void;
  }
  let { look, cat, words, shots = [], quest, rough, sure = false, edge = false, unsure, floor, storey, anchor, insets, onexit, onclose }: Props = $props();

  const lies = $derived(!!look && liesHere(look, cat));
  const card = $derived(!!look && /electronic/.test(look.s));
  const name = $derived(look ? pick(look) : (words ?? ""));
  const about = $derived(look?.extra?.ru ? (lang() === "en" ? look.extra.en : look.extra.ru) : look?.t);
  const pictures = $derived(images.on ? [...new Set([...(look?.ph ? [look.ph[0]] : []), ...shots])].map((file) => questShot(file, about ?? name)) : []);
  // Названия ключей лежат отдельно и читаются, когда понадобились
  $effect(() => {
    if (look?.key) void loadItems();
  });
</script>

<FloatCard {anchor} {insets} color={KINDS.sign.color} label={name}>
  <header>
    {#if look}<img class="sign" src={signUrl(look.s)} alt="" />{:else}<KindIcon kind="active" />{/if}
    <h2>{name}</h2>
    <button class="close" aria-label={t("action.close")} onclick={onclose}>
      <svg viewBox="0 0 12 12"><path d="m2 2 8 8M10 2l-8 8" /></svg>
    </button>
  </header>
  {#if look && words && words !== name}<p>{words}</p>{/if}
  {#if quest}<p>{t("link.quest")}: <button class="link" data-go title={t("quest.open")} onclick={() => app.openQuest(quest)}>{pick(quest)}</button></p>{/if}
  {#if sure}<p class="sure">{t("point.sure")}</p>{/if}
  {#if about}<p class="text" lang={tongue(about)}>{about}</p>{/if}
  {#if look?.key}
    <p>
      {t(lies ? "place.keys" : card ? "place.card" : "place.key")}:
      {#each look.key as id, i (id)}{i ? ", " : ""}{#if apart}<b>{pick(itemName(id))}</b>{:else}<button class="link" data-go title={t("link.item")} onclick={() => app.openOverlay({ item: id })}>{pick(itemName(id))}</button>{/if}{/each}
    </p>
  {:else if !about && (cat === "s5" || cat === "s57")}
    <p class="weak">{t("place.keyUnknown")}</p>
  {/if}
  {#if look?.extra?.code}<p>{t("place.code")}: <b class="code">{look.extra.code}</b></p>{/if}
  {#if look?.extra?.exit}
    {const exit = $derived(look.extra.exit)}
    <p>{t("place.exit")}: <button class="link" onclick={() => onexit(exit.ru)}>{pick(exit)}</button></p>
  {/if}
  <FloorLine {floor} {storey} />
  {#if edge}<p>{t("card.edge")}</p>{/if}
  {#if rough}<p class="weak">{t("point.approx")}</p>{/if}
  {#if unsure}<p>{t("spot.floorUnsure")}</p>{/if}
  {#if pictures.length}
    <div class="shots">
      {#each pictures as shot, i (shot.src)}
        <button title={t("photo.open")} aria-label={t("photo.open")} onclick={() => viewer.open(pictures, i)}><img src={shot.thumb} alt={shot.name} loading="lazy" /></button>
      {/each}
    </div>
  {/if}
</FloatCard>

<style>
  header {
    display: flex;
    align-items: flex-start;
    gap: 9px;
  }
  .sign {
    flex: none;
    max-width: 44px;
    max-height: 36px;
  }
  h2 {
    flex: 1;
    margin: 0;
    padding-top: 1px;
    font-size: 17px;
    line-height: 1.3;
    font-weight: 600;
  }
  .close {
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
  p {
    margin: 6px 0 0;
    font-size: 14px;
    line-height: 1.35;
    color: var(--muted);
  }
  p .link {
    text-align: left;
  }
  .text,
  b {
    color: var(--text);
  }
  .code {
    letter-spacing: 1px;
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
  .shots img {
    display: block;
    width: 100%;
    border-radius: 4px;
  }
</style>
