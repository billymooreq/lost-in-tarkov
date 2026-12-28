<script lang="ts">
  import { packChoose, progressExport, progressImport } from "./api";
  import { raid, settings } from "./app.svelte";
  import Dialog from "./Dialog.svelte";
  import { formatDay, formatSize, LANGS, t } from "./i18n.svelte";
  import { images, setImages } from "./images.svelte";
  import { EMPTY, readProgress } from "./quests/book";
  import { loadBook, replace, store } from "./quests/progress.svelte";
  import RaidSettings from "./raid/RaidSettings.svelte";

  let { onclose, onabout }: { onclose: () => void; onabout: () => void } = $props();

  let packError = $state(false);
  let message = $state<"progress.saved" | "progress.loaded" | "progress.bad" | "progress.save" | null>(null);
  let resetting = $state(false);

  void loadBook();

  async function choosePack() {
    packError = false;
    try {
      const next = await packChoose(t("images.choosePack"));
      if (next) setImages(next);
    } catch {
      packError = true;
    }
  }
  async function save() {
    try {
      if (await progressExport(JSON.stringify(store.progress, null, 1), t("progress.export"))) message = "progress.saved";
    } catch {
      message = "progress.save";
    }
  }
  async function load() {
    try {
      const text = await progressImport(t("progress.import"));
      if (text === null) return;
      await loadBook();
      const next = readProgress(text, store.book!);
      if (next) replace(next);
      message = next ? "progress.loaded" : "progress.bad";
    } catch {
      message = "progress.bad";
    }
  }
  function reset() {
    replace(EMPTY);
    resetting = false;
    message = null;
  }
</script>

<Dialog title={t("settings.title")} {onclose}>
  <h3>{t("settings.language")}</h3>
  <div class="langs" role="group" aria-label={t("settings.language")}>
    {#each LANGS as l (l.id)}
      <button lang={l.id} aria-pressed={l.id === settings.lang} onclick={() => (settings.lang = l.id)}>{l.label}</button>
    {/each}
  </div>

  <RaidSettings />

  {#if images.status.complete}
    <h3>{t("images.both")}</h3>
    <p>{t("images.complete", { photos: formatSize(images.status.photos ?? 0), maps: formatSize(images.status.pack?.bytes ?? 0) })}</p>
  {:else}
    <h3>{t("images.pack")}</h3>
    <p>{images.status.pack ? t("images.packOn", { size: formatSize(images.status.pack.bytes) }) : t("images.packOff")}</p>
    {#if packError}<p class="warn">{t("images.packBad")}</p>{/if}
    <button class="action" onclick={choosePack}>{t("images.choosePack")}</button>
  {/if}

  <h3>{t("progress.title")}</h3>
  <div class="row">
    {#if !raid}
      <button class="action" onclick={save}>{t("progress.export")}</button>
      <button class="action" onclick={load}>{t("progress.import")}</button>
    {/if}
    {#if resetting}
      <button class="action danger" onclick={reset}>{t("progress.resetSure")}</button>
      <button class="link" onclick={() => (resetting = false)}>{t("action.cancel")}</button>
    {:else}
      <button class="link" onclick={() => (resetting = true)}>{t("progress.reset")}</button>
    {/if}
  </div>
  {#if raid}<p class="hint">{t("raid.files")}</p>{/if}
  {#if message}<p class="hint">{t(message)}</p>{/if}

  <div class="foot">
    {#if store.book}<span>{t("footer.data", { date: formatDay(store.book.data.date) })}</span>{/if}
    <button class="link" data-about onclick={onabout}>{t("about.title")}</button>
  </div>
</Dialog>

<style>
  .langs {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 4px;
    overflow: hidden;
  }
  .langs button {
    padding: 5px 14px;
    color: var(--muted);
  }
  .langs button:hover {
    color: var(--text);
  }
  .langs button[aria-pressed="true"] {
    background: var(--green-deep);
    color: #fff;
    font-weight: 600;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  p.warn {
    color: var(--orange);
  }
  p.hint {
    margin-top: 6px;
    font-size: 14px;
    color: var(--muted);
  }
  .foot {
    display: flex;
    justify-content: space-between;
    margin-top: 18px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    font-size: 14px;
    color: var(--muted);
  }
  .danger {
    background: #a83f3f;
    color: #fff;
  }
</style>
