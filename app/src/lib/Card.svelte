<script lang="ts">
  import { type Extract, type Note as NoteData, type Transit } from "./api";
  import { app } from "./app.svelte";
  import { mapOfVariant } from "./config";
  import FloatCard from "./FloatCard.svelte";
  import FloorLine from "./FloorLine.svelte";
  import type { Elsewhere } from "./floors";
  import type { Point } from "./geo";
  import { formatNumber, LANGS, pick, t, type Text } from "./i18n.svelte";
  import { packedShot } from "./images.svelte";
  import KindIcon from "./KindIcon.svelte";
  import { KINDS } from "./kinds";
  import Note from "./Note.svelte";

  interface Props {
    extract?: Extract;
    transit?: Transit;
    /** точка на другом этаже */
    floor: Elsewhere | null;
    /** экранное положение значка или показанного места */
    anchor: Point;
    insets: { left: number; right: number };
    /** шаг, который сейчас показан на карте */
    shown: number | null;
    onshow: (step: number | null) => void;
    onphoto: () => void;
    onclose: () => void;
    onopen: (variant: string) => void;
  }
  let { extract, transit, floor, anchor, insets, shown, onshow, onphoto, onclose, onopen }: Props = $props();

  const kind = $derived(extract?.kind ?? "transit");
  const target = $derived(transit?.target ? mapOfVariant(app.catalog, transit.target) : undefined);
  const item = $derived((extract ?? transit)!);
  const name = $derived(pick(item.name));
  /** Условий для нового выхода у нас ещё нет, но источник назвал предмет */
  const note = $derived.by<NoteData | null>(() => {
    if (item.note || !extract?.item?.name) return item.note;
    const { name, count } = extract.item;
    const text = Object.fromEntries(
      LANGS.map(({ id }) => [id, count > 1 ? `${name[id]}, ${formatNumber(count)}` : name[id]]),
    ) as Text;
    return { steps: [{ icon: "item", at: null, ...text }], facts: [] };
  });

</script>

<FloatCard {anchor} {insets} color={KINDS[kind].color} label={name}>
  <header>
    <KindIcon {kind} />
    <div>
      <h2>{name}</h2>
      {#if kind !== "unknown" && kind !== "transit"}
        <small>{t(`audience.${kind}`)}</small>
      {:else if transit && !target}
        <small>{t("card.noMap")}</small>
      {/if}
    </div>
    <button aria-label={t("action.close")} onclick={onclose}>
      <svg viewBox="0 0 12 12"><path d="m2 2 8 8M10 2l-8 8" /></svg>
    </button>
  </header>
  <FloorLine {floor} />
  {#if item.edge}<p class="near">{t("card.edge")}</p>{/if}
  {#if note}
    <section><Note {note} {shown} {onshow} /></section>
  {/if}
  {#if item.photo}
    {#key item.photo}
      <button class="photo" title={t("photo.open")} aria-label={t("photo.open")} onclick={onphoto}>
        <img src={packedShot(item.photo, name).thumb} alt={name} />
      </button>
    {/key}
    {#if extract?.near}<p class="near">{t("photo.near")}</p>{/if}
  {/if}
  {#if extract?.error}<p class="near">{t("spot.rough", { meters: extract.error })}</p>{/if}
  {#if target && transit?.target}
    <button class="primary" onclick={() => onopen(transit!.target!)}>
      {t("card.openMap", { name: pick(target.name) })}
    </button>
  {/if}
</FloatCard>

<style>
  .near {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--muted);
  }
  header {
    display: flex;
    align-items: flex-start;
    gap: 9px;
  }
  header div {
    flex: 1;
  }
  h2 {
    margin: 0;
    font-size: 18px;
    line-height: 1.25;
    font-weight: 600;
  }
  small {
    font-size: 14px;
    color: var(--muted);
  }
  header button {
    padding: 5px;
    color: var(--muted);
  }
  header button:hover {
    color: var(--text);
  }
  header button svg {
    display: block;
    width: 12px;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  section {
    margin-top: 12px;
  }
  .photo {
    display: block;
    width: 100%;
    margin-top: 12px;
    cursor: zoom-in;
  }
  img {
    display: block;
    width: 100%;
    border-radius: 4px;
  }
  .photo:hover img {
    outline: 1px solid var(--muted);
  }
  .primary {
    width: 100%;
    margin-top: 14px;
  }
</style>
