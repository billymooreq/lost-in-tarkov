<script lang="ts" module>
  /** Где остановились в карточке: после «Назад» с карты она на том же месте */
  const scrolls = new Map<string, number>();
</script>

<script lang="ts">
  // Карточка предмета: где найти, где взять и кому нужен
  import { tick as rendered } from "svelte";
  import { iconUrl, questPhoto, report } from "../api";
  import { app } from "../app.svelte";
  import { lang, pick, t, tongue } from "../i18n.svelte";
  import { images, questShot } from "../images.svelte";
  import { viewer } from "../lightbox.svelte";
  import StateMark from "../StateMark.svelte";
  import { countKey, full, type Item, type Quest, stateOf, stepOf } from "./book";
  import { type Cats, type Find, isKnown, mapsOf, placeOf, type Shot, type Spot } from "./finds";
  import From from "./From.svelte";
  import Icon from "./Icon.svelte";
  import { findOf, itemName, loadCats } from "./items.svelte";
  import { count, store } from "./progress.svelte";
  import Tile from "./Tile.svelte";

  let { id, item }: { id: string; item: Item } = $props();
  let find = $state.raw<Find | null>(null);
  let cats = $state.raw<Cats>({});
  let ready = $state(false);
  let page: HTMLElement;
  $effect(() => {
    const now = id;
    Promise.all([findOf(now), loadCats()]).then(
      async ([one, all]) => {
        if (now !== id) return;
        [find, cats, ready] = [one, all, true];
        await rendered();
        if (page && app.arrival.how === "switch") page.scrollTop = scrolls.get(now) ?? 0;
      },
      (error) => void report(`find ${now}: ${error}`),
    );
  });

  const name = $derived(pick(itemName(id)));
  const book = $derived(store.book);
  const byId = (slug: string) => book?.byId.get(slug);
  const close = () => app.closeOverlay();

  // ---------- Каким квестам нужен ----------
  const needs = $derived(
    book
      ? [
          // Квестовый предмет: сам квест, считать в нём нечего
          ...(item.quest ?? []).flatMap((slug) => (byId(slug) ? [{ quest: byId(slug)!, at: -1, want: 0, mark: "", state: stateOf(book, store.progress, byId(slug)!) }] : [])),
          ...[...new Set((item.need ?? []).map(([slug]) => slug))].flatMap((slug) => {
            const quest = byId(slug);
            return (quest?.need ?? []).flatMap(([own, , n, mark, bring], at) => (own === id ? [{ quest: quest!, at, want: Math.max(n, bring ?? 0), mark, state: stateOf(book, store.progress, quest!) }] : []));
          }),
        ]
      : [],
  );
  const left = $derived(needs.filter((n) => n.state !== "done" && n.state !== "failed"));
  const fir = $derived((left.length ? left : needs).some((n) => n.mark === "G"));
  const onlyFir = $derived(fir && (left.length ? left : needs).every((n) => n.mark === "G"));
  const seen = $derived((item.seen ?? []).filter((q) => !item.need?.some(([n]) => n === q) && !item.quest?.includes(q)).map(byId).filter((q) => !!q));

  // ---------- Где найти ----------
  const maps = $derived(find ? mapsOf(find) : []);
  const own = $derived(find?.spots ?? []);
  const doors = $derived(find?.doors ?? []);
  /** Карта → её места: у ключа карта обычно одна */
  const byMap = (spots: Spot[]) => [...new Set(spots.map((s) => s.m))].map((m) => ({ m, spots: spots.filter((s) => s.m === m) }));
  const loose = $derived(Object.entries(find?.loose ?? {}));
  /** Родов лута бывает и десять: самые богатые сразу, прочие под кнопкой */
  const SHOWN = 4;
  let more = $state(false);
  const total = (where: [string, number][]) => where.reduce((sum, [, n]) => sum + n, 0);
  const kinds = $derived([...(find?.cats ?? [])].sort((a, b) => total(b[1]) - total(a[1])));
  /** В карточке перечисляем то, о чём есть что сказать. Остальные места видно на карте */
  const telling = (spots: Spot[]) => spots.filter((s) => s.t || (s.ph && images.on) || s.sure);
  /** Карты, о местах на которых сказать нечего, идут одной строкой */
  const all = $derived(byMap(own).map((g) => ({ ...g, list: telling(g.spots) })).sort((a, b) => surely(b) - surely(a)));
  const surely = (g: { spots: Spot[] }) => Number(g.spots.some((s) => s.sure));
  const groups = $derived(all.filter((g) => g.list.length));
  const silent = $derived(all.filter((g) => !g.list.length));
  /** Мест с подписями бывает и полсотни: остальные под кнопкой */
  const LONG = 8;
  let opened = $state<string[]>([]);
  /** Слова о месте. У пояснений есть и английские */
  const wordsOf = (s: Spot) => (lang() === "en" && s.en) || s.t || "";
  const known = $derived(isKnown(find));
  const show = (m: string, part = "own", title = name) => app.showItem(id, m, title, part);
  const showSpot = (s: Spot, part: string) => app.showItem(id, s.m, name, part, placeOf(s));

  const pictures = $derived([...(find?.hunt ?? []).flatMap((h) => [...(h.find ?? []), ...(h.put ?? []), ...(h.info ?? [])]), ...own, ...(find?.doors ?? [])].flatMap((s) => (s.ph ?? []).map((shot) => ({ shot, caption: s.t ?? name }))));
  const open = (shot: Shot) => viewer.open(pictures.map((p) => questShot(p.shot[0], p.caption)), pictures.findIndex((p) => p.shot === shot));
