<script lang="ts">
  import type { Note as NoteData } from "./api";
  import { app, settings } from "./app.svelte";
  import Badge from "./Badge.svelte";
  import type { CatalogEntry } from "./config";
  import { pick as inLang, t, type Text } from "./i18n.svelte";
  import KindIcon from "./KindIcon.svelte";
  import Legend from "./Legend.svelte";
  import type { Legend as LegendData } from "./marks.svelte";
  import { type ExitKind, KIND_ORDER, type Kind } from "./kinds";
  import Note from "./Note.svelte";
  import type { Goal, Quest } from "./quests/book";
  import { store } from "./quests/progress.svelte";

  interface Props {
    catalog: CatalogEntry[];
    map: CatalogEntry;
    variant: string;
    counts: { kind: ExitKind; count: number }[];
    /** дела на этой карте, у которых нет точки */
    noSpot: { quest: Quest; goals: Goal[] }[];
    /** рисунок есть, значит, есть куда ставить точки */
    spots: boolean;
    /** что ещё можно включить: лут, ящики, двери */
    legend: LegendData | null;
    foreign: Text[];
    /** подсказка ко всей карте */
    hint: NoteData | null;
    /** данные этой карты уже получены */
    ready: boolean;
    open: boolean;
    hidden: Kind[];
    onmap: (id: string) => void;
    onvariant: (id: string) => void;
  }
  let {
    catalog,
    map,
    variant,
    counts,
    noSpot,
    spots,
    legend,
    foreign,
    hint,
    ready,
    open = $bindable(),
    hidden = $bindable(),
    onmap,
    onvariant,
  }: Props = $props();

  let picking = $state(false);
  // Эти строки нужны только там, где такие выходы есть
  const rows = $derived(counts.filter((c) => c.count > 0 || !["unknown", "secret"].includes(c.kind)));
  const total = $derived(counts.reduce((sum, c) => sum + c.count, 0));
  const extracts = $derived(total - (counts.find((c) => c.kind === "transit")?.count ?? 0));

  const workOn = (id: string) => (store.work?.maps.get(id) ?? []).map((quest) => inLang(quest));
  const anywhere = $derived(store.work?.any ?? []);
  const elsewhere = $derived([...(store.work?.maps.keys() ?? [])].some((id) => id !== map.id));

  function pick(id: string) {
    picking = false;
    onmap(id);
  }
  function toggle(kind: Kind) {
    hidden = hidden.includes(kind) ? hidden.filter((k) => k !== kind) : [...hidden, kind];
  }
</script>

