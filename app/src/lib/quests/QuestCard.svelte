<script lang="ts">
  import { tick as rendered } from "svelte";
  import { getCard, questPhoto, report } from "../api";
  import { app, live, touch } from "../app.svelte";
  import { formatDay, lang, pick, t, tongue } from "../i18n.svelte";
  import { images, questShot } from "../images.svelte";
  import { viewer } from "../lightbox.svelte";
  import type { CardBlock, CardData, Photo, Quest } from "./book";
  import { loadItems } from "./items.svelte";
  import Icon from "./Icon.svelte";
  import Rich from "./Rich.svelte";
  import Side from "./Side.svelte";
  import Table from "./Table.svelte";
  import Wiki from "./Wiki.svelte";

  let { quest }: { quest: Quest } = $props();
  let card = $state.raw<CardData | null>(null);
  let page: HTMLElement;
  let main = $state<HTMLElement>();
  let width = $state(0);
  /** Английский интерфейс: русское прохождение с фото открывают отдельно */
  let original = $state(false);

  $effect(() => {
    const id = quest.id;
    const own = page;
    live.card = own;
    // Ушли раньше, чем карточка прочиталась: она уже никому не нужна
    let gone = false;
    Promise.all([getCard(id), loadItems()]).then(
      async ([data]) => {
        if (gone) return;
        card = data;
        await rendered();
        if (!gone) page.scrollTop = app.arrival.view.scroll;
      },
      (error) => void report(`card ${id}: ${error}`),
    );
    // Прокрутку запоминает сам переход (app.svelte.ts)
    return () => {
      gone = true;
      if (live.card === own) live.card = null;
    };
  });

  // «Назад» к этой же карточке: из-под предмета или с другого её места
  $effect(() => {
    const { view, how } = app.arrival;
    if (how === "switch" && view.quest === quest.id && card) page.scrollTop = view.scroll;
  });

  const english = $derived(lang() === "en" ? card?.en : undefined);
  const russian = $derived(!english || original);
  const photos = $derived((card?.blocks ?? []).flatMap((b) => (b[0] === "i" ? b[1] : [])));
  const open = (photo: Photo) => viewer.open(photos.map(([name, , , caption]) => questShot(`3/${quest.id}/${name}`, caption || pick(quest))), photos.indexOf(photo));
  /** Длинные главы: подзаголовки сверху, порядок самих текстов не меняется */
  const heads = $derived((card?.blocks ?? []).flatMap((b, i) => (b[0] === "h" ? [{ i, text: b[1] }] : [])));
  const contents = $derived(russian && quest.story && heads.length > 2);
  const plain = (text: string) => text.replace(/\{(\d+)\}/g, (_, n) => card!.links[n].t);
  const jump = (i: number) => page.querySelector(`#part-${i}`)?.scrollIntoView();
</script>

