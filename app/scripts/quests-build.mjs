// Готовит то, чего нет в третьей базе: точки, связи и английские тексты из скачанного (.cache/raw), двух первых баз
// и папки content. Результат лежит в .cache/dev, его забирает cards-build.mjs.
//
//   node scripts/quests-build.mjs
//
// Главный источник базa tarkov-database: её тексты и условия важнее. Все расхождения с другими источниками
// складываются в .cache/mismatches.json, новые (которых нет в content/mismatches.json) печатаются.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hasBase, list, readBase } from "./lib/base.mjs";
import { fromMarkdown, fromWikitext, wikiSection } from "./lib/blocks.mjs";
import { APP, BASE2, CONTENT, DATA, DEV, RAW } from "./lib/paths.mjs";
import { pageUrl } from "./lib/wiki-pages.mjs";

const json = (dir, name) => JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
if (!hasBase()) throw new Error("Нет папки tarkov-database: без неё квесты не собрать");

const raw = json(RAW, "tasks").data;
const tasks = Object.values(raw.tasks);
const dict = { ru: { ...json(RAW, "items_ru").data, ...json(RAW, "tasks_ru").data }, en: { ...json(RAW, "items_en").data, ...json(RAW, "tasks_en").data } };
const traderDict = { ru: json(RAW, "traders_ru").data, en: json(RAW, "traders_en").data };
const rawTraders = json(RAW, "traders").data;
const rawMaps = Object.values(json(RAW, "maps").data.maps ?? json(RAW, "maps").data);
const compact = json(DATA, "compact").maps;
const wiki = json(RAW, "wiki_en");
const wikiRu = json(RAW, "wiki_ru");
const fixes = json(CONTENT, "quests");
const pointsFile = json(CONTENT, "points");
const dates = json(RAW, "dates");

const problems = [];
const mismatches = [];
const differ = (quest, what, base, other, when = "") => mismatches.push({ quest, what, base, other, when });

// ---------- Общее ----------
const bare = (s) => s.replace(/[\u200b-\u200f\ufeff]/g, "").replace(/\s*\[PV[PE] ZONE\]/g, "").trim();
const say = (key) => ({ ru: bare(dict.ru[key] ?? ""), en: bare(dict.en[key] ?? "") });
const item = (id) => say(`${id} Name`);
const cyr = (s) => /[а-яё]/i.test(s);
const round = (n) => Math.round(n * 10) / 10;

const MAIN = { "night-factory": "factory", "infected-factory": "factory", "ground-zero-21": "ground-zero", "ground-zero-tutorial": "ground-zero", "the-lab-dark": "the-lab" };
const mapOf = Object.fromEntries(rawMaps.map((m) => [m.id, MAIN[m.normalizedName] ?? m.normalizedName]));
const baseMaps = new Set(rawMaps.filter((m) => !MAIN[m.normalizedName]).map((m) => m.id));
const mapNames = Object.fromEntries(Object.entries(compact).map(([id, m]) => [id, m.name]));
const mapset = Object.fromEntries(json(DATA, "mapset").maps.map((m) => [m.id, m]));
const mapsOf = (ids) => [...new Set((ids ?? []).map((id) => mapOf[id]).filter((m) => mapNames[m]))];
const MAPS = [...new Set(Object.values(mapOf))].filter((m) => mapNames[m]);

const TRADERS = {
  prapor: "#c0563f", therapist: "#5f9ecb", skier: "#6fa85e", peacekeeper: "#4f86d8", mechanic: "#9aa7b4", ragman: "#b98bd0",
  jaeger: "#a8904b", fence: "#8a7f6d", lightkeeper: "#d8b13f", "btr-driver": "#5fae9a", ref: "#d9743a",
};
const traderId = (id) => rawTraders[id]?.normalizedName;
const traderName = (slug) => {
  const t = Object.values(rawTraders).find((t) => t.normalizedName === slug);
  return { ru: traderDict.ru[t.name], en: traderDict.en[t.name] };
};
const traders = Object.entries(TRADERS).map(([id, color]) => ({ id, ...traderName(id), color }));
const byRu = Object.fromEntries(traders.map((t) => [t.ru, t.id]));
for (const t of tasks) if (!TRADERS[traderId(t.trader)]) problems.push(`незнакомый торговец у «${say(t.name).ru}»`);
const needLevel = (slug, loyalty) =>
  Object.values(rawTraders).find((t) => t.normalizedName === slug)?.levels.find((l) => l.level === loyalty)?.requiredPlayerLevel ?? 0;

