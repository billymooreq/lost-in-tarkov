<script lang="ts">
  // «Режим рейда» в настройках: выключатель, две клавиши, прозрачность
  import { settings } from "../app.svelte";
  import { t } from "../i18n.svelte";
  import { SEE } from "../settings";
  import { chordOf, DEFAULTS, isHeld, labelOf, type RaidView } from "./hotkeys";
  import { picking, raidMode, sendKeys, toggleRaid } from "./raid.svelte";

  const ROWS = [
    { view: "map", field: "raidMap" },
    { view: "app", field: "raidApp" },
  ] as const;
  const SLIDERS = [
    { field: "seeMap", label: "raid.seeMap" },
    { field: "seeApp", label: "raid.seeApp" },
  ] as const;
  let chosen = $state<RaidView | null>(null);
  let trouble = $state<"raid.bad" | "raid.same" | null>(null);
  const changed = $derived(settings.raidMap !== DEFAULTS.map || settings.raidApp !== DEFAULTS.app);

  function choose(view: RaidView | null) {
    chosen = view;
    picking.on = view !== null;
    trouble = null;
  }
  function key(event: KeyboardEvent) {
    if (!chosen) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape") return choose(null);
    if (event.repeat || isHeld(event.code)) return;
    const chord = chordOf(event);
    const [mine, other] = chosen === "map" ? (["raidMap", "raidApp"] as const) : (["raidApp", "raidMap"] as const);
    if (!chord) trouble = "raid.bad";
    else if (chord === settings[other]) trouble = "raid.same";
    else {
      settings[mine] = chord;
      choose(null);
      void sendKeys();
    }
  }
  function reset() {
    [settings.raidMap, settings.raidApp] = [DEFAULTS.map, DEFAULTS.app];
    choose(null);
    void sendKeys();
  }
  $effect(() => () => void (picking.on = false));
</script>

<svelte:window onkeydowncapture={key} onblur={() => choose(null)} />

<div class="head">
  <h3>{t("raid.title")}</h3>
  <button class="switch" role="switch" aria-checked={raidMode.on} aria-label={t("raid.title")} data-raid-switch onclick={toggleRaid}><i></i></button>
</div>
<p>{t("raid.about")}</p>
<p class="hint">{t("raid.note", { map: labelOf(settings.raidMap), app: labelOf(settings.raidApp) })}</p>

<div class="cols">
<div class="keys">
  {#each ROWS as { view, field } (view)}
    <span>{t(`raid.${view}`)}</span>
    <button class={["key", chosen === view && "wait"]} data-key={view} onclick={() => choose(chosen === view ? null : view)}>{chosen === view ? t("raid.press") : labelOf(settings[field])}</button>
    {#if raidMode.busy.includes(view) && chosen !== view}<p class="warn" role="alert">{t("raid.busy", { key: labelOf(settings[field]) })}</p>{/if}
    {#if chosen === view && trouble}<p class="warn" role="alert">{t(trouble)}</p>{/if}
  {/each}
  {#if changed}<button class="link reset" data-reset onclick={reset}>{t("raid.reset")}</button>{/if}
</div>
  <div class="sliders">
    {#each SLIDERS as { field, label } (field)}
      <label><span>{t(label)}</span><b>{settings[field]}%</b><input type="range" min={SEE.from} max={SEE.to} step="5" data-see={field} bind:value={settings[field]} /></label>
    {/each}
  </div>
  <!-- Образец: слева снег, справа ночь -->
  <div class="sample" aria-hidden="true" style:--map={settings.seeMap / 100} style:--app={settings.seeApp / 100}>
    <svg viewBox="0 0 120 84">
      <path class="draw" d="M8 12h50v24h26v36H22V52H8z" />
      <path class="wall" d="M8 12h50v24h26v36H22V52H8zM34 12v24h24M22 52h32v20M58 36v16h26" />
      <circle cx="46" cy="24" r="5" /><circle cx="70" cy="60" r="5" />
    </svg>
    <span>{t("raid.title")}</span>
  </div>
</div>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .switch {
    margin-top: 9px;
    width: 42px;
    height: 23px;
    padding: 3px;
    border-radius: 12px;
    background: #5b5b5b;
    transition: background-color 0.13s;
  }
  .switch i {
    display: block;
    width: 17px;
    height: 17px;
    border-radius: 50%;
    background: #fff;
    transition: translate 0.13s;
  }
  .switch[aria-checked="true"] {
    background: var(--green);
  }
  .switch[aria-checked="true"] i {
    translate: 19px;
  }
  p.hint {
    font-size: 14px;
    color: var(--muted);
  }
  .keys {
    display: grid;
    grid-template-columns: max-content 1fr;
    align-content: start;
    align-items: center;
    gap: 6px 12px;
  }
  .keys p {
    grid-column: 1 / -1;
    margin: 0;
  }
  p.warn {
    font-size: 14px;
    color: var(--orange);
  }
  .key {
    height: 32px;
    padding: 0 10px;
    white-space: nowrap;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--panel-2);
    font-weight: 600;
  }
  .key:hover {
    border-color: var(--muted);
  }
  .wait {
    border-color: var(--green);
    color: var(--green);
    font-weight: 400;
  }
  .reset {
    grid-column: 1 / -1;
    justify-self: start;
    font-size: 14px;
  }
  .cols {
    display: grid;
    grid-template-columns: 1.15fr 1fr 170px;
    align-items: start;
    gap: 22px;
    margin: 8px 0 4px;
  }
  .sliders {
    display: grid;
    gap: 5px;
  }
  label {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 10px;
  }
  label b {
    font-weight: 600;
  }
  input {
    grid-column: 1 / -1;
    width: 100%;
    margin: 0;
    accent-color: var(--green);
  }
  .sample {
    position: relative;
    height: 88px;
    border-radius: 6px;
    overflow: hidden;
    background: linear-gradient(90deg, #e9eef2 50%, #0c1012 50%);
  }
  .sample svg {
    position: absolute;
    inset: 2px auto auto 40px;
    width: 90px;
  }
  .draw {
    fill: #b9b9b3;
    opacity: var(--map);
  }
  .wall {
    fill: none;
    stroke: #55585a;
    stroke-width: 1.5;
    opacity: var(--map);
  }
  .sample circle {
    fill: var(--green);
    stroke: #12161a;
    stroke-width: 1.2;
  }
  .sample span {
    position: absolute;
    inset: auto 0 0;
    padding: 1px 10px;
    font-size: 12.5px;
    text-align: center;
    background: rgb(36 36 36 / var(--app));
  }
</style>
