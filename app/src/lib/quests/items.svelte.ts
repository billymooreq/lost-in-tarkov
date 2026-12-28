// Предметы: названия, значки, где нужны и где взять. Читаются один раз, когда впервые понадобились.
import { getFind, getItems, getLayers, getMarks, report } from "../api";
import type { Text } from "../i18n.svelte";
import type { Item } from "./book";
import { type Cats, type Find, type Part, pointsOf as build } from "./finds";

let items = $state.raw<Record<string, Item> | null>(null);
let loading: Promise<void> | undefined;
export const loadItems = () => (loading ??= getItems().then((all) => void (items = all), (error) => void report(`items: ${error}`)));

export const itemOf = (id: string): Item | undefined => items?.[id];
export const itemName = (id: string): Text => {
  const item = items?.[id];
  return item ? { ru: item.ru, en: item.en ?? item.ru } : { ru: "", en: "" };
};

/** Все предметы: для поиска */
export const allItems = () => Object.entries(items ?? {}).map(([id, item]) => ({ id, ru: item.ru, en: item.en ?? item.ru, icon: item.icon, quest: !!item.quest }));

let layers: ReturnType<typeof getLayers> | undefined;
/** Точки появления. Нужны редко, поэтому читаются по первой просьбе */
export const pointsOf = async (map: string, layer: string) => (await (layers ??= getLayers()))[map]?.[layer] ?? [];

let cats: Promise<Cats> | undefined;
export const loadCats = () => (cats ??= getFind<Cats>("cats").then((all) => all ?? {}));
/** Последние открытые предметы: «Назад» и второе окно не читают их заново */
const recent = new Map<string, Promise<Find | null>>();
export function findOf(id: string): Promise<Find | null> {
  const known = recent.get(id) ?? getFind<Find>(id);
  recent.delete(id);
  recent.set(id, known);
  if (recent.size > 12) recent.delete(recent.keys().next().value!);
  return known;
}
/** Точки предмета на карте */
export async function itemPoints(id: string, map: string, part: Part) {
  await loadItems();
  const [find, all] = await Promise.all([findOf(id), loadCats()]);
  return find ? build(find, all, map, part, { marks: getMarks, layer: pointsOf }) : [];
}