// ---------- Файлы базы ----------
const files = readBase();
const slugs = new Map(tasks.map((t) => [t.normalizedName, t]));
const fileOf = new Map();
for (const f of files.filter((f) => f.slug && slugs.has(f.slug))) fileOf.set(f.slug, f);
const norm = (s) => s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, " ").trim();
for (const t of tasks) {
  if (fileOf.has(t.normalizedName)) continue;
  const f = files.find((f) => !f.slug && byRu[f.trader] === traderId(t.trader) && norm(f.title) === norm(say(t.name).ru));
  if (f) fileOf.set(t.normalizedName, f);
}
const used = new Set(fileOf.values());
const STORY = [
  ["tour", "Тур"], ["skies", "Небеса в огне"], ["witness", "Случайный свидетель"], ["batya", "Батя"], ["here", "Они уже здесь"], ["fire", "Синий Огонь"],
  ["unheard", "Неизвестные"], ["labyrinth", "Лабиринт"], ["ticket", "Билет"], ["boreas", "Борей"], ["endings", "Концовки"],
];
const unlinked = files.filter((f) => !used.has(f) && f.trader !== "Сюжет").map((f) => `${f.trader}/${f.file}`);

// ---------- Места ----------
/** Близкие точки одного места сливаем: в данных одна вещь бывает записана по нескольку раз */
function cluster(places) {
  const out = [];
  for (const p of places) {
    const near = out.find((o) => o.m === p.m && Math.hypot(o.p[0] - p.p[0], (o.p[1] ?? 0) - (p.p[1] ?? 0), o.p[2] - p.p[2]) < 3);
    if (!near) out.push(p);
    else if (p.o && !near.o) near.o = p.o;
  }
  return out;
}
const xyz = (p) => [round(p.x), round(p.y), round(p.z)];
const fromZone = (z) => ({
  m: mapOf[z.map], p: xyz(z.position), top: round(z.top ?? z.position.y), bottom: round(z.bottom ?? z.position.y),
  ...(z.outline?.length > 2 ? { o: z.outline.map((c) => [round(c.x), round(c.z)]) } : {}),
});
const fromPlace = (map, e) => ({ m: map, p: e.pos.map(round), top: e.top, bottom: e.bottom, o: e.outline });

const db2 = existsSync(join(BASE2, "координаты.json")) ? json(BASE2, "координаты")["пункты"] : [];
const DB2MAPS = {
  Маяк: "lighthouse", Ледокол: "icebreaker", Таможня: "customs", Лес: "woods", Берег: "shoreline", Развязка: "interchange", Улицы: "streets-of-tarkov",
  "Улицы Таркова": "streets-of-tarkov", Резерв: "reserve", Завод: "factory", Эпицентр: "ground-zero", Лаборатория: "the-lab", Лабиринт: "the-labyrinth", Терминал: "terminal",
};
const stats = { exact: 0, about: 0, none: 0, spots: 0, aboutSpots: 0, notFound: [] };
const points = [];
{
  const left = new Set(db2.map((x) => `${x["карта"]} | ${x["пункт"]}`));
  for (const p of pointsFile.points) {
    const source = db2.find((x) => `${x["карта"]} | ${x["пункт"]}` === p.source);
    if (!source) {
      problems.push(`в tarkov-database2 больше нет пункта «${p.source}», поправьте content/points.json`);
      continue;
    }
    left.delete(p.source);
    const about = source["статус"] !== "точно";
    const map = DB2MAPS[source["карта"]] ?? DB2MAPS[source["точки"][0]?.["карта"]];
    const places = (source["точки"] ?? []).map((t, i) => {
      const { x, z, "погрешность_м": error } = t["игровые"];
      const y = t["игровые"].y ?? p.y;
      const m = DB2MAPS[t["карта"]];
      const rough = about || error > 10 || m === "terminal";
      const floors = mapset[m].floors.length > 0;
      return {
        m, p: [x, y ?? null, z], top: y ?? 0, bottom: y ?? 0, id: t.id,
        ...(rough ? { r: Math.max(error, 3) } : {}),
        ...(p.floor === "?" || (y == null && floors) ? { f: "?" } : {}),
        ...(p.factions ? { fac: p.factions[i] } : {}),
        ...(t["фото"] ? { shots: [t["фото"]] } : {}),
      };
    });
    // Место и дверь в него стоят рядом: оставляем обе, если это разные точки
    if (source["ещё_фото"]?.length && places[0]) places[0].shots = [...(places[0].shots ?? []), ...source["ещё_фото"]];
    stats[!places.length ? "none" : places.some((x) => x.r) ? "about" : "exact"]++;
    stats.spots += places.length;
    stats.aboutSpots += places.filter((x) => x.r).length;
    if (!places.length) stats.notFound.push(p.source);
    points.push({ id: createHash("sha1").update(p.source).digest("hex").slice(0, 8), for: p.for, map: places[0]?.m ?? map, ru: p.ru, en: p.en, places });
  }
  for (const p of pointsFile.own) {
    points.push({
      id: p.id, for: p.for, map: p.map, ru: p.ru, en: p.en,
      places: p.spots.map((s) => ({ m: p.map, p: s.at, top: s.at[1] ?? 0, bottom: s.at[1] ?? 0, ...(s.error > 10 ? { r: s.error } : {}), ...(s.at[1] == null && mapset[p.map].floors.length ? { f: "?" } : {}) })),
    });
  }
  for (const s of left) problems.push(`новый пункт в tarkov-database2 без текста: «${s}», добавьте в content/points.json`);
}
const pointsFor = (key) => points.filter((p) => p.for.includes(key));

