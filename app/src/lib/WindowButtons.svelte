<script lang="ts">
  // Кнопки окна: заголовка Windows у нас нет
  import { onMount } from "svelte";
  import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
  import { raidHide } from "./api";
  import { raid } from "./app.svelte";
  import { t } from "./i18n.svelte";

  const win = getCurrentWebviewWindow();
  let maximized = $state(false);
  /** Меню раскладок Windows 11 живёт в невидимом окне над кнопкой: наведение приходит оттуда */
  let over = $state(false);
  onMount(() => {
    const look = () => void win.isMaximized().then((on) => (maximized = on));
    look();
    const stop = [win.onResized(look), win.listen<boolean>("maximize-hover", (e) => (over = e.payload))];
    return () => stop.forEach((off) => void off.then((f) => f()));
  });
</script>

<div class="window">
  {#if !raid}
  <button title={t("window.minimize")} aria-label={t("window.minimize")} onclick={() => win.minimize()}><svg viewBox="0 0 12 12"><path d="M1.5 6.5h9" /></svg></button>
  <button class={[over && "over"]} title={t(maximized ? "window.restore" : "window.maximize")} aria-label={t(maximized ? "window.restore" : "window.maximize")} onclick={() => win.toggleMaximize()}>
    <svg viewBox="0 0 12 12"><path d={maximized ? "M3.5 3.5v-2h7v7h-2M1.5 3.5h7v7h-7z" : "M1.5 1.5h9v9h-9z"} /></svg>
  </button>
  {/if}
  <button class="x" title={t(raid ? "raid.hide" : "action.close")} aria-label={t(raid ? "raid.hide" : "action.close")} onclick={() => (raid ? raidHide() : win.close())}><svg viewBox="0 0 12 12"><path d="m1.5 1.5 9 9M10.5 1.5l-9 9" /></svg></button>
</div>

<style>
  .window {
    display: flex;
    flex: none;
    height: 100%;
  }
  button {
    width: 44px;
    height: 100%;
    display: grid;
    place-items: center;
    color: #b8b8b8;
    transition: background-color 0.12s;
  }
  button:hover,
  .over {
    color: #fff;
    background: #ffffff14;
  }
  .x:hover {
    background: #c4372f;
  }
  button:focus-visible {
    outline-offset: -3px;
  }
  svg {
    width: 11px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.1;
  }
</style>
