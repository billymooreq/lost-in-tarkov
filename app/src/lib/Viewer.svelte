<script lang="ts">
  import { t } from "./i18n.svelte";
  import { viewer } from "./lightbox.svelte";

  const photos = $derived(viewer.shown?.photos ?? []);
  const index = $derived(viewer.shown?.index ?? 0);
  const photo = $derived(photos[index]);
  /** крупного снимка в папке не оказалось */
  let broken = $state.raw<string | null>(null);
  const src = $derived(broken === photo?.src ? (photo.fallback ?? photo.src) : photo?.src);
</script>

{#if photo}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="viewer" role="dialog" aria-label={photo.name} tabindex="-1" onclick={(e) => e.target === e.currentTarget && viewer.close()}>
  <img {src} alt={photo.name} onerror={() => (broken = photo.src)} />
  <div class="caption">
    <strong>{photo.name}</strong>
    <span>{t("photo.count", { index: index + 1, count: photos.length })}</span>
  </div>
  {#if photos.length > 1}
    <button class="arrow" aria-label={t("photo.previous")} title={t("photo.previous")} onclick={() => viewer.step(-1)}>
      <svg viewBox="0 0 12 12"><path d="M8 1.5 3.5 6 8 10.5" /></svg>
    </button>
    <button class="arrow next" aria-label={t("photo.next")} title={t("photo.next")} onclick={() => viewer.step(1)}>
      <svg viewBox="0 0 12 12"><path d="M4 1.5 8.5 6 4 10.5" /></svg>
    </button>
  {/if}
  <button class="close" aria-label={t("action.close")} title={t("action.close")} onclick={viewer.close}>
    <svg viewBox="0 0 12 12"><path d="m2 2 8 8M10 2l-8 8" /></svg>
  </button>
</div>
{/if}

<style>
  .viewer {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: grid;
    grid-template-rows: 1fr auto;
    place-items: center;
    padding: 20px 72px 14px;
    background: #0b0d0fe6;
  }
  img {
    max-width: 100%;
    max-height: 100%;
    min-height: 0;
    object-fit: contain;
    border-radius: 4px;
    /* пустая рамка, пока снимок открывается, не нужна */
    pointer-events: none;
  }
  .caption {
    display: flex;
    gap: 14px;
    align-items: baseline;
    padding-top: 10px;
    font-size: 17px;
  }
  .caption span {
    font-size: 14px;
    color: var(--muted);
  }
  button {
    position: absolute;
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 4px;
    background: var(--panel);
    border: 1px solid var(--line);
  }
  button:hover {
    background: var(--panel-2);
  }
  svg {
    width: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .arrow {
    top: calc(50% - 24px);
    left: 12px;
  }
  .arrow.next {
    left: auto;
    right: 12px;
  }
  .close {
    top: 12px;
    right: 12px;
  }
</style>