// ---------- Цели ----------
const RAID = new Set(["visit", "shoot", "extract", "findQuestItem", "plantItem", "plantQuestItem", "mark", "useItem", "experience", "findItem"]);
function goalOf(o, i, t, file) {
  const ru = fixes.goals[o.id] ?? bare(dict.ru[o.description] ?? "");
  const en = bare(dict.en[o.description] ?? "");
  const text = { ru, en };
  if (!cyr(ru)) problems.push(`цель без русского текста: ${o.id} «${en}» (${file.title}), добавьте перевод в content/quests.json`);
  if (!en) problems.push(`цель без английского текста: ${o.id} (${file.title})`);
  const only = o.questItem ?? (o.items?.length === 1 ? o.items[0] : null) ?? o.markerItem;
  const thing = only && (raw.questItems?.[only] ? say(raw.questItems[only].name ?? `${only} Name`) : item(only));
  const has = (lang) => thing?.[lang] && norm(text[lang]).includes(norm(thing[lang]).slice(0, 14));
  // У Эпицентра 21+ и ночного Завода карта та же, но часть зон в данных сдвинута на 40 м: верим зонам основного варианта
  const main = (o.zones ?? []).filter((z) => baseMaps.has(z.map)).map((z) => mapOf[z.map]);
  const zones = (o.zones ?? []).filter((z) => baseMaps.has(z.map) || !main.includes(mapOf[z.map]));
  let places = [...zones.map(fromZone), ...(o.possibleLocations ?? []).flatMap((l) => l.positions.map((p) => ({ m: mapOf[l.map], p: xyz(p), top: round(p.y), bottom: round(p.y) })))];
  let maps = mapsOf(o.maps);
  if (o.exitName) {
    const name = o.exitName.trim();
    const transit = /TRANSIT_(\d+)/.exec(name)?.[1];
    for (const m of maps.length ? maps : MAPS) {
      if (transit) places.push(...compact[m].transits.filter((x) => x.id === transit).map((x) => fromPlace(m, x)));
      else {
        const ids = rawMaps.filter((r) => mapOf[r.id] === m).flatMap((r) => r.extracts ?? []).filter((e) => e.name.trim() === name).map((e) => e.id);
        places.push(...compact[m].extracts.filter((e) => ids.includes(e.id)).map((e) => fromPlace(m, e)));
      }
    }
  }
  const way = fixes.goalPlaces[o.id];
  if (way) places.push(...compact[way[0]].transits.filter((x) => x.target?.startsWith(way[1])).map((x) => fromPlace(way[0], x)));
  // Есть и у нас, и в tarkov.dev: своё нужно только там, где у tarkov.dev пусто
  const own = pointsFor(`goal:${o.id}`).flatMap((p) => p.places);
  if (own.length && places.length) {
    const far = own.filter((p) => !places.some((q) => q.m === p.m && Math.hypot(q.p[0] - p.p[0], q.p[2] - p.p[2]) <= (p.r ?? 10)));
    if (far.length) {
      differ(file.title, `место цели «${ru}»`, far.map((p) => p.p.join(", ")).join("; "), places.map((p) => p.p.join(", ")).join("; "));
      places = own;
    }
  } else if (own.length) places = own;
  // Цель названа для одной карты, а в данных игры зоны и с чужих
  const here = fixes.goalMaps[o.id];
  if (here) [places, maps] = [places.filter((p) => here.includes(p.m)), here];
  places = cluster(places.filter((p) => mapNames[p.m]));
  if (!maps.length) maps = [...new Set(places.map((p) => p.m))];
  if (maps.length > 8) maps = [];
  // Найденное в рейде без указания карты ищут где угодно
  const paired = o.type === "giveItem" && t.objectives.some((x) => x.type === "findItem" && x.items.join() === o.items.join());
  const any = !maps.length && !t.arena && (RAID.has(o.type) || (o.type === "giveItem" && o.foundInRaid && !paired));
  // «Достичь нужного уровня навыка» без самого уровня бесполезно
  if (o.type === "skill" && o.level) for (const l of ["ru", "en"]) text[l] += `: ${o.level}`;
  return {
    id: o.id, type: o.type, ...text,
    ...(thing && !has("ru") && thing.ru ? { item: thing } : {}),
    ...(o.count > 1 ? { n: o.count } : {}),
    ...(o.optional ? { opt: true } : {}),
    ...(o.foundInRaid ? { fir: true } : {}),
    ...(maps.length ? { maps } : {}),
    ...(any ? { any: true } : {}),
    ...(places.length ? { places } : {}),
  };
}