{#snippet block(item: CardBlock, i: number)}
  {#if item[0] === "p"}
    <p><Rich text={item[1]} links={card!.links} {quest} /></p>
  {:else if item[0] === "h"}
    <h3 id="part-{i}"><Rich text={item[1]} links={card!.links} {quest} /></h3>
  {:else if item[0] === "n"}
    <p class="note"><Rich text={item[1]} links={card!.links} {quest} /></p>
  {:else if item[0] === "l"}
    <ul>{#each item[1] as line, n (n)}<li><Rich text={line} links={card!.links} {quest} /></li>{/each}</ul>
  {:else if item[0] === "t"}
    <Table table={item[1]} />
  {:else if item[0] === "i" && images.on}
    <div class={["photos", item[1].length === 1 && "one"]}>
      {#each item[1] as photo (photo[0])}
        <button class="photo" title={photo[3] || t("photo.open")} aria-label={photo[3] || t("photo.open")} onclick={() => open(photo)}>
          <img src={questPhoto(`3/${quest.id}/${photo[0]}`, true)} alt={photo[3]} width={photo[1]} height={photo[2]} loading="lazy" draggable="false" />
          {#if photo[3]}<span>{photo[3]}</span>{/if}
        </button>
      {/each}
    </div>
  {/if}
{/snippet}

<div class="page" bind:this={page} bind:clientWidth={width} onscroll={touch} data-card={quest.id} data-ready={!!card}>
  {#if card}
    <article>
      <h1>{pick(quest)}<button title={t("quest.toTab")} aria-label={t("quest.toTab")} onclick={app.moveQuest}><Icon name="tab" size={19} width={1.6} /></button></h1>
      <div class="cols">
        <div class="main" bind:this={main}>
          {#if lang() === "en" && (!card.en || quest.onlyRu)}<p class="only">{t(card.en ? "quest.nameOnlyRu" : "quest.onlyRu")}</p>{:else if quest.goals.some((g) => tongue(pick(g)))}<p class="only">{t("quest.goalsOnlyRu")}</p>{/if}
          {#if contents}
            <nav class="box contents" aria-label={t("quest.contents")}>
              <h2>{t("quest.contents")}</h2>
              {#each heads as { i, text } (i)}<button lang="ru" onclick={() => jump(i)}>{plain(text)}</button>{/each}
            </nav>
          {/if}
          {#if russian && !original && card.sum.length}
            <section class="box">
              <h2>{t("quest.short")}</h2>
              {#each card.sum as line, i (i)}<p class="step"><Rich text={line} links={card.links} {quest} /></p>{/each}
            </section>
          {/if}
          {#if english}
            <section class="box">
              <h2>{t("quest.how")}</h2>
              <Wiki blocks={english.blocks} />
              <p class="source">{t("quest.source")}{#if english.date}, {formatDay(english.date)}{/if}{#if english.license}, {english.license}{/if}</p>
              {#if card.blocks.length}<button class="more" aria-expanded={original} onclick={() => (original = !original)}>{t(original ? "quest.hideRu" : "quest.showRu")}</button>{/if}
            </section>
          {/if}
          {#if russian && card.blocks.length}
            <section class="box how" lang="ru">
              {#if !english}<h2>{t("quest.how")}</h2>{/if}
              {#each card.blocks as item, i (i)}{@render block(item, i)}{/each}
            </section>
          {/if}
        </div>
        <Side {quest} {card} {main} wide={width >= 1000} />
      </div>
    </article>
  {/if}
</div>

<style>
  .page {
    position: absolute;
    inset: 0;
    overflow-y: scroll;
    container-type: inline-size;
    font: 16px/24px var(--font);
    user-select: text;
  }
  article {
    width: min(1110px, 100% - 32px);
    margin: 0 auto;
    padding: 40px 0 60px;
  }
  h1 {
    margin: 0 0 40px;
    font-size: 42px;
    line-height: 52px;
    font-weight: 700;
    color: #cfcfcf;
    overflow-wrap: anywhere;
  }
  h1 button {
    margin-left: 14px;
    padding: 5px;
    border-radius: 6px;
    line-height: 0;
    vertical-align: middle;
    color: #8f8f8f;
  }
  h1 button:hover {
    color: #fff;
    background: #ffffff12;
  }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 728px) 350px;
    gap: 32px;
    align-items: start;
  }
  p,
  ul {
    margin: 0 0 24px;
    overflow-wrap: break-word;
  }
  ul {
    padding-left: 22px;
  }
  li {
    margin-bottom: 6px;
  }
  .step {
    margin: 0;
  }
  h3 {
    margin: 32px 0 12px;
    font-size: 18px;
    line-height: 26px;
    font-weight: 600;
    color: #fff;
  }
  h2 + h3 {
    margin-top: 0;
  }
  .note {
    padding: 12px 16px;
    border-left: 3px solid var(--orange);
    border-radius: 0 3px 3px 0;
    background: var(--inset, #222);
  }
  .how > :last-child {
    margin-bottom: 0 !important;
  }
  .photos {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 24px;
    align-items: start;
    margin-bottom: 24px;
  }
  .photos.one {
    grid-template-columns: minmax(0, 1fr);
  }
  .photo {
    position: relative;
    display: block;
    border-radius: 5px;
    overflow: hidden;
    background: #1b1b1f;
    text-align: left;
    cursor: zoom-in;
  }
  .photo img {
    display: block;
    width: 100%;
    height: auto;
  }
  .photo span {
    position: absolute;
    left: 0;
    bottom: 0;
    max-width: 100%;
    padding: 4px 7px;
    background: rgba(24, 24, 24, 0.92);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .contents button {
    display: block;
    padding: 3px 0;
    text-align: left;
    color: var(--sand);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .contents button:hover {
    color: #fff;
  }
  .only,
  .source {
    font-size: 14px;
    line-height: 20px;
    color: var(--muted);
  }
  .source {
    margin: 24px 0 0;
  }
  .more {
    margin-top: 16px;
    color: var(--green);
    font-weight: 600;
  }
  @container (max-width: 999px) {
    .cols {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
    h1 {
      margin-bottom: 24px;
      font-size: 32px;
      line-height: 40px;
    }
  }
</style>
