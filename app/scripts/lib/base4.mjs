// Четвёртая база (tarkov-database 4): метки карт, предметы и фото. Только читаем.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bareText, norm, TRADER_SLUGS } from "./base3.mjs";
import { onPlan } from "./houses.mjs";
import { BASE4 } from "./paths.mjs";

const MARKS = join(BASE4, "Метки для карты");
export const hasBase4 = () => existsSync(MARKS);
const read = (path) => readFileSync(join(BASE4, path), "utf8");

/** Насколько верить месту: 0 точно, 1 пересчитано, 2 примерно, 3 места нет */
const TRUST = { exact: 0, converted: 1, approx: 2, unknown: 3 };
/** Карты, где высота примерной метки взята с плана этажа. По точкам игры она верна почти везде, а на Резерве и Улицах только в трёх случаях из четырёх, там этажу не верим */
const LEVELS = new Set(["interchange", "the-lab", "factory", "shoreline", "customs", "ground-zero"]);
const THINGS = new Set(["Лут", "Контейнеры", "Двери"]);
/** Общие слова вместо названия: место они не описывают */
const EMPTY = /^(?:Без раздела|Квест(?: - .*| ".*"|\. .*)?|Ключи - .*|Спавн .* ключа)$/;
/** Цены выходов в базе устарели: их знает content/prices.json */
const PRICE = /[^.!?]*(?:известны разные цены|\d0 000|цен[аыу]|₽)[^.!?]*[.!?]?/gi;

/**
 * Метка стоит на плане дома сбоку от карты: место считаем по чертежу дома, этаж известен.
 * Точную точку игры не трогаем. Пересчитанную в базе берём, если она попала на тот же этаж рядом.
 */
const NEAR_PLAN = 2.5;
/**
 * Квартиры блока А «Кардинала» (Улицы): план сбоку, а база пересчитала его зеркально, мимо до 30 м. Чертежа дома у нас нет.
 * Пересчёт подобран по куртке, ящику с инструментами и сумке из данных игры, остальные места ложатся в пределах метра.
 */
const CARDINAL = new Set([10878, 10879, 10880, 10881, 10882, 10883, 13506, 13507, 13508, 13509, 13510, 13511, 13512, 14489, 15730, 15731]);
const cardinal = ({ x, y }) => { const [u, v] = [x - 46.163, 37.277 - y]; return [127.43 + 12.125 * u - 0.055 * v, 5, -40.43 + 0.055 * u + 12.125 * v].map((n) => Math.round(n * 10) / 10); };
function placeOf(map, x) {
  if (CARDINAL.has(x.id)) return cardinal(x.scheme);
  const p = x.position;
  const home = onPlan(map, x.scheme);
  if (!home || x.accuracy === "exact") return null;
  const fits = p && p.y !== null && p.y > home.range[0] && p.y <= home.range[1];
  if (p && fits && x.accuracy === "converted" && Math.hypot(p.x - home.p[0], p.z - home.p[1]) < NEAR_PLAN) return null;
  return [home.p[0], fits && x.accuracy === "converted" ? p.y : home.y, home.p[1]].map((v) => Math.round(v * 10) / 10);
}