// ---------- Награды по-английски, русские берём из базы ----------
const num = (n) => n.toLocaleString("en-US");
const STATIONS = Object.fromEntries(Object.entries({
  "5d484fba654e7600691aadf7": "Lavatory", "5d484fcd654e7668ec2ec322": "Nutrition unit", "5d484fd1654e76006732bf2e": "Workbench",
  "5d484fda654e7600681d9315": "Medstation", "5d484fdf654e7600691aadf8": "Intelligence center",
}));
const SKILLS = {
  Surgery: "Хирургия", Health: "Здоровье", StressResistance: "Стрессоустойчивость", DMR: "Марксманские винтовки", CovertMovement: "Скрытное перемещение", Shotgun: "Дробовики",
  Melee: "Ближний бой", Throwing: "Метание", LMG: "Ручные пулемёты", HMG: "Станковые пулемёты", Charisma: "Харизма", Launcher: "Гранатомёты", AttachedLauncher: "Подствольные гранатомёты",
  Vitality: "Живучесть", Immunity: "Иммунитет", AimDrills: "Прицеливание", Sniper: "Снайперские винтовки", Search: "Обыск", Attention: "Внимательность", TroubleShooting: "Устранение неисправностей",
  WeaponTreatment: "Обслуживание оружия", Intellect: "Интеллект", Pistol: "Пистолеты", Strength: "Сила", Assault: "Штурмовые винтовки", Revolver: "Револьверы", SMG: "Пистолеты-пулемёты",
  Perception: "Восприятие", LightVests: "Лёгкие бронежилеты", HeavyVests: "Тяжёлые бронежилеты", HideoutManagement: "Управление убежищем", MagDrills: "Работа с магазинами", Crafting: "Крафт",
  Endurance: "Выносливость", Metabolism: "Метаболизм",
};
const spaced = (s) => (/^[A-Z]+$/.test(s) ? s : s.replace(/([a-z])([A-Z])/g, "$1 $2"));
function rewardsEn(r, xp) {
  const out = [];
  if (xp) out.push(`XP: ${num(xp)}`);
  for (const s of r.traderStanding ?? []) out.push(`Reputation, ${traderName(traderId(s.trader)).en}: ${s.standing > 0 ? "+" : ""}${s.standing}`);
  for (const i of r.items ?? []) out.push(`${item(i.item).en}: ${num(i.count)}`);
  for (const s of r.skillLevelReward ?? []) out.push(`${spaced(s.skill)} skill: +${s.level}`);
  for (const o of r.offerUnlock ?? []) out.push(`Unlocks purchase from ${traderName(traderId(o.trader)).en} (level ${o.level}): ${item(o.item).en}`);
  for (const c of r.craftUnlock ?? []) {
    if (!STATIONS[c.station]) problems.push(`незнакомая станция убежища ${c.station}`);
    out.push(`Unlocks craft (${STATIONS[c.station]}, level ${c.level}): ${item(c.item).en}`);
  }
  for (const t of r.traderUnlock ?? []) out.push(`Unlocks trader: ${traderName(traderId(t)).en}`);
  for (const a of r.achievement ?? []) out.push(`Achievement: ${dict.en[`${a} name`] ?? ""}`.trim());
  return out.filter((l) => !/:\s*(\d+)?$/.test(l) || /: \d/.test(l)).filter((l) => !l.startsWith(":")).map(usual);
}
/** «Пистолет … По умолчанию» значит «обычная сборка»: игроку это слово ничего не говорит */
const usual = (l) => l.replace(/ (?:По умолчанию|Default)(?=$|:)/g, "");
const rewardsRu = (text) => list(text).map((l) => usual(l).replace(/^Навык (\w+):/, (_, s) => (SKILLS[s] ? `Навык «${SKILLS[s]}»:` : (problems.push(`навык без перевода: ${s}`), s))));

