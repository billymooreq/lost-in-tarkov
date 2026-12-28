<script lang="ts">
  // Что включить на карте: лут, ключи, ящики, двери, рычаги
  import { signUrl } from "./api";
  import { settings } from "./app.svelte";
  import { pick, t } from "./i18n.svelte";
  import type { KindRow, Legend } from "./marks.svelte";

  let { legend, counts }: { legend: Legend; /** вид → сколько точек на этой карте */ counts: Record<string, number> } = $props();

  let text = $state("");
  const clean = (s: string) => s.toLowerCase().replaceAll("ё", "е").trim();
  const wanted = $derived(clean(text));
  /** Чего на карте нет, того нет и в списке */
  const sections = $derived(
    legend.sections
      .map((s) => ({ ...s, all: s.kinds.filter((k) => counts[k.id]) }))
      .map((s) => ({ ...s, kinds: wanted ? s.all.filter((k) => clean(`${k.ru} ${k.en}`).includes(wanted)) : s.all }))
      .filter((s) => s.kinds.length),
  );
  const isOn = (id: string) => settings.kinds.includes(id);
  const unfolded = (id: string) => settings.kindsOpen.includes(id);
  const fold = (id: string) => (settings.kindsOpen = unfolded(id) ? settings.kindsOpen.filter((x) => x !== id) : [...settings.kindsOpen, id]);
  /** Включить или выключить виды. Выбор на других картах тот же, поэтому чужие виды не трогаем */
  function put(kinds: KindRow[], on: boolean) {
    const ids = kinds.map((k) => k.id);
    settings.kinds = [...settings.kinds.filter((id) => !ids.includes(id)), ...(on ? ids : [])];
    if (on) settings.kindsOff = false;
  }
  const some = $derived(settings.kinds.some((id) => counts[id]));
</script>

<section data-legend>
  <button class="title" aria-expanded={unfolded("all")} onclick={() => fold("all")}>
    <span>{t("legend.title")}</span>
    <svg viewBox="0 0 12 12" class={unfolded("all") ? "up" : ""}><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
  </button>
  {#if some}
    <button class="link off" onclick={() => (settings.kindsOff = !settings.kindsOff)}>{t(settings.kindsOff ? "legend.show" : "legend.hide")}</button>
  {/if}
  {#if unfolded("all")}
    <label>
      <input type="text" placeholder={t("legend.find")} aria-label={t("legend.find")} bind:value={text} />
      {#if text}<button aria-label={t("legend.clear")} title={t("legend.clear")} onclick={() => (text = "")}>×</button>{/if}
    </label>
    {#each sections as s (s.id)}
      {const open = $derived(!!wanted || unfolded(s.id))}
      {const chosen = $derived(s.all.filter((k) => isOn(k.id)).length)}
      <div class="head">
        <button class="name" aria-expanded={open} onclick={() => fold(s.id)}>
          <svg viewBox="0 0 12 12" class={open ? "open" : ""}><path d="M4.5 2.5 8 6 4.5 9.5" /></svg>
          <span>{pick(s)}</span>{#if chosen}<b>{chosen}</b>{/if}
        </button>
        <button class="link" onclick={() => put(s.kinds, true)}>{t("legend.all")}</button>
        <button class="link" onclick={() => put(s.kinds, false)}>{t("legend.none")}</button>
      </div>
      {#if open}
        <ul>
          {#each s.kinds as kind (kind.id)}
            <li>
              <button role="switch" data-kind={kind.id} aria-checked={isOn(kind.id)} class={settings.kindsOff ? "idle" : ""} onclick={() => put([kind], !isOn(kind.id))}>
                <i><img src={signUrl(kind.sign)} alt="" loading="lazy" /></i>
                <span>{pick(kind)}</span>
                <small>{counts[kind.id]}</small>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    {:else}
      <p>{t("legend.empty")}</p>
    {/each}
  {/if}
</section>

<style>
  section {
    border-top: 1px solid var(--line);
    padding-bottom: 8px;
  }
  .title {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 9px 14px 6px;
    font-size: 16px;
    font-weight: 600;
    text-align: left;
  }
  .title:hover,
  .name:hover,
  li button:hover {
    background: var(--panel-2);
  }
  svg {
    flex: none;
    width: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .up {
    rotate: 180deg;
  }
  .open {
    rotate: 90deg;
  }
  .off {
    margin: 0 14px 6px;
    font-size: 14px;
  }
  p {
    margin: 0;
    padding: 2px 14px 6px;
    font-size: 13px;
    line-height: 1.3;
    color: var(--muted);
  }
  label {
    position: relative;
    display: block;
    padding: 2px 12px 6px;
  }
  input {
    width: 100%;
    padding: 5px 26px 5px 9px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--panel-2);
    color: var(--text);
    font: inherit;
    font-size: 14px;
  }
  label button {
    position: absolute;
    right: 14px;
    top: 2px;
    width: 26px;
    height: 30px;
    color: var(--muted);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-right: 14px;
    font-size: 13px;
  }
  .name {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 4px 6px 12px;
    font-size: 15px;
    line-height: 1.2;
    text-align: left;
  }
  .name b {
    font-size: 13px;
    color: var(--green);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0 0 4px;
  }
  li button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 4px 14px 4px 16px;
    font-size: 14px;
    line-height: 1.2;
    text-align: left;
    color: #9a9a9a;
  }
  li i {
    flex: none;
    width: 28px;
    height: 22px;
    display: grid;
    place-items: center;
    opacity: 0.5;
  }
  li img {
    max-width: 28px;
    max-height: 22px;
  }
  li small {
    margin-left: auto;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  li [aria-checked="true"]:not(.idle) {
    color: var(--text);
    box-shadow: inset 3px 0 var(--green);
  }
  li [aria-checked="true"]:not(.idle) i {
    opacity: 1;
  }
  li .idle[aria-checked="true"] {
    box-shadow: inset 3px 0 var(--line);
  }
</style>
