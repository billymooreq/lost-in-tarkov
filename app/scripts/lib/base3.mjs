// Третья база (tarkov-database 3): читаем её файлы в удобный вид, ничего в ней не меняем.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ownTexts, withOwnFacts, withOwnTree } from "./own.mjs";
import { BASE3 } from "./paths.mjs";

export const hasBase3 = () => existsSync(join(BASE3, "data/facts.json"));
export const PAGES = join(BASE3, "bob main");
export const read = (path) => readFileSync(join(BASE3, path), "utf8");

/** Вместе со своими квестами, которых в базе ещё нет */
export const facts = () => withOwnFacts(JSON.parse(read("data/facts.json")));
export const tables = () => JSON.parse(read("data/tables.json"));
/** Объект D со страницы дерева: узлы, связи, значки */
export const treeData = () => withOwnTree(baseTree(), facts().quests);
export const baseTree = () => JSON.parse(/^const D=(.*?);?\r?$/m.exec(read("bob main/карта квестов.html"))[1]);

/** Прохождения: slug → строки по порядку. Пустые строки только для удобства чтения, в счёт не идут */
export function texts() {
  const out = {};
  for (const file of readdirSync(join(BASE3, "data/text")).sort()) {
    let current = null;
    for (const raw of read(`data/text/${file}`).split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith("@")) out[(current = line.slice(1))] = [];
      else if (line && current) out[current].push(line);
    }
  }
  return { ...out, ...ownTexts(facts().quests) };
}

export const fileOf = (address) => (address ? address.split("?")[0].split("/").pop() : "");
export const extOf = (address) => /\.\w+$/.exec(fileOf(address))?.[0].toLowerCase() ?? ".img";
/** Без невидимых знаков, которыми усыпаны тексты баз */
export const bareText = (s) => s.replace(/[\u200b-\u200f\ufeff]/g, "").trim();
/** Одинаково для названий из разных источников: регистр, ё, кавычки и невидимые знаки не важны */
export const norm = (s) =>
  s.toLowerCase().replace(/[\u200b-\u200f\ufeff]/g, "").replace(/ё/g, "е").replace(/\[pv[pe] zone\]/g, "").replace(/[^a-zа-я0-9]+/g, " ").trim();

const LETTERS = Object.fromEntries("а-a б-b в-v г-g д-d е-e ё-e ж-zh з-z и-i й-y к-k л-l м-m н-n о-o п-p р-r с-s т-t у-u ф-f х-h ц-ts ч-ch ш-sh щ-sch ъ- ы-y ь- э-e ю-yu я-ya".split(" ").map((x) => x.split("-")));
/** Русское название латиницей: так в базе записаны адреса предметов */
export const latin = (s) => s.toLowerCase().replace(/[а-яё]/g, (c) => LETTERS[c]).replace(/[."«»()',#№]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Локации в тексте. Правила те же, что в tools/build.py базы */
const PLACES = [
  ["shoreline", /Берег/], ["factory", /Завод(?!ск)/], ["the-lab", /Лаборатори(?!и Лаб)/], ["the-labyrinth", /Лабиринт/], ["icebreaker", /Ледокол/],
  ["woods", /(?<![а-яё])Лес(?:|а|у|ом)(?![а-яё])/], ["lighthouse", /Маяк(?!а выб)/], ["interchange", /Развязк/], ["reserve", /Резерв/], ["customs", /Таможн/],
  ["terminal", /Терминал/], ["streets-of-tarkov", /Улиц/], ["ground-zero", /Эпицентр/],
];
export const mapsIn = (text) => PLACES.filter(([, re]) => re.test(text)).map(([id]) => id);

/** Как локации названы в адресах базы */
export const MAP_SLUGS = {
  ulici: "streets-of-tarkov", tamozhnya: "customs", bereg: "shoreline", les: "woods", mayak: "lighthouse", rezerv: "reserve", razvyazka: "interchange",
  zavod: "factory", laboratoriya: "the-lab", epitsentr: "ground-zero", ledocol: "icebreaker", labirint: "the-labyrinth",
};
export const GIVERS = {
  Прапор: "prapor", Терапевт: "therapist", Скупщик: "fence", Лыжник: "skier", Миротворец: "peacekeeper", Механик: "mechanic", Барахольщик: "ragman",
  Егерь: "jaeger", Смотритель: "lightkeeper", Реф: "ref", "Водитель БТР": "btr-driver", Сюжет: "story",
};
/** Как торговцы записаны в таблицах базы */
export const TRADER_SLUGS = { ...Object.fromEntries(Object.values(GIVERS).map((x) => [x, x])), peacemaker: "peacekeeper", btr_driver: "btr-driver", storyteller: "story" };

const stem = (w) => (/^\d/.test(w) ? w : w.slice(0, 5));
const words = (s) => new Set(norm(s).split(" ").filter((w) => w.length > 2 || /^\d+$/.test(w)).map(stem));
function alike(a, b) {
  const [x, y] = [words(a), words(b)];
  if (!x.size || !y.size) return 0;
  return (2 * [...x].filter((w) => y.has(w)).length) / (x.size + y.size);
}
/** Цели базы и цели tarkov.dev: номер цели базы → номер чужой. Сомнительные не связываем */
export function matchGoals(ours, theirs) {
  const all = ours.flatMap((a, i) => theirs.map((b, j) => [alike(a, b) - Math.abs(i / ours.length - j / theirs.length) * 0.12, i, j])).sort((a, b) => b[0] - a[0]);
  const found = new Map();
  const taken = new Set();
  for (const [score, i, j] of all) {
    if (score < 0.42) break;
    if (found.has(i) || taken.has(j)) continue;
    found.set(i, j);
    taken.add(j);
  }
  // Осталась ровно одна цель с каждой стороны, и стоят они между одними и теми же соседями: это она и есть
  const left = [ours.keys().filter((i) => !found.has(i)).toArray(), theirs.keys().filter((j) => !taken.has(j)).toArray()];
  if (left[0].length === 1 && left[1].length === 1) {
    const [[i], [j]] = left;
    const between = [...found].every(([a, b]) => a < i === b < j);
    if (between) found.set(i, j);
  }
  return found;
}
