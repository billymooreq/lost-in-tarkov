// Как называется страница и какой у неё значок: для вкладок, меню и недавно закрытых.
import { app } from "./app.svelte";
import { pick, t } from "./i18n.svelte";
import type { Quest } from "./quests/book";
import type { ICONS } from "./quests/icons";
import { itemName, itemOf, loadItems } from "./quests/items.svelte";
import { store } from "./quests/progress.svelte";
import type { View } from "./tabs";

export interface Page {
  name: string;
  icon: keyof typeof ICONS;
  quest?: Quest;
}
export function pageOf(view: View): Page {
  // Предмет поверх страницы: открыта карточка предмета, её и называем
  if (view.overlay && "box" in view.overlay) return { name: view.overlay.box.t, icon: "item" };
  if (view.overlay && "item" in view.overlay && itemOf(view.overlay.item)) return { name: pick(itemName(view.overlay.item)), icon: "item" };
  if (view.overlay) void loadItems();
  if (view.screen === "new") return { name: t("tabs.new"), icon: "plus" };
  if (view.screen === "maps") return { name: pick(app.mapName(view.map ?? app.catalog[0].id)), icon: "map" };
  const quest = view.quest ? store.book?.byId.get(view.quest) : undefined;
  return quest ? { name: pick(quest), icon: "quests", quest } : { name: t(`tab.${view.tab}`), icon: view.tab };
}