// ---------- Гайды ----------
const guides = {};
const count = { base: 0, wikiRu: 0, rewritten: 0, ru: 0, en: 0, none: [], noEn: [] };
const LICENSE = "CC BY-NC-SA";
const enPage = (link) => wiki.pages[wiki.links[decodeURIComponent(link.split("/wiki/")[1]).split("#")[0].replace(/_/g, " ")]] && wiki.links[decodeURIComponent(link.split("/wiki/")[1]).split("#")[0].replace(/_/g, " ")];
/** Дежурная строка «нужен N уровень»: уровень уже стоит вверху карточки, а числа в гайдах часто старые */
const oldLevels = [];
function withoutLevel(blocks, f) {
  const LEVEL = /^Для доступа к квесту необходимо, чтобы ваш персонаж получил (\d+) уровень\.?$/;
  const listed = blocks.findIndex(([kind, body]) => kind === "l" && body.some(([, line]) => LEVEL.test(line)));
  if (listed >= 0) {
    const level = blocks[listed][1].find(([, line]) => LEVEL.test(line))[1].match(/\d+/)[0];
    if (level !== f.fields["Уровень игрока"]) oldLevels.push({ quest: bare(f.title), guide: +level, base: +f.fields["Уровень игрока"] || null });
    const rest = blocks[listed][1].filter(([, line]) => !LEVEL.test(line));
    return rest.length ? blocks.with(listed, ["l", rest]) : blocks.filter((_, i) => i !== listed);
  }
  const at = blocks.findIndex(([kind, text]) => kind === "p" && LEVEL.test(text));
  if (at < 0) return blocks;
  const level = blocks[at][1].match(/\d+/)[0];
  if (level !== f.fields["Уровень игрока"]) oldLevels.push({ quest: bare(f.title), guide: +level, base: +f.fields["Уровень игрока"] || null });
  const lonely = blocks[at - 1]?.[0] === "h" && (blocks[at + 1]?.[0] ?? "h") === "h";
  return blocks.filter((_, i) => i !== at && !(lonely && i === at - 1));
}
/** Сначала рассказ, потом справка: таблицу предметов перед текстом переносим в конец */
const LOST = [
  [/Этот (?:квестовый )?предмет [^.]*только[^.]*(?:актив|задани)[^.]*\..*(?:потеря|потерян|утерян)[^.]*\./gi, "Лежит на месте, только пока квест взят. Погибли с ним: придётся забирать снова."],
  [/(?:This|The) quest item can only be found (?:if|when)(?: the| this)? quest is active\..*(?:lose it|lost upon death)\./g, "Only spawns while the quest is active. Die with it and you have to pick it up again."],
];
function readable(blocks) {
  const title = (b) => !!b && (b[0] === "h" || (b[0] === "p" && /^\*\*[^*]+\*\*:?$/.test(b[1])));
  let out = blocks.filter(([kind, body]) => !(kind === "p" && /^[\d\s.]+$/.test(body)));
  const table = out.findIndex(([kind], i) => kind === "t" && (i === 0 || (title(out[i - 1]) && /предмет|items/i.test(out[i - 1][1]))));
  if (table >= 0) {
    let from = table;
    while (from > 0 && title(out[from - 1]) && out[from - 1][1] !== "Важно") from--;
    // Примечание к таблице («*Этот предмет…») уходит вместе с ней
    let to = table + 1;
    while (out[to]?.[0] === "p" && /^\\?\*(?!\*)/.test(out[to][1])) to++;
    if (out[to]) out = [...out.slice(0, from), ...out.slice(to), ...out.slice(from, to)];
  }
  out = out.filter((b, i) => !(b[0] === "h" && b[1] === "Важно" && (!out[i + 1] || title(out[i + 1]) || out[i + 1][0] === "t")));
  return out.map((b) => (b[0] === "t" ? ["t", b[1].map((row) => row.map((cell) => LOST.reduce((c, [re, to]) => c.replace(re, to), cell)))] : b));
}
function guideOf(t, f) {
  const out = {};
  let blocks = fromMarkdown(f.sections["Прохождение"] ?? "");
  let source = { date: f.date, url: f.wiki, ...(f.rewritten ? { own: true } : {}) };
  if (blocks.length) count[f.rewritten ? "rewritten" : "base"]++;
  else {
    const page = wikiRu.pages[wikiRu.links[fixes.ruPages[t.normalizedName]]];
    if (!page) problems.push(`в базе пустое «Прохождение»: ${f.title}, добавьте страницу русской вики в content/quests.json`);
    else blocks = fromWikitext(wikiSection(page.text, "Выполнение") ?? "");
    if (blocks.length) count.wikiRu++;
    source = page ? { date: page.date, url: pageUrl(wikiRu.links[fixes.ruPages[t.normalizedName]], "ru") } : source;
  }
  blocks = readable(withoutLevel(blocks, f));
  if (blocks.length) (out.ru = { blocks, ...source, license: LICENSE }), count.ru++;
  const tips = list(f.sections["Дополнительно"]).filter((l) => !fixes.hideTips.some((h) => l.startsWith(h))).map((l) => l.replace(/\*\*/g, ""));
  if (tips.length) out.tips = tips;
  const title = t.wikiLink && enPage(t.wikiLink);
  const page = title && wiki.pages[title];
  if (page) {
    const parts = ["Guide", "Build", "Builds", "Notes"].map((n) => wikiSection(page.text, n)).filter(Boolean);
    const en = readable(fromWikitext(parts.join("\n")));
    if (en.length) (out.en = { blocks: en, date: page.date, url: pageUrl(title), license: LICENSE }), count.en++;
    else count.noEn.push(t.normalizedName);
  } else count.noEn.push(t.normalizedName);
  if (!out.ru && !out.en) count.none.push(t.normalizedName);
  return out;
}