<aside class={["surface", !open && "collapsed"]}>
  <header>
    <button
      class="map"
      aria-expanded={picking}
      title={t("map.pick")}
      onclick={() => (picking = !picking)}
    >
      {inLang(map.name)}<Badge names={workOn(map.id)} />
      {#if elsewhere && !picking}<i class="dot" title={t("map.elsewhere")}></i>{/if}
      <svg viewBox="0 0 12 12" class={picking ? "up" : ""}><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
    </button>
    <button
      class="fold"
      title={t(open ? "panel.fold" : "panel.unfold")}
      aria-label={t(open ? "panel.fold" : "panel.unfold")}
      onclick={() => (open = !open)}
    >
      <svg viewBox="0 0 12 12"><path d={open ? "M7.5 2.5 4 6l3.5 3.5" : "M4.5 2.5 8 6 4.5 9.5"} /></svg>
    </button>
  </header>

  {#if picking}
    <nav>
      {#each catalog as m (m.id)}
        <button data-go class={m.id === map.id ? "current" : ""} onclick={() => pick(m.id)}
          ><span>{inLang(m.name)}</span><Badge names={workOn(m.id)} /></button
        >
      {/each}
      {#if anywhere.length}
        <p class="any"><span>{t("map.any")}</span><Badge names={anywhere.map((quest) => inLang(quest))} /></p>
      {/if}
    </nav>
  {:else if open}
    {#if map.variants.length > 1}
      <div class="variants" role="group" aria-label={t("map.variant")}>
        {#each map.variants as v (v.id)}
          <button aria-pressed={v.id === variant} onclick={() => onvariant(v.id)}
            >{inLang(v.name)}</button
          >
        {/each}
      </div>
    {/if}
    {#if hint}
      <div class="note hint"><Note note={hint} /></div>
    {:else if ready && !extracts}
      <p class="note">{t("panel.noExtracts")}</p>
    {/if}
    {#if total}
      <ul>
        {#each rows as { kind, count } (kind)}
          <li>
            <button role="switch" aria-checked={!hidden.includes(kind)} onclick={() => toggle(kind)}>
              <KindIcon {kind} />
              <span>{t(`kind.${kind}`)}</span>
              <b>{count}</b>
            </button>
          </li>
        {/each}
      </ul>
      <div class="bulk">
        <button class="link" onclick={() => (hidden = [])}>{t("panel.showAll")}</button>
        <button class="link" onclick={() => (hidden = [...KIND_ORDER])}>{t("panel.hideAll")}</button>
      </div>
    {/if}
    {#if spots && store.book}
      <ul class="spots">
        <li><p><KindIcon kind="active" /><span>{t("spots.active")}</span><b>{workOn(map.id).length}</b></p></li>
        {#each ["open", "other"] as const as group (group)}
          <li>
            <button role="switch" aria-checked={settings.spots[group]} onclick={() => (settings.spots[group] = !settings.spots[group])}>
              <KindIcon kind={group} /><span>{t(`spots.${group}`)}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if legend?.counts[map.id]}<Legend {legend} counts={legend.counts[map.id]} />{/if}
    {#if noSpot.length}
      <div class="nospot">
        <h3>{t("spots.none")}</h3>
        {#each noSpot as { quest, goals } (quest.id)}
          <button class="link" data-go onclick={() => app.openQuest(quest)}>{inLang(quest)}</button>
          {#each goals as goal (goal.id)}<p>{inLang(goal)}</p>{/each}
        {/each}
      </div>
    {/if}
    {#if foreign.length}
      <p class="note" title={foreign.map(inLang).join(", ")}>
        {t("panel.foreign", { count: foreign.length })}
      </p>
    {/if}
  {/if}
</aside>

<style>
  aside {
    position: absolute;
    top: 12px;
    left: 12px;
    width: 248px;
    max-height: calc(100% - 60px);
    overflow: auto;
  }
  aside.collapsed {
    width: auto;
  }
  aside.collapsed:has(nav) {
    width: 248px;
  }
  header {
    display: flex;
  }
  .map {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 6px 9px 14px;
    font-size: 21px;
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
  }
  .fold {
    width: 38px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  .map:hover,
  .fold:hover {
    background: var(--panel-2);
    color: var(--text);
  }
  header svg {
    width: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .up {
    rotate: 180deg;
  }
  nav {
    border-top: 1px solid var(--line);
    padding: 6px;
    display: grid;
  }
  nav button,
  .any {
    display: flex;
    justify-content: space-between;
    align-items: center;
    text-align: left;
    font-size: 16px;
    padding: 6px 8px;
    border-radius: 4px;
  }
  nav button:hover {
    background: var(--panel-2);
  }
  nav .current {
    background: var(--green-deep);
    color: #fff;
    font-weight: 600;
  }
  .any {
    margin: 4px 0 0;
    border-top: 1px solid var(--line);
    color: var(--muted);
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--now);
  }
  .spots p {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    padding: 6px 14px;
    font-size: 16px;
  }
  .spots {
    padding-bottom: 6px;
  }
  .nospot {
    padding: 8px 14px 12px;
    border-top: 1px solid var(--line);
    font-size: 14px;
  }
  .nospot h3 {
    margin: 0 0 4px;
    font-size: 14px;
    font-weight: 600;
    color: var(--orange);
  }
  .nospot p {
    margin: 0 0 6px;
    color: var(--muted);
    line-height: 1.3;
  }
  .nospot .link {
    text-align: left;
  }
  .variants {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: auto;
    margin: 2px 12px 8px;
    border: 1px solid var(--line);
    border-radius: 4px;
    overflow: hidden;
  }
  .variants button {
    padding: 5px 4px;
    font-size: 13px;
    white-space: nowrap;
    color: var(--muted);
  }
  .variants button[aria-pressed="true"] {
    background: var(--panel-2);
    color: var(--text);
    font-weight: 600;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 6px 0 0;
    border-top: 1px solid var(--line);
  }
  li button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 14px;
    font-size: 16px;
    text-align: left;
  }
  li button:hover {
    background: var(--panel-2);
  }
  li b {
    margin-left: auto;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  li [aria-checked="false"] {
    color: #8b8b8b;
  }
  li [aria-checked="false"] span {
    text-decoration: line-through;
  }
  li [aria-checked="false"] :global(svg) {
    opacity: 0.3;
  }
  .bulk {
    display: flex;
    justify-content: space-between;
    padding: 8px 14px 12px;
    font-size: 14px;
    color: var(--muted);
  }
  .note {
    margin: 0;
    padding: 10px 14px 12px;
    border-top: 1px solid var(--line);
    font-size: 14px;
    color: var(--muted);
  }
  .note.hint {
    font-size: 15px;
    color: var(--text);
  }
</style>