</script>

{#snippet link(quest: Quest)}<button class="to" data-go lang={tongue(pick(quest))} title={t("link.quest")} onclick={() => app.openQuest(quest)}>{pick(quest)}</button>{/snippet}

{#snippet chips(where: [string, number][], part: string, title = name)}
  <div class="chips">
    {#each where as [m, n] (m)}<button class="chip" data-go data-part={part} title={t("card.show")} onclick={() => show(m, part, title)}>{pick(app.mapName(m))}<b>{n}</b></button>{/each}
  </div>
{/snippet}

{#snippet places(spots: Spot[], caption: string, part = "own")}
  <div class="spots">
    {#each spots as s, i (i)}
      <div class={["spot", !(s.ph && images.on) && "bare"]}>
        {#if images.on}
          {#each s.ph ?? [] as shot (shot[0])}
            <button class="photo" title={t("photo.open")} aria-label={t("photo.open")} onclick={() => open(shot)}><img src={questPhoto(shot[0], true)} alt={s.t ?? caption} width={shot[1]} height={shot[2]} loading="lazy" draggable="false" /><small>{caption}</small></button>
          {/each}
        {/if}
        <div class="said">
          <span>
            {#if s.sure}<em class="sure">{t("point.sure")}</em>{/if}
            {#if s.a}<em class="weak">{t("point.approx")}</em>{/if}
            <span lang={tongue(wordsOf(s))}>{wordsOf(s) || t("item.place", { n: i + 1 })}</span>
          </span>
          <button class="on-map" data-go title={t("card.show")} aria-label={t("card.show")} onclick={() => showSpot(s, part)}><Icon name="pin" size={18} /></button>
        </div>
      </div>
    {/each}
  </div>
{/snippet}

<div class="sheet" role="dialog" aria-label={name} bind:this={page} data-item={id} data-ready={ready} onscroll={() => scrolls.set(id, page.scrollTop)}>
  <article>
    <header>
      <div class="picture">{#if item.icon}<img src={iconUrl(id)} alt="" />{:else}<Icon name="item" size={44} color="#6d6d6d" width={1} />{/if}</div>
      <div class="title">
        <h1 lang={tongue(name)}>{name}</h1>
        <p class="tags">
          {#if (lang() === "ru" ? item.sr : item.se)}<span>{lang() === "ru" ? item.sr : item.se}</span>{/if}
          {#if item.quest}<span>{t(item.story ? "item.story" : "item.quest")}</span>{/if}
          {#if find?.unsure}<span class="weak">{t("item.unsure")}</span>{/if}
          {#if fir}<span class="fir"><Icon name="goal" size={16} color="#4fd08a" width={1.8} />{t(onlyFir ? "item.firOnly" : "item.firSome")}</span>{/if}
        </p>
        {#if maps.length}
          <p class="mute">{t(loose.length && !own.length ? "item.loose" : "card.show")}</p>
          <div class="chips main">
            {#each maps as [m, n] (m)}<button class="chip" data-go data-part="own" title={t("card.show")} onclick={() => show(m)}><Icon name="pin" size={16} />{pick(app.mapName(m))}<b>{n}</b></button>{/each}
          </div>
        {/if}
      </div>
      <button class="close" title={t("action.close")} aria-label={t("action.close")} onclick={close}><Icon name="close" size={22} width={1.8} /></button>
    </header>

    {#if ready}
      <div class="cols">
        <div>
          {#if find?.note}
            <section class="box"><p>{pick(find.note)}{#if find.note.quest && byId(find.note.quest)}{" "}{@render link(byId(find.note.quest)!)}{/if}</p></section>
          {/if}
          {#each find?.hunt ?? [] as hunt (hunt.q)}
            <section class="box">
              <h2>{t("item.where")}{#if byId(hunt.q)}<small>{@render link(byId(hunt.q)!)}</small>{/if}</h2>
              {#if hunt.t}<p lang={tongue(hunt.t)}>{hunt.t}</p>{/if}
              {#if hunt.find}{@render places(telling(hunt.find), t("point.photo"))}{#if telling(hunt.find).length < hunt.find.length}<p class="muted">{t(telling(hunt.find).length ? "item.moreSpots" : "item.spots", { count: hunt.find.length - telling(hunt.find).length })}</p>{/if}{:else}<p class="muted">{t("item.noPlace")}</p>{/if}
              {#if hunt.put}<h3>{t("point.put")}</h3>{@render places(hunt.put, t("point.photo"), "put")}{/if}
              {#if hunt.info}<h3>{t("item.info")}</h3>{@render places(hunt.info, t("point.photo"), "info")}{/if}
            </section>
          {/each}
          {#if own.length}
            <section class="box">
              <h2>{t("item.where")}</h2>
              {#each groups as group (group.m)}
                <h3>{pick(app.mapName(group.m))}{#if group.spots.length}<button class="all" data-go onclick={() => show(group.m, "spots")}>{t("card.show")}</button>{/if}</h3>
                {const brief = $derived(group.list.length > LONG && !opened.includes(group.m))}
                {#if group.list.length}{@render places(brief ? group.list.slice(0, LONG) : group.list, t("point.photo"))}{/if}
                {#if brief}<button class="all low" onclick={() => (opened = [...opened, group.m])}>{t("item.showMore", { count: group.list.length - LONG })}</button>{/if}
                {#if group.list.length < group.spots.length}<p class="muted">{t("item.moreSpots", { count: group.spots.length - group.list.length })}</p>{/if}
              {/each}
              {#if silent.length}
                {#if groups.length}<h3>{t("item.silent")}</h3>{/if}
                {@render chips(silent.map((g) => [g.m, g.spots.length]), "spots")}
              {/if}
            </section>
          {/if}
          {#if find?.opens || doors.length}
            {const silentDoors = $derived(doors.filter((s) => !telling([s]).length))}
            <section class="box">
              <h2>{t("item.opens")}</h2>
              {#if find?.opens}<p>{pick(find.opens)}</p>{/if}
              {#if silentDoors.length < doors.length}{@render places(telling(doors), t("point.photoDoor"), "door")}{/if}
              {#if silentDoors.length}{@render chips(byMap(silentDoors).map((g) => [g.m, doors.filter((s) => s.m === g.m).length]), "door")}{/if}
            </section>
          {/if}
          {#if (loose.length && own.length) || find?.cats}
            <section class="box">
              <h2>{t(loose.length ? "item.boxes" : "item.maybe")}</h2>
              {#if loose.length && own.length}<h3>{t("item.loose")}</h3>{@render chips(loose.map(([m, list]) => [m, list.length]), "loose")}{/if}
              {#each more ? kinds : kinds.slice(0, SHOWN) as [cat, where] (cat)}
                <h3>{pick(cats[cat])}</h3>
                {@render chips(where, cat, `${name}: ${pick(cats[cat])}`)}
              {/each}
              {#if kinds.length > SHOWN && !more}<button class="all low" onclick={() => (more = true)}>{t("item.moreKinds", { count: kinds.length - SHOWN })}</button>{/if}
            </section>
          {/if}
          {#if find?.boss}
            <section class="box">
              <h2>{t("item.boss")}</h2>
              {#each find.boss as boss (boss.en)}
                <h3>{pick(boss)}<small>{boss.worn ? t("item.worn") : t("item.pocket", { pct: boss.pct ?? 1 })}</small></h3>
                <div class="chips">{#each boss.maps as [m, layer] (m)}<button class="chip" data-go data-part={layer} title={t("card.show")} onclick={() => show(m, layer, `${name}: ${pick(boss)}`)}>{pick(app.mapName(m))}</button>{/each}</div>
              {/each}
            </section>
          {/if}
          {#if !known}<section class="box"><p>{t("item.unknown")}</p></section>{/if}
        </div>

        <aside>
          {#if needs.length}
            <section class="box">
              <h2>{t("item.need")}</h2>
              {#each needs as { quest, at, want, mark, state } (`${quest.id}|${at}`)}
                {const have = $derived(store.progress.counts[countKey(quest, at)] ?? 0)}
                <div class={["need", (state === "done" || state === "failed") && "past"]}>
                  <StateMark {state} size={18} />
                  <div>{@render link(quest)}{#if want}<small class={mark === "G" ? "fir" : ""}>{t(mark === "G" ? "item.fir" : mark === "W" ? "item.carry" : "item.any")}</small>{/if}</div>
                  {#if want}<span class="count" data-count={countKey(quest, at)}>{have} / {want}</span>
                  <button class="step" aria-label={t("count.less")} onclick={() => count(quest, at, -stepOf(want))}>−</button><button class="step" aria-label={t("count.add")} onclick={() => count(quest, at, stepOf(want))}>+</button>{/if}
                </div>
              {/each}
            </section>
          {/if}
          {#if find?.get || find?.reward}
            <section class="box">
              <h2>{t("item.get")}</h2>
              {#if fir && find.get}<p class="warn">{t(find.get.some((row) => row.b && row.need) ? "item.firCraft" : "item.firBuy")}</p>{/if}
              {#each find.get ?? [] as row, i (i)}
                {const after = $derived(row.after ? byId(row.after) : undefined)}
                <div class="get">
                  <From {row} size={52} />
                  <div>
                    <p>{t(row.open ? `item.${row.open}` : row.buy ? "item.buy" : row.tr ? "item.barter" : "item.craft")}{#if row.n}{" "}×{row.n}{/if}{#if row.x}, {pick(full(row.x))}{/if}</p>
                    {#if row.need}<div class="cells">{#each row.need as [need, short, n, tool], k (k)}<Tile id={need} {short} size="m" note={tool ? t("table.tool") : `x${n}`} />{/each}</div>{/if}
                    {#if after}<p class="muted">{t("item.after")} {@render link(after)}</p>{/if}
                  </div>
                </div>
              {/each}
              {#if find.reward}
                <h3>{t("item.reward")}</h3>
                <ul>{#each find.reward.map(byId).filter((q) => !!q) as quest (quest.id)}<li>{@render link(quest)}</li>{/each}</ul>
              {/if}
            </section>
          {/if}
          {#if seen.length}
            <section class="box">
              <h2>{t("item.seen")}</h2>
              <ul>{#each seen as quest (quest.id)}<li>{@render link(quest)}</li>{/each}</ul>
            </section>
          {/if}
        </aside>
      </div>
    {/if}
  </article>
</div>

<style>
  .sheet {
    position: absolute;
    inset: 0;
    z-index: 2;
    overflow-y: scroll;
    container-type: inline-size;
    background: var(--bg);
    font: 16px/24px var(--font);
    user-select: text;
  }
  article {
    width: min(1110px, 100% - 32px);
    margin: 0 auto;
    padding: 28px 0 60px;
  }
  header {
    display: flex;
    gap: 22px;
    align-items: flex-start;
    margin-bottom: 24px;
  }
  .picture {
    flex: none;
    display: grid;
    place-items: center;
    width: 128px;
    height: 128px;
    border: 1px solid #495057;
    background: #1b1b1f;
  }
  .picture img {
    max-width: 100%;
    max-height: 100%;
  }
  .title {
    flex: 1;
    min-width: 0;
  }
  h1 {
    margin: 0 0 6px;
    font-size: 30px;
    line-height: 36px;
    font-weight: 700;
    color: #cfcfcf;
    overflow-wrap: anywhere;
  }
  .close {
    flex: none;
    padding: 7px;
    border-radius: 6px;
    line-height: 0;
    color: #9a9a9a;
  }
  .close:hover {
    color: #fff;
    background: #ffffff12;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0 0 12px;
    color: var(--muted);
  }
  .fir {
    color: #4fd08a;
  }
  .tags .fir {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
  }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 728px) 350px;
    gap: 32px;
    align-items: start;
  }
  .box {
    margin-bottom: 16px;
  }
  .box > :last-child {
    margin-bottom: 0;
  }
  aside .box {
    padding: 24px 16px;
    font-size: 14px;
    line-height: 20px;
  }
  h2 small,
  h3 small {
    margin-left: 12px;
    font-size: 14px;
    font-weight: 400;
    color: var(--muted);
  }
  h3 {
    display: flex;
    align-items: baseline;
    margin: 18px 0 8px;
    font-size: 16px;
    line-height: 24px;
    font-weight: 600;
    color: #fff;
  }
  h2 + h3 {
    margin-top: 0;
  }
  .all {
    margin-left: auto;
    font-size: 14px;
    font-weight: 400;
    color: var(--green);
  }
  .all:hover {
    color: #fff;
  }
  p {
    margin: 0 0 14px;
    overflow-wrap: break-word;
  }
  ul {
    margin: 0 0 12px;
    padding-left: 20px;
  }
  aside ul {
    padding: 0;
    list-style: none;
  }
  li {
    margin-bottom: 4px;
  }
  .muted {
    color: var(--muted);
  }
  .mute {
    margin: 0 0 6px;
    font-size: 14px;
    color: var(--muted);
  }
  .low {
    margin: 16px 0 8px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 11px;
    border-radius: 4px;
    background: #3a3a3a;
    font-size: 14px;
    white-space: nowrap;
  }
  .chip:hover {
    background: #4a4a4a;
  }
  .chip b {
    font-weight: 600;
    color: var(--orange);
  }
  .chips.main .chip {
    background: #2f4a41;
  }
  .chips.main .chip:hover {
    background: #3a5d51;
  }
  .spots {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
    margin-bottom: 16px;
  }
  .spot {
    display: grid;
    gap: 6px;
  }
  .bare {
    grid-column: 1 / -1;
  }
  .photo {
    position: relative;
    display: block;
    border-radius: 5px;
    overflow: hidden;
    background: #1b1b1f;
    cursor: zoom-in;
  }
  .photo img {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    object-fit: cover;
  }
  .photo small {
    position: absolute;
    left: 0;
    bottom: 0;
    padding: 1px 7px;
    background: rgba(24, 24, 24, 0.85);
    font-size: 12px;
    line-height: 18px;
  }
  .said {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: 14px;
    line-height: 20px;
  }
  .said > span {
    flex: 1;
    min-width: 0;
    overflow-wrap: break-word;
  }
  .on-map {
    flex: none;
    padding: 2px;
    line-height: 0;
    color: var(--green);
  }
  .on-map:hover {
    color: #fff;
  }
  em {
    margin-right: 6px;
    font-style: normal;
    font-weight: 600;
  }
  .sure {
    color: #4fd08a;
  }
  .weak {
    color: var(--orange);
  }
  .warn {
    padding: 8px 12px;
    border-left: 3px solid var(--orange);
    background: var(--inset, #222);
  }
  .to {
    text-align: left;
    color: var(--sand);
  }
  .to:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .need {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 0;
    border-top: 1px solid #444;
  }
  h2 + .need {
    border-top: 0;
  }
  .need div {
    flex: 1;
    min-width: 0;
  }
  .need small {
    display: block;
    font-size: 13px;
    line-height: 17px;
    color: var(--muted);
  }
  .need small.fir {
    color: #4fd08a;
  }
  .past {
    opacity: 0.5;
  }
  .count {
    white-space: nowrap;
  }
  .step {
    width: 26px;
    height: 26px;
    border-radius: 3px;
    background: #3a3a3a;
    line-height: 24px;
  }
  .step:hover {
    background: #4a4a4a;
  }
  .get {
    display: flex;
    gap: 14px;
    padding: 12px 0;
    border-top: 1px solid #444;
  }
  .get > div {
    flex: 1;
    min-width: 0;
  }
  .get p {
    margin: 0 0 6px;
  }
  .cells {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 6px;
  }
  @container (max-width: 999px) {
    .cols {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
  }
  @container (max-width: 620px) {
    .spots {
      grid-template-columns: minmax(0, 1fr);
    }
    .picture {
      width: 84px;
      height: 84px;
    }
  }
</style>