// ---------- Квесты ----------
const VARIANT = [[/\(вариант (\d)\)/, "(variant $1)"], [/\((BEAR|USEC)\)/, "($1)"]];
const quests = tasks.map((t) => {
  const f = fileOf.get(t.normalizedName);
  const name = say(t.name);
  if (!f) {
    problems.push(`нет файла в базе: «${name.ru}» (${t.normalizedName})`);
    return null;
  }
  t.arena = /\[PV[PE] ZONE\]/.test(dict.ru[t.name]);
  const trader = traderId(t.trader);
  const ruName = bare(f.title);
  const suffix = VARIANT.map(([re, en]) => re.exec(ruName)?.[0].replace(re, en)).find(Boolean);
  if (norm(ruName.replace(/\((?:вариант \d|BEAR|USEC)\)/, "")) !== norm(name.ru)) differ(ruName, "название", ruName, name.ru);

  const level = Number(f.fields["Уровень игрока"] ?? 0);
  if (level !== (t.minPlayerLevel || 0) && !(level <= 1 && t.minPlayerLevel <= 1)) differ(ruName, "уровень игрока", level || "нет", t.minPlayerLevel || "нет");
  const loyalty = (f.fields["Уровень лояльности"] ?? "").split(/[,;] ?/).filter(Boolean).map((s) => {
    const [, who, n] = /^(.+) (\d)$/.exec(s) ?? [];
    if (!byRu[who]) problems.push(`не разобрать лояльность «${s}» у «${ruName}»`);
    return [byRu[who], Number(n)];
  });
  const their = t.traderRequirements.filter((r) => r.requirementType === "level").map((r) => [traderId(r.trader), r.value]);
  for (const [who, n] of their) if (!loyalty.some(([w, l]) => w === who && l === n)) differ(ruName, "уровень лояльности", f.fields["Уровень лояльности"] ?? "нет", `${traderName(who).ru} ${n}`);
  const only = f.fields["Только для"]?.toLowerCase() ?? null;
  if ((only ?? "any") !== t.factionName.toLowerCase()) differ(ruName, "фракция", only ?? "любая", t.factionName);
  const kappa = f.fields["Нужен для Каппы"] === "да";
  if (kappa !== t.kappaRequired) differ(ruName, "нужен для Каппы", kappa ? "да" : "нет", t.kappaRequired ? "да" : "нет");

  const goals = t.objectives.map((o, i) => goalOf(o, i, t, f));
  const baseGoals = (f.sections["Цели"] ?? "").match(/^- \[ \] /gm)?.length ?? 0;
  if (baseGoals !== goals.length) differ(ruName, "число целей", baseGoals, goals.length);
  const maps = [...new Set(goals.flatMap((g) => g.maps ?? []))];

  const keys = { ru: list(f.sections["Нужные ключи"]), en: (t.neededKeys ?? []).map((k) => `${k.keys.map((id) => item(id).en).join(" or ")} (${mapNames[mapOf[k.map]]?.en ?? ""})`) };
  if (!keys.ru.length !== !keys.en.length) differ(ruName, "нужные ключи", keys.ru.join("; ") || "нет", (t.neededKeys ?? []).map((k) => k.keys.map((id) => item(id).ru).join(" или ")).join("; ") || "нет");
  // Что взять в рейд: маркеры и то, что закладываем или используем
  const take = new Map();
  for (const o of t.objectives) {
    const ids = o.type === "mark" ? [o.markerItem] : o.type === "plantItem" ? o.items : o.type === "useItem" ? o.useAny : null;
    if (!ids?.length || ids.length > 4) continue;
    const key = ids.join();
    take.set(key, { ids, n: (take.get(key)?.n ?? 0) + (o.count ?? 1) });
  }
  const bring = [...take.values()].map(({ ids, n }) => ({ ru: ids.map((i) => item(i).ru).join(" или "), en: ids.map((i) => item(i).en).join(" or "), ...(n > 1 ? { n } : {}) }));

  const statuses = [...new Set(t.failConditions.filter((c) => c.type === "taskStatus").flatMap((c) => c.status))];
  if (statuses.some((s) => s !== "complete")) problems.push(`новый вид провала у «${ruName}»: ${statuses}`);
  const excl = t.failConditions.filter((c) => c.type === "taskStatus").map((c) => c.task);
  const failEn = t.failConditions.map((c) => (c.type === "taskStatus" ? `“${say(raw.tasks[c.task]?.name).en}” is completed` : bare(dict.en[c.description] ?? ""))).filter(Boolean);
  const failRu = list(f.sections["Квест провалится, если"]);
  const reputation = f.fields["Репутация"]?.replace(">=", "≥").replace("<=", "≤");
  guides[t.normalizedName] = guideOf(t, f);
  const start = rewardsRu(f.sections["Выдают в начале"]);
  const startEn = rewardsEn(t.startRewards, 0);
  const pair = (ru, en) => (ru.length || en.length ? { ru, en: en.length ? en : ru } : undefined);
  return {
    id: t.id, slug: t.normalizedName, ru: ruName, en: suffix ? `${name.en} ${suffix}` : name.en, trader,
    gate: Math.max(level, 1, ...loyalty.map(([who, n]) => needLevel(who, n))),
    ...(level > 1 ? { level } : {}),
    ...(loyalty.length ? { loyalty } : {}),
    ...(only ? { faction: only } : {}),
    ...(kappa ? { kappa } : {}),
    ...(t.arena ? { arena: true } : {}),
    ...(f.fields["Нужен разговор с торговцем"] ? { talk: byRu[f.fields["Нужен разговор с торговцем"]] } : {}),
    ...(reputation ? { rep: { ru: reputation, en: reputation.replace(/^\S+(?: \S+)*?(?= [<>=≥≤])/, (n) => traders.find((x) => x.ru === n)?.en ?? n) } } : {}),
    prev: t.taskRequirements.filter((r) => raw.tasks[r.task]).map((r) => [r.task, r.status]),
    ...(excl.length ? { excl } : {}),
    ...(maps.length ? { maps } : {}),
    goals,
    ...(keys.ru.length || keys.en.length ? { keys: pair(keys.ru, keys.en) } : {}),
    ...(bring.length ? { bring } : {}),
    ...(start.length ? { start: pair(start, startEn) } : {}),
    reward: pair(rewardsRu(f.sections["Награда"]), rewardsEn(t.finishRewards, t.experience)),
    ...(failRu.length ? { fail: pair(failRu, failEn) } : {}),
    wiki: { ...(f.wiki ? { ru: f.wiki } : {}), ...(t.wikiLink ? { en: t.wikiLink } : {}) },
  };
}).filter(Boolean);

