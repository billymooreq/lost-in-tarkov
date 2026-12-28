<script lang="ts">
  import { openLink } from "./api";
  import { app } from "./app.svelte";
  import Dialog from "./Dialog.svelte";
  import { pick, t } from "./i18n.svelte";

  let { onclose }: { onclose: () => void } = $props();

  /** Карты по авторам: у SVG и тайлов они разные и могут смениться в источнике */
  const credits = $derived.by(() => {
    const groups = new Map<string, { author: string; link: string; svg: boolean; names: string[] }>();
    for (const { name, config } of app.catalog) {
      if (!config) continue;
      const svg = !!config.svgUrl;
      const key = `${config.author}|${svg}`;
      const group = groups.get(key) ?? { author: config.author, link: config.authorLink, svg, names: [] };
      group.names.push(pick(name));
      groups.set(key, group);
    }
    return [...groups.values()];
  });
</script>

{#snippet link(url: string, text: string)}
  <button class="link" onclick={() => openLink(url)}>{text}</button>
{/snippet}

<Dialog title="Lost in Tarkov" {onclose}>
  <p>{t("about.text")}</p>
  <h3>{t("about.data")}</h3>
  <p>{t("about.dataText")} {@render link("https://tarkov.dev", "tarkov.dev")}.</p>
  <p>
    {t("about.conditions")}
    {@render link("https://escapefromtarkov.fandom.com/wiki/Escape_from_Tarkov_Wiki", "Escape from Tarkov Wiki")},
    {t("about.license")}
    {@render link("https://creativecommons.org/licenses/by-nc-sa/3.0/", "CC BY-NC-SA")}.
  </p>
  <p>{t("about.photos")}</p>
  <p>{t("about.font")} Inter, SIL Open Font License 1.1.</p>
  <h3>{t("about.maps")}</h3>
  {#each credits as c (c.author + c.svg)}
    <p>
      {c.names.join(", ")}. {t("about.author")}
      {@render link(c.link, c.author)}{#if c.svg},
        {@render link("https://github.com/the-hideout/tarkov-dev-svg-maps/", "tarkov-dev-svg-maps")},
        {t("about.license")}
        {@render link("https://creativecommons.org/licenses/by-nc-sa/4.0/", "CC BY-NC-SA 4.0")}.
        {t("about.changes")}
      {:else}.{/if}
    </p>
  {/each}
</Dialog>
