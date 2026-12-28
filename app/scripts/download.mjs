// Скачивает источники в .cache/raw. Программа сама в сеть не ходит, вся сеть здесь.
//
//   node scripts/download.mjs
//
// Пишем только полный набор: не скачалось что-то одно, остаётся прежнее.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RAW } from "./lib/paths.mjs";
import { hasBase, readBase } from "./lib/base.mjs";
import { fetchPages } from "./lib/wiki-pages.mjs";

const API = "https://json.tarkov.dev";
const AGENT = { "User-Agent": "tarkov-info" };
const FILES = {
  ...Object.fromEntries(
    ["maps", "maps_ru", "maps_en", "items_ru", "items_en", "tasks", "tasks_ru", "tasks_en", "traders", "traders_ru", "traders_en", "items", "barters", "crafts", "hideout"].map((n) => [n, `${API}/regular/${n}`]),
  ),
  pve_tasks: `${API}/pve/tasks`,
  mapconfig: "https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json",
};
export const STORY = {
  tour: "Tour", witness: "Accidental Witness", skies: "Falling Skies", here: "They Are Already Here", batya: "Batya", fire: "Blue Fire",
  ticket: "The Ticket", unheard: "The Unheard", boreas: "Boreas", labyrinth: "The Labyrinth (story chapter)", endings: "Endings",
};

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: AGENT });
      if (!res.ok) throw new Error(`ответ ${res.status}`);
      return { body: Buffer.from(await res.arrayBuffer()), modified: res.headers.get("last-modified") };
    } catch (error) {
      if (attempt === 3) throw new Error(`${url}: ${error.message}`);
      await new Promise((ok) => setTimeout(ok, 1000 * attempt));
    }
  }
}

const work = `${RAW}.new`;
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, "svg"), { recursive: true });

const modified = {};
await Promise.all(
  Object.entries(FILES).map(async ([name, url]) => {
    const { body, modified: date } = await get(url);
    JSON.parse(body.toString("utf8"));
    writeFileSync(join(work, `${name}.json`), body);
    if (date) modified[name] = date;
  }),
);

const config = JSON.parse(readFileSync(join(work, "mapconfig.json"), "utf8"));
const svgs = new Set(JSON.stringify(config).match(/https:\/\/assets\.tarkov\.dev\/[\w\-/.]+\.svg/g));
await Promise.all([...svgs].map(async (url) => writeFileSync(join(work, "svg", url.split("/").pop()), (await get(url)).body)));

const { tasks } = JSON.parse(readFileSync(join(work, "tasks.json"), "utf8")).data;
const page = (link) => decodeURIComponent(link.split("/wiki/")[1]).split("#")[0].replace(/_/g, " ");
const wiki = await fetchPages([...Object.values(STORY), ...Object.values(tasks).map((t) => t.wikiLink && page(t.wikiLink)).filter(Boolean)]);
writeFileSync(join(work, "wiki_en.json"), JSON.stringify(wiki));
// Русская вики нужна только там, где в базе нет прохождения
const { ruPages } = JSON.parse(readFileSync(new URL("../content/quests.json", import.meta.url), "utf8"));
const ru = await fetchPages(Object.values(ruPages), "ru");
// У остальных смотрим только дату правки: не стала ли вики новее базы
const own = hasBase() ? readBase().map((f) => f.wiki && decodeURIComponent(f.wiki.split("/ru/wiki/")[1]).replace(/_/g, " ")).filter(Boolean) : [];
const now = await fetchPages(own, "ru", "timestamp|ids");
ru.dates = Object.fromEntries(own.map((t) => [t, now.pages[now.links[t]]?.date]).filter(([, d]) => d));
writeFileSync(join(work, "wiki_ru.json"), JSON.stringify(ru));

const newest = (names) => new Date(Math.max(...names.map((n) => Date.parse(modified[n] ?? 0) || 0))).toISOString();
writeFileSync(join(work, "dates.json"), JSON.stringify({ maps: newest(["maps", "maps_ru", "maps_en"]), tasks: newest(["tasks", "tasks_ru", "tasks_en"]) }));
if (existsSync(RAW)) rmSync(RAW, { recursive: true });
renameSync(work, RAW);
console.log(`Скачано: ${Object.keys(FILES).length} файлов данных, ${svgs.size} рисунков, ${Object.keys(wiki.pages).length} страниц вики`);