// ---------- Сюжет ----------
const story = {};
const chapters = STORY.map(([id, title]) => {
  const f = files.find((f) => f.trader === "Сюжет" && norm(f.title) === norm(title));
  if (!f) return problems.push(`нет главы «${title}» в базе`), null;
  const skip = new Set(["Источники расходятся", "Картинки", "Видео", "Дополнительно"]);
  const text = f.order.filter((s) => !skip.has(s)).map((s) => `## ${s}\n${f.sections[s]}`).join("\n\n");
  const tips = list(f.sections["Дополнительно"]).filter((l) => !fixes.hideTips.some((h) => l.startsWith(h))).map((l) => l.replace(/\*\*/g, ""));
  const enTitle = wiki.links[{ tour: "Tour", witness: "Accidental Witness", skies: "Falling Skies", here: "They Are Already Here", batya: "Batya", fire: "Blue Fire", ticket: "The Ticket", unheard: "The Unheard", boreas: "Boreas", labyrinth: "The Labyrinth (story chapter)", endings: "Endings" }[id]];
  const page = wiki.pages[enTitle];
  if (!page) return problems.push(`нет английской страницы главы «${title}»`), null;
  const en = page.text.replace(/^[\s\S]*?(?=\n==[^=])/, "").replace(/\n==\s*(?:Dialogue|Trivia|See also|Gallery|References)\s*==[\s\S]*?(?=\n==[^=]|$)/gi, "");
  story[id] = {
    ru: { blocks: fromMarkdown(text), date: f.date, url: f.wiki, license: LICENSE },
    en: { blocks: fromWikitext(en), date: page.date, url: pageUrl(enTitle), license: LICENSE },
    ...(tips.length ? { tips } : {}),
  };
  if (!story[id].ru.blocks.length || !story[id].en.blocks.length) problems.push(`у главы «${title}» нет текста`);
  const goals = pointsFor(`chapter:${id}`).map((p) => ({
    id: `${id}-${p.id}`, type: "place", ru: p.ru, en: p.en, ...(/^Необязательно/.test(p.ru) ? { opt: true } : {}), maps: [p.map], ...(p.places.length ? { places: p.places } : {}),
  }));
  return { id, ru: f.title, en: enTitle.replace(/ \(.*\)$/, ""), maps: [...new Set(goals.flatMap((g) => g.maps))], goals };
}).filter(Boolean);

