// Живые ссылки карточек: куда ведёт каждая. Наружу программа не выходит.
import { app } from "../app.svelte";
import { pick, t } from "../i18n.svelte";
import { type Link, placesLeft, placesOn, type Quest } from "./book";
import { store } from "./progress.svelte";

/** Подсказка при наведении */
export function titleOf(link: Link): string {
  if (link.k === "map") return t("link.map", { name: pick(app.mapName(link.m)) });
  if (link.k === "item") return t("link.item");
  if (link.k === "box") return t("link.box");
  return t("link.quest");
}

export function follow(link: Link, quest: Quest) {
  if (link.k === "map") {
    // Ссылка просто на карту: места текущего этапа, а если их там нет, то все
    const all = () => { const now = placesLeft(store.progress, quest, link.m); return now.length ? now : placesOn(store.progress, quest, link.m); };
    const places = link.places ?? (link.layer ? [] : all());
    app.showOnMap({ map: link.m, places, quest: quest.id, title: link.t, layer: link.layer, near: link.near && places.length > 0 });
  } else if (link.k === "item") app.openOverlay({ item: link.id });
  else if (link.k === "box") app.openOverlay({ box: link });
  else {
    const target = store.book!.byId.get(link.id);
    if (target) app.openQuest(target);
  }
}