/** Все метки: { id, m, c, name, text, p, trust, photo, key, quest, outline, icon } */
export function marks() {
  const out = [];
  // У каждой метки свой рисунок: у ключей от комнат и от машины он разный
  const icons = new Map(Object.values(JSON.parse(read("data/markers.json")).maps).flat().map((x) => [x.id, x.icon]));
  for (const file of readdirSync(MARKS).filter((f) => f.endsWith(".json")).sort()) {
    const { markers } = JSON.parse(readFileSync(join(MARKS, file), "utf8"));
    if (!Array.isArray(markers)) continue;
    for (const x of markers) {
      const exit = x.group === "Выходы";
      const clean = (s) => bareText((exit ? (s ?? "").replace(PRICE, "") : (s ?? "")).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ");
      const { position: p } = x;
      const fixed = x.accuracy === "unknown" ? null : placeOf(file.slice(0, -5), x);
      const guess = x.accuracy === "approx" && (x.height_estimated || !LEVELS.has(file.slice(0, -5)) || !THINGS.has(x.group));
      out.push({
        id: x.id, m: file.slice(0, -5), c: x.category, group: x.group, kind: x.category_name, name: clean(x.name), text: clean(x.description),
        p: fixed ? fixed : p && x.accuracy !== "unknown" ? [p.x, guess ? null : (p.y ?? null), p.z] : null, home: !!fixed, trust: fixed ? 1 : p ? (TRUST[x.accuracy] ?? 3) : 3,
        photo: x.photo ? decodeURIComponent(x.photo.split("/").pop()) : null, key: x.key ?? null, quest: x.quest ?? null, outline: x.outline ?? null, icon: icons.get(x.id) ?? null,
      });
    }
  }
  return out;
}
/** Что сказать о месте: описание, а если его нет, осмысленное название */
export const wordsOf = (mark) => [EMPTY.test(mark.name) ? "" : mark.name, mark.text].filter(Boolean).join(". ").replace(/([.!?])\. /g, "$1 ").replace(/(.{8,}?) \1(?=$|[ .])/g, "$1");
export const photoPath = (name) => join(BASE4, "img/places", name);

/** Карты в таблицах «Где можно найти предмет» */
const MAPS = { streets: "streets-of-tarkov", labs: "the-lab" };
const BENCH = { 2: "lavatory", 6: "water", 7: "medstation", 8: "kitchen", 10: "workbench", 11: "intel", 19: "still" };
const part = (page, title) => page.split(`\n#2 ${title}`)[1]?.split("\n#2 ")[0] ?? "";
const number = (s) => Number(s.replace(/\s/g, "").replace(",", "."));

/** Таблицы обмена и крафта: только строки, где предмет получают */
function rowsOf(section, slug, mark) {
  return section.split(new RegExp(`\n${mark}\\|(?=\\{)`)).slice(1).flatMap((row) => {
    const [head, rest = ""] = row.split("Необходимые предметы|");
    const [need, result = ""] = rest.split("|Результат|");
    const cells = (s) => [...s.matchAll(/<\/ru\/item\/([\w-]+)>([^|]*)\|\{img\/items\/([\w-]+)\.\w+\}\|x\|([\d\s]+)(\|\{img\/icons\/wrench\.svg\})?/g)].map((x) => ({ slug: x[1], short: bareText(x[2]), id: x[3], n: number(x[4]), tool: !!x[5] }));
    const made = cells(result).find((x) => x.slug === slug);
    return made ? [{ head, need: cells(need), n: made.n, limit: Number(/Лимит\|:\|(\d+)/.exec(result)?.[1] ?? 0) }] : [];
  });
}

/** Название предмета → что о нём сказано. Цены барахолки не берём: они устарели */
export function goods() {
  const { slug: slugs, pages, icon } = JSON.parse(read("data/items.json"));
  const out = new Map();
  for (const [name, slug] of Object.entries(slugs)) {
    const page = pages[slug];
    if (!page) continue;
    const where = part(page, "Где можно найти предмет");
    const cats = [...where.matchAll(/filter\/(containers|spawns)\/(\d+)>/g)].map((x) => (x[1] === "containers" ? "c" : "s") + x[2]);
    const buy = [...(page.split("#3 Покупка предмета")[1]?.split("\n#")[0] ?? "").matchAll(/traders\/([\w-]+)\.png\}\|\{img\/icons\/loyalty\/loyalty_(\d)\.svg\}\|([\d\s.,]+)\|([₽$€])/g)].map((x) => ({ tr: TRADER_SLUGS[x[1]] ?? x[1], l: Number(x[2]), price: number(x[3]), cur: x[4] }));
    out.set(norm(name), {
      name, slug, cats: [...new Set(cats)], buy, icon: icon?.[slug] ?? null,
      total: Object.fromEntries([...where.matchAll(/maps\/([\w-]+)\.svg\}\|[^|]+\|(\d+)/g)].map((x) => [MAPS[x[1]] ?? x[1], Number(x[2])])),
      barter: rowsOf(part(page, "Бартер предмета"), slug, "Торговец").map((r) => ({ ...r, tr: TRADER_SLUGS[/traders\/([\w-]+)\.png/.exec(r.head)?.[1]], l: Number(/loyalty_(\d)/.exec(r.head)?.[1] ?? 1) })),
      craft: rowsOf(part(page, "Крафты предмета"), slug, "Модуль убежища").map((r) => ({ ...r, b: BENCH[/hideout\/(\d+)-/.exec(r.head)?.[1]], l: Number(/\|(\d)\|уровень/.exec(r.head)?.[1] ?? 1), name: /\}\|([^|]+)\|/.exec(r.head)?.[1] })),
    });
  }
  return out;
}

const lines = (path) => read(path).split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => l.split("|"));
const nums = (s) => (s?.match(/\d+/g) ?? []).map(Number);
/** Квестовые предметы и сюжетные находки: квест, название, номера меток «где взять» и «куда заложить», текст */
export const hunts = () => [
  ...lines("data/quest_items.txt").map(([quest, name, find, put, ...text]) => ({ quest, name, find: nums(find), put: nums(put), text: text.join("|") })),
  ...lines("data/story_items.txt").map(([quest, name, find, ...text]) => ({ quest, name, find: nums(find), put: [], text: text.join("|"), story: true })),
];
const LOCATIONS = { Берег: "shoreline", Завод: "factory", Лаборатория: "the-lab", Лабиринт: "the-labyrinth", Ледокол: "icebreaker", Лес: "woods", Маяк: "lighthouse", Развязка: "interchange", Резерв: "reserve", Таможня: "customs", Терминал: "terminal", "Улицы Таркова": "streets-of-tarkov", Эпицентр: "ground-zero" };
/** Координаты тех же предметов: «название|квест» → { find, put } */
export function spotsOf() {
  const { items } = JSON.parse(read("Игровые координаты/координаты.json"));
  const place = ({ loc, x, y, z, status }) => {
    if (!LOCATIONS[loc]) throw new Error(`координаты.json: незнакомая локация ${loc}`);
    return x === undefined || x === null || status === "unknown" ? null : { m: LOCATIONS[loc], p: [x, y ?? null, z], trust: TRUST[status] ?? 2 };
  };
  return items.map((i) => ({ name: i.item, quest: /«(.+)»/.exec(i.src)?.[1] ?? "", story: i.kind !== "Квестовые предметы", find: (i.find ?? []).map(place).filter(Boolean), put: (i.put ?? []).map(place).filter(Boolean) }));
}