for (const s of points.flatMap((p) => p.places.flatMap((x) => x.shots ?? []))) if (!existsSync(join(BASE2, s))) problems.push(`нет снимка ${s}`);

// ---------- Расхождения ----------
for (const f of files) for (const l of list(f.sections["Источники расходятся"])) differ(f.title, "источники расходятся", l, "", f.date ?? "");
for (const [slug, f] of fileOf) {
  const now = wikiRu.dates?.[f.wiki && decodeURIComponent(f.wiki.split("/ru/wiki/")[1]).replace(/_/g, " ")];
  if (now && f.date && now > f.date) differ(f.title, "русская вики новее базы", f.date, now, slug);
}
const key = (m) => [m.quest, m.what, m.base, m.other].join(" | ");
const knownFile = join(CONTENT, "mismatches.json");
const known = new Set(existsSync(knownFile) ? json(CONTENT, "mismatches").map(key) : []);
const fresh = mismatches.filter((m) => !known.has(key(m)));
writeFileSync(join(APP, ".cache", "mismatches.json"), JSON.stringify(mismatches, null, 1));
if (process.argv[2] === "accept") writeFileSync(knownFile, JSON.stringify(mismatches, null, 1) + "\n");

if (problems.length) {
  console.error(`Квесты не собраны:\n  ${[...new Set(problems)].join("\n  ")}`);
  process.exit(1);
}

// ---------- Запись ----------
const date = dates.tasks > dates.maps ? dates.tasks : dates.maps;
mkdirSync(DEV, { recursive: true });
writeFileSync(join(DEV, "quests.json"), JSON.stringify({ date, traders, quests, chapters }));
writeFileSync(join(DEV, "guides.json"), JSON.stringify({ quests: guides, chapters: story }));
const withPlaces = quests.filter((q) => q.goals.some((g) => g.places)).length;
const report = { quests: quests.length, arena: quests.filter((q) => q.arena).length, goals: quests.flatMap((q) => q.goals).length, withPlaces, places: quests.flatMap((q) => q.goals).flatMap((g) => g.places ?? []).length, guides: { ...count, none: count.none, noEn: count.noEn.length }, points: stats, unlinked, mismatches: mismatches.length, oldLevels };
writeFileSync(join(APP, ".cache", "quests-report.json"), JSON.stringify(report, null, 1));
console.log(`Квестов ${quests.length} (Арена ${report.arena}), целей ${report.goals}, квестов с местом на карте ${withPlaces}, глав ${chapters.length}`);
console.log(`Гайды: русских ${count.ru} (из базы ${count.base + count.rewritten}, из вики ${count.wikiRu}), английских ${count.en}, без гайда ${count.none.length}`);
console.log(`Точки второй базы: точно ${stats.exact}, примерно ${stats.about}, без места ${stats.none}`);
console.log(`Расхождений ${mismatches.length}, новых ${fresh.length}`);
for (const m of fresh.slice(0, 40)) console.log(`  ${m.quest}: ${m.what}. В базе: ${m.base}${m.other ? `. В источнике: ${m.other}` : ""}`);
if (fresh.length > 40) console.log(`  … ещё ${fresh.length - 40}, все в .cache/mismatches.json`);
