<script lang="ts">
  // Одинаковое для обоих окон: вопрос об отметке, «Отменить», фото крупно, меню, связь с другим окном
  import { onMount } from "svelte";
  import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
  import { catchUp, flush, keepSettings, raid, readMail, settings, takeTabs } from "./app.svelte";
  import { watchAside } from "./aside";
  import { setLang } from "./i18n.svelte";
  import { loadImages } from "./images.svelte";
  import Menu from "./Menu.svelte";
  import { menu } from "./contextmenu.svelte";
  import Ask from "./quests/Ask.svelte";
  import { dismiss, refresh, store } from "./quests/progress.svelte";
  import Toast from "./quests/Toast.svelte";
  import { watchRaid } from "./raid/raid.svelte";
  import Viewer from "./Viewer.svelte";

  let { onclosing }: { onclosing?: () => void } = $props();
  $effect(keepSettings);
  $effect(() => setLang(settings.lang));
  $effect(() => {
    if (raid) document.documentElement.style.setProperty("--see", String(settings.seeApp / 100));
  });
  onMount(() => {
    watchAside();
    watchRaid();
    void loadImages();
    void readMail();
    void getCurrentWebviewWindow().listen<string>("news", ({ payload }) => {
      if (payload === "mail") void readMail();
      else if (payload === "progress") void refresh();
      else if (payload === "tabs") void takeTabs();
      else if (payload === "closing") void flush().finally(() => onclosing?.());
    });
  });
  /** Свёрнутое окно спит: перед сном записываем, проснулись: узнаём, что изменилось без нас */
  function onVisible() {
    if (document.hidden) return void flush();
    catchUp();
    void refresh();
    void readMail();
    void takeTabs();
  }
</script>

<!-- Ушли в другую программу: окно поверх игры должно открыть то же, что здесь -->
<svelte:window onblur={() => void flush()} />
<svelte:document onvisibilitychange={onVisible} />

{#if store.notice || store.trouble}<Toast ondismiss={dismiss} />{/if}
{#if store.question}<Ask plan={store.question} />{/if}
<Viewer />
{#if menu.shown}{#key menu.shown}<Menu {...menu.shown} />{/key}{/if}
