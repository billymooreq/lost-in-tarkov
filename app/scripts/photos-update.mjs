// Готовит фото выходов: сопоставляет снимки с выходами, сжимает и складывает в данные программы.
// Готовые файлы пропускает, поэтому после добавления снимков просто запустите ещё раз:
//
//   npm run photos:update
//
// Снимки: tarkov-database/extarction-image/<Карта>/<Тип> - <Название>.<расширение>
// Типы: ЧВК, Дикий, Совместный, Секретный, Переход. Если название не совпадает с тем, что в игре,
// или снимок не подходит, это записывается в photos.config.json.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const SIZE = 1280;
const THUMB = 480;
const QUALITY = 70;
const FOLDERS = {
  Берег: "shoreline", Завод: "factory", Лаборатория: "the-lab", Лабиринт: "the-labyrinth", Ледокол: "icebreaker",
  Лес: "woods", Маяк: "lighthouse", Развязка: "interchange", Резерв: "reserve", Таможня: "customs",
  Терминал: "terminal", Улицы: "streets-of-tarkov", Эпицентр: "ground-zero",
};
const TARGETS = { ...FOLDERS, Лабораторию: "the-lab", Развязку: "interchange", Таможню: "customs", "Улицы Таркова": "streets-of-tarkov" };
const FACTIONS = { ЧВК: ["pmc", "shared"], Дикий: ["scav", "shared"], Совместный: ["shared"], Секретный: ["pmc", "scav", "shared"] };

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const source = path("../../tarkov-database/extarction-image");
const data = path("../src-tauri/data");
const out = join(data, "photos");
if (!existsSync(source)) {
  console.log("Папки со снимками нет, остаются уже готовые фото");
  process.exit(0);
}
const { maps } = JSON.parse(readFileSync(join(data, "compact.json"), "utf8"));
const config = JSON.parse(readFileSync(path("photos.config.json"), "utf8"));
const same = (s) => s.toLowerCase().replace(/ё/g, "е").replace(/\([^)]*\)/g, "").replace(/[^a-zа-я0-9]+/g, " ").trim();

/** К чему относится снимок: [{ kind, name, factions }] или строка с причиной, почему непонятно */
function owners(folder, name) {
  const map = maps[FOLDERS[folder]];
  if (!map) return `незнакомая карта «${folder}»`;
  const [, type, title] = /^(.+?) - (.+)$/.exec(name) ?? [];
  if (type === "Переход") {
    const target = TARGETS[title.replace(/^(На|В) /, "")];
    // Переход может вести на вариант карты: с Улиц на Эпицентр 21+
    const transit = map.transits.find((t) => target && t.target?.startsWith(target));
    return transit ? [{ kind: "transit", name: transit.target }] : `нет перехода «${title}»`;
  }
  const allowed = FACTIONS[type];
  if (!allowed) return `незнакомый тип «${type}»`;
  const wanted = config.match[`${folder}/${name}`];
  const found = map.extracts.filter(
    (e) => allowed.includes(e.faction) && (wanted ? wanted.includes(e.name.en) : same(e.name.ru) === same(title)),
  );
  const names = [...new Set(found.map((e) => e.name.en))];
  if (!names.length || (wanted && names.length < wanted.length)) return `нет выхода «${title}»`;
  return names.map((n) => ({ kind: "extract", name: n, factions: found.filter((e) => e.name.en === n).map((e) => e.faction) }));
}

const hashOf = (body) => createHash("sha256").update(`${SIZE}/${THUMB}/${QUALITY}/`).update(body).digest("hex").slice(0, 12);
const photos = [];
const rejected = [];
const problems = [];
const jobs = new Map();
for (const folder of readdirSync(source, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  for (const file of readdirSync(join(source, folder)).filter((f) => /\.(jpe?g|png|webp|avif)$/i.test(f)).sort()) {
    const name = file.replace(/\.\w+$/, "");
    const id = `1/extarction-image/${folder}/${file}`;
    const reason = config.reject[`${folder}/${name}`];
    if (reason) {
      rejected.push({ source: id, reason });
      continue;
    }
    const found = owners(folder, name);
    if (typeof found === "string") {
      problems.push(`${id}: ${found}`);
      continue;
    }
    const body = readFileSync(join(source, folder, file));
    const hash = hashOf(body);
    jobs.set(hash, body);
    for (const owner of found) photos.push({ map: FOLDERS[folder], ...owner, file: hash, source: id });
    const near = config.near[`${folder}/${name}`];
    if (near) photos.push({ map: FOLDERS[folder], ...near, file: hash, source: id, near: true });
  }
}
// Снимки из второй базы, у них свои названия
for (const { file, ...owner } of config.more) {
  const from = path(`../../${file.replace(/^1/, "tarkov-database").replace(/^2/, "tarkov-database2")}`);
  if (!existsSync(from)) {
    problems.push(`нет файла ${file}`);
    continue;
  }
  const body = readFileSync(from);
  jobs.set(hashOf(body), body);
  photos.push({ ...owner, file: hashOf(body), source: file });
}
if (problems.length) {
  console.error(`Не удалось сопоставить снимки, добавьте их в scripts/photos.config.json:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
let made = 0;
await Promise.all(
  [...jobs].map(async ([hash, body]) => {
    for (const [suffix, size] of [["", SIZE], [".thumb", THUMB]]) {
      const target = join(out, `${hash}${suffix}.webp`);
      if (existsSync(target)) continue;
      await sharp(body).rotate().resize(size, size, { fit: "inside", withoutEnlargement: true }).webp({ quality: QUALITY, effort: 6 }).toFile(target);
      made++;
    }
  }),
);
for (const file of readdirSync(out)) if (!jobs.has(file.split(".")[0])) rmSync(join(out, file));
writeFileSync(join(data, "photos.json"), JSON.stringify({ photos, rejected }, null, 1) + "\n");

const bytes = readdirSync(out).reduce((sum, f) => sum + statSync(join(out, f)).size, 0);
console.log(`Фото: ${jobs.size}, новых файлов ${made}, всего ${(bytes / 1048576).toFixed(1)} МБ, отклонено ${rejected.length}`);
console.log("Выходы без фото:");
for (const [id, map] of Object.entries(maps)) {
  // Варианты карты (ночь, 21+) показывают фото основной
  if (!Object.values(FOLDERS).includes(id)) continue;
  const own = photos.filter((p) => p.map === id);
  const missing = [
    ...map.extracts.filter((e) => !own.some((p) => p.kind === "extract" && p.name === e.name.en && p.factions.includes(e.faction))).map((e) => `${e.name.ru} (${e.faction})`),
    ...map.transits.filter((t) => !own.some((p) => p.kind === "transit" && p.name === t.target)).map((t) => t.name.ru),
  ];
  if (missing.length) console.log(`  ${map.name.ru}: ${missing.join(", ")}`);
}
