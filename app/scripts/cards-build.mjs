// Собирает карточки квестов, дерево, предметы и слои карт из третьей базы и заготовки quests-build.mjs.
//
//   node scripts/cards-build.mjs
//
// Третья база (tarkov-database 3) главная: тексты, порядок, цели, награды и связи берём как есть. Из прежних
// источников приходит то, чего в ней нет: точки на картах, английский, фракции и «этот провалится».
//   content/pairs.json     квест базы → квесты tarkov.dev и глава прежнего сюжета
//   content/markers.json   номера меток в ссылках базы → наши точки
// Адреса ссылок читаются только как текст, в программу они не попадают.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { facts, fileOf, GIVERS, hasBase3, latin, MAP_SLUGS, mapsIn, matchGoals, norm, tables, texts, TRADER_SLUGS, treeData } from "./lib/base3.mjs";
import { sizeOf } from "./lib/pictures.mjs";
import { APP, BASE, BASE3, CONTENT, DATA, DEV, RAW } from "./lib/paths.mjs";
import { keysOf } from "./lib/keys.mjs";
import { ownDev, words2 } from "./lib/own.mjs";
import { layerPoints, rawData, rawMaps, round } from "./lib/layers.mjs";
import { markedBox } from "./lib/mark-layers.mjs";

const json = (dir, name) => JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
if (!hasBase3()) throw new Error("Нет папки tarkov-database 3: без неё карточки не собрать");

const { quests: Q, lists } = facts();
const text = texts();
const TB = tables();
const D = treeData();
const dev = json(DEV, "quests");
const devGuides = json(DEV, "guides");
const pairs = json(CONTENT, "pairs");
const markers = json(CONTENT, "markers");
for (const { guide, ...q } of ownDev(Q, GIVERS)) {
  dev.quests.push(q);
  devGuides.quests[q.slug] = guide;
  pairs[q.id] ??= { ru: q.ru, dev: [q.slug] };
}
const compact = json(DATA, "compact").maps;
const mapset = Object.fromEntries(json(DATA, "mapset").maps.map((m) => [m.id, m]));
const dict = { ru: { ...json(RAW, "maps_ru").data, ...json(RAW, "items_ru").data }, en: { ...json(RAW, "maps_en").data, ...json(RAW, "items_en").data } };

const problems = [];
const report = { exact: 0, near: 0, layer: 0, quest: 0, map: 0, item: 0, link: 0, box: 0, text: {}, unknownMarkers: [], noCover: [], noEnglish: [], video: [], noPair: [], mismatch: [] };
const bare = (s) => s.replace(/[\u200b-\u200f\ufeff]/g, "").trim();
const title = (q) => bare(q.title).replace(/\s*\|\s*Тарков$/, "");

// ---------- Предметы ----------
const items = new Map();
const iconFiles = new Map();
const byName = new Map();
const byLatin = new Map();
for (const [key, value] of Object.entries(dict.ru)) {
  if (!key.endsWith(" Name") || !value) continue;
  const id = key.slice(0, -5);
  if (!byName.has(norm(value))) byName.set(norm(value), id);
  if (!byLatin.has(latin(value))) byLatin.set(latin(value), id);
}
/** Короткие имена: только те, что есть у одного предмета */
const byShort = new Map();
for (const [key, value] of Object.entries(dict.ru)) {
  if (!key.endsWith(" ShortName") || !value) continue;
  byShort.set(norm(value), byShort.has(norm(value)) ? undefined : key.slice(0, -10));
}
// Это короткое имя носит и сама винтовка, и её сборки
byShort.set(norm("MXLR"), "67c6de3ce39861860909e8e5");
/** Для этих предметов в базе вместо значка заглушка */
const GONE = new Set(["placeholder.png", "customK8gsASXxgDB7kC6R.png", "customDuHYalsMehu5teeG.png", "customEHiXGkqOerXD8fDk.png"]);
const HEX = /^[0-9a-f]{24}(?=\.)/;
/** Предмет по названию и файлу значка. Номер берём из игры, если нашли, иначе делаем из названия */
function itemOf(name, picture = "", address = "") {
  name = bare(name);
  const file = fileOf(picture);
  const id = HEX.exec(file)?.[0] ?? byName.get(norm(name)) ?? (address ? byLatin.get(address) : undefined) ?? byShort.get(norm(name)) ?? `x${createHash("sha1").update(norm(name)).digest("hex").slice(0, 10)}`;
  const known = items.get(id);
  if (!known) items.set(id, { ru: bare(dict.ru[`${id} Name`] ?? "") || name, en: bare(dict.en[`${id} Name`] ?? "") || null, sr: bare(dict.ru[`${id} ShortName`] ?? "") || null, se: bare(dict.en[`${id} ShortName`] ?? "") || null, need: [], seen: [], get: [] });
  if (file && !GONE.has(file) && !iconFiles.has(id) && existsSync(join(BASE3, "img/items", file))) iconFiles.set(id, join(BASE3, "img/items", file));
  return id;
}
/** Значки со страниц образца: у части предметов другого нет */
const pageIcon = new Map(Object.entries(D.ic).map(([name, file]) => [norm(name), join(BASE3, "bob main/иконки", file)]));

// ---------- Точки прежних источников ----------
const devBySlug = new Map(dev.quests.map((q) => [q.slug, q]));
const devById = new Map(dev.quests.map((q) => [q.id, q]));
const chapterById = new Map(dev.chapters.map((c) => [c.id, c]));
const slugOfDev = new Map();
for (const [slug, p] of Object.entries(pairs)) for (const d of p.dev ?? []) slugOfDev.set(devBySlug.get(d)?.id, slug);
for (const slug of Object.keys(Q)) if (!pairs[slug]) problems.push(`квеста «${Q[slug].title}» нет в content/pairs.json: добавьте строку "${slug}"`);
for (const [slug, p] of Object.entries(pairs)) {
  if (!Q[slug]) problems.push(`в content/pairs.json лишний квест ${slug}`);
  for (const d of p.dev ?? []) if (!devBySlug.has(d)) problems.push(`content/pairs.json: у tarkov.dev больше нет квеста ${d}`);
}
const goalById = new Map([...dev.quests, ...dev.chapters].flatMap((q) => q.goals.map((g) => [g.id, g])));
const lean = ({ m, p, top, bottom, r, f, fac }) => ({ m, p, top, bottom, ...(r ? { r } : {}), ...(f ? { f } : {}), ...(fac ? { fac } : {}) });
const spot = (m, { x, y, z }) => ({ m, p: [round(x), y === undefined || y === null ? null : round(y), round(z)], top: round(y ?? 0), bottom: round(y ?? 0) });

/** Метка из content/markers.json → места на карте или слой */
function resolve(entry) {
  const map = entry.map;
  const raw = rawMaps[map];
  const places = [];
  let layer = null;
  for (const ref of entry.from) {
    const missing = () => problems.push(`content/markers.json: ${map} ${entry.nums.join(",")}: не нашлось «${ref.name ?? JSON.stringify(ref)}»`);
    const add = (list) => (list.length ? places.push(...list) : missing());
    if (ref.goal) add((goalById.get(ref.goal)?.places ?? []).filter((p) => p.m === map && (!ref.fac || p.fac === ref.fac)).map(lean));
    else if (ref.exit) add(compact[map].extracts.filter((e) => norm(e.name.ru) === norm(ref.exit)).map((e) => ({ m: map, p: e.pos.map(round), top: e.top, bottom: e.bottom })));
    else if (ref.transit) add(compact[map].transits.filter((e) => e.target?.startsWith(ref.transit)).map((e) => ({ m: map, p: e.pos.map(round), top: e.top, bottom: e.bottom })));
    else if (ref.lock) add(raw.locks.filter((l) => l.key === ref.lock).map((l) => spot(map, l.position)));
    else if (ref.loose) add(raw.lootLoose.filter((l) => l.items.includes(ref.loose)).map((l) => spot(map, l.position)));
    else if (ref.switch) add(raw.switches.filter((s) => s.id === ref.switch).map((s) => spot(map, s.position)));
    else if (ref.at) add(ref.at.map(([x, y, z]) => ({ ...spot(map, { x, y, z }), ...(y === null && mapset[map].floors.length ? { f: "?" } : {}) })));
    else if (ref.layer) layer = ref.layer;
    else if (ref.stops) layer = "stops";
    else if (ref.exits) layer = "exits";
    else missing();
  }
  const seen = new Set();
  return { places: places.filter((p) => !seen.has(p.p.join()) && seen.add(p.p.join())), layer, near: entry.near };
}
const markerKey = (map, nums) => `${map}:${[...new Set(nums)].sort((a, b) => a - b).join(",")}`;
const markerOf = new Map(markers.map((e) => [markerKey(e.map, e.nums), resolve(e)]));

// ---------- Слои: кто и что появляется ----------
const layers = {};
/** Какие слои просят ссылки, остальные не вшиваем */
const wantLayer = (map, key) => (((layers[map] ??= {})[key] ??= layerPoints(map, key)), layers[map][key].length > 0);
/** Номера в ссылках `filter/spawns` и `filter/containers`: что они значат */
const SPAWNS = { 1: "boss", 6: "exits", 8: "coop", 51: "pmc", 52: "scav", 54: "raider", 55: "rogue", 56: "sniper", 63: "cultist", 93: "goons", 97: "stops" };
const BOXES = {
  1: ["drawer"], 2: ["grenade-box"], 4: ["buried-barrel-cache", "ground-cache"], 7: ["jacket"], 8: ["medbag"], 9: ["medcase"], 15: ["safe"], 16: ["pc-block"],
  18: ["buried-barrel-cache", "ground-cache"], 19: ["medical-supply-crate"], 20: ["toolbox"], 21: ["ration-supply-crate"], 22: ["technical-supply-crate"],
};
function spawnLayer(map, codes, caption) {
  if (/боссов/i.test(caption) && codes === "3") return "boss";
  if (/Решал/.test(caption)) return "boss:bossBully";
  const kinds = codes.split(",").map((c) => SPAWNS[c]);
  return kinds[0] === "exits" || (kinds.length === 1 && kinds[0]) ? kinds[0] : null;
}

// ---------- Ссылки ----------
const CONTAINERS = new Map(Object.values(rawData.lootContainers).map((c) => [norm(dict.ru[c.name] ?? ""), c.normalizedName]));
const MORE = { "медсумка сму06": "medbag", "ящик медобеспечения": "medical-supply-crate", "большой зеленый оружейный ящик": "weapon-box", "схрон в земле": "ground-cache" };
const questByTitle = new Map(Object.values(Q).map((q) => [norm(title(q)), q.slug]));
const D_TITLES = new Map(D.q.map((q, i) => [norm(q.n), i]));
const sectionOf = (name) => {
  const i = D_TITLES.get(norm(name));
  return i !== undefined && !questByTitle.has(norm(name)) ? i : undefined;
};

/** Ссылка базы → что открыть у нас. null: открывать нечего, останется обычный текст */
function linkOf([caption, address], quest) {
  const t = bare(caption);
  // Своё прохождение: место названо сразу
  if (typeof address === "object") return report.exact++, { t, k: "map", ...address };
  const [, , kind, slug, , filter, value] = address.split("/");
  if (kind === "item") {
    report.item++;
    return { t, k: "item", id: itemOf(t, "", slug) };
  }
  if (kind === "quest") {
    const id = Q[slug] ? slug : questByTitle.get(norm(t));
    if (id) return report.link++, { t, k: "quest", id };
    const section = sectionOf(t);
    if (section !== undefined) return report.link++, { t, k: "section", id: nodeId(section) };
    problems.push(`${quest.title}: ссылка на неизвестный квест «${t}» (${address})`);
    return null;
  }
  if (kind === "container") {
    const name = CONTAINERS.get(norm(t)) ?? MORE[norm(t)];
    const maps = name ? Object.keys(mapset).filter((m) => rawMaps[m]?.lootContainers.some((c) => rawData.lootContainers[c.lootContainer]?.normalizedName === name) && markedBox(m, name)) : [];
    for (const m of maps) wantLayer(m, `box:${name}`);
    report.box++;
    return { t, k: "box", ...(name && maps.length ? { layer: `box:${name}`, maps } : {}) };
  }
  if (kind !== "map") return (report.text[kind] = (report.text[kind] ?? 0) + 1), null;
  const m = MAP_SLUGS[slug];
  if (!m) return problems.push(`${quest.title}: неизвестная карта в ссылке «${t}» (${address})`), null;
  if (filter === "markers") {
    const nums = (value.match(/\d+/g) ?? []).map(Number);
    const found = markerOf.get(markerKey(m, nums));
    if (found?.layer && wantLayer(m, found.layer)) return report.layer++, { t, k: "map", m, layer: found.layer };
    if (found?.places.length) return report[found.near ? "near" : "exact"]++, { t, k: "map", m, places: found.places, ...(found.near ? { near: true, nums } : {}) };
    report.unknownMarkers.push({ quest: title(quest), map: m, t, nums });
    return { t, k: "map", m, near: true, nums };
  }
  if (filter === "quest") return report.quest++, { t, k: "map", m };
  if (filter === "spawns" || filter === "containers") {
    const codes = decodeURIComponent(value ?? "").replace(/<[^>]*>/g, "").replace(/\s/g, "");
    const layer = filter === "spawns" ? spawnLayer(m, codes, t) : `box:${[...new Set(codes.split(",").flatMap((c) => BOXES[c] ?? []))].join(",")}`;
    if (layer && layer !== "box:" && wantLayer(m, layer)) return report.layer++, { t, k: "map", m, layer };
  }
  report.map++;
  return { t, k: "map", m };
}

/** Текст с номерами ссылок: ссылки, которым некуда вести, становятся словами. Номера идут подряд с нуля */
function inline(line, links, used) {
  return line.replace(/\{(\d+)\}/g, (_, n) => {
    const link = links[n - 1];
    if (link === undefined) return problems.push(`нет ссылки ${n}: ${line}`), "";
    if (typeof link === "string") return link;
    let at = used.indexOf(link);
    if (at < 0) at = used.push(link) - 1;
    return `{${at}}`;
  });
}

// ---------- Таблицы ----------
const LOYALTY = /^\d$/;
const cell = (i) => {
  const id = itemOf(i.s, i.img);
  const n = Number(/\d+/.exec((i.n ?? "").replace(/\s/g, ""))?.[0] ?? 1);
  return [id, bare(i.s), n, ...(i.tool ? [1] : [])];
};
const who = (slug) => TRADER_SLUGS[slug] ?? GIVERS[slug];
/** Станции убежища: слово из базы → ключ в текстах программы */
const BENCHES = { Санузел: "lavatory", Верстак: "workbench", Медблок: "medstation", Пищеблок: "kitchen", Разведцентр: "intel", "Самогонный Аппарат": "still", Водосборник: "water" };
function placeOf(words) {
  const m = /^(.+?) (\d) уровень$/.exec(words);
  if (!m || !BENCHES[m[1]]) problems.push(`незнакомое место в таблице: ${words}`);
  return m && BENCHES[m[1]] ? { b: BENCHES[m[1]], l: Number(m[2]) } : { at: words };
}
/** Цена, срок или предел покупки на двух языках */
function termsOf(x) {
  const split = (text, by) => text.replace(/\d{5,}/g, (n) => n.replace(/\B(?=(\d{3})+$)/g, by));
  const ru = split(bare(x), "\u00a0");
  const en = split(bare(x), ",").replace("Лимит: ", "Limit: ").replace(" шт", " pcs").replace(/(\d+) ч (\d+) мин/, "$1 h $2 min").replace("Цена в барахолке", "Flea market price").replace("Нельзя купить", "Cannot be bought");
  if (/[а-яё]/i.test(en)) problems.push(`не переведено в таблице: ${ru}`);
  return { ru, ...(en !== ru ? { en } : {}) };
}
function tableOf(t, quest) {
  const buy = !t.head.includes("Результат");
  return {
    ...(buy ? { buy: true } : {}),
    rows: t.rows.map((r) => {
      const from = r.mod?.length ? placeOf(r.mod.map(bare).join(" ")) : who(r.tr) ? { tr: who(r.tr), ...(LOYALTY.test(r.ly ?? "") ? { l: Number(r.ly) } : {}) } : { at: bare([r.tr, r.ly].filter(Boolean).join(" ")) };
      const row = { ...from, need: (r.need ?? []).map(cell), ...(buy ? {} : { res: (r.res ?? []).map(cell) }), ...(r.x ? { x: termsOf(r.x) } : {}) };
      // То же самое пригодится карточке предмета: где его взять
      if (buy) for (const [id] of row.need) items.get(id).get.push({ ...from, x: row.x, buy: true });
      else for (const [id, , n] of row.res) items.get(id).get.push({ ...from, need: row.need, ...(n > 1 ? { n } : {}), ...(row.x ? { x: row.x } : {}) });
      return row;
    }),
  };
}

// ---------- Дерево: разделы и узлы ----------
const nodeSlug = D.q.map((q) => questByTitle.get(norm(q.n)));
const nodeId = (i) => {
  if (nodeSlug[i]) return nodeSlug[i];
  const m = /^(?:Уровень лояльности - (\d)|Ключевые квесты) \((.+)\)$/.exec(D.q[i].n);
  if (!m) return problems.push(`непонятный раздел дерева «${D.q[i].n}»`), `@${i}`;
  return `@${GIVERS[m[2]]}-${m[1] ?? "key"}`;
};
const traders = [...dev.traders, { id: "story", ru: "Сюжет", en: "Story", color: "#8e8e8e" }];
const traderBy = Object.fromEntries(traders.map((t) => [t.id, t]));
const sections = D.q.flatMap((q, i) => {
  if (nodeSlug[i]) return [];
  const m = /^(?:Уровень лояльности - (\d)|Ключевые квесты) \((.+)\)$/.exec(q.n);
  const t = traderBy[GIVERS[m[2]]];
  return [{
    id: nodeId(i), trader: t.id, ...(m[1] ? { l: Number(m[1]) } : {}), ru: q.n, en: m[1] ? `Loyalty level ${m[1]} (${t.en})` : `Key quests (${t.en})`,
    ...(q.d && q.d !== q.n && !/^Уровень лояльности|^Ключевые/.test(q.d) ? { note: q.d } : {}),
    ...(typeof q.p === "number" ? { prev: nodeId(q.p) } : {}),
  }];
});

// ---------- Английские подписи ----------
const SKILLS = {
  Стрессоустойчивость: "Stress Resistance", "Устранение неполадок": "Troubleshooting", Интеллект: "Intellect", "Пистолеты-пулеметы": "SMG", Восприятие: "Perception", Внимательность: "Attention",
  Прицеливание: "Aim Drills", "Уход за оружием": "Weapon Maintenance", "Скрытное передвижение": "Covert Movement", "Управление Убежищем": "Hideout Management", "Ручное производство": "Crafting",
  "Болтовые винтовки": "Bolt-action Rifles", "Легкие пулеметы": "LMG", "Тяжелые пулеметы": "HMG", "Работа с магазинами": "Mag Drills", Хирургия: "Surgery", "Легкие бронежилеты": "Light Vests",
  "Тяжелые бронежилеты": "Heavy Vests", Иммунитет: "Immunity", Здоровье: "Health", Жизнеспособность: "Vitality", Сила: "Strength", Выносливость: "Endurance", Метаболизм: "Metabolism", Харизма: "Charisma",
  Гранатометы: "Launchers", "Подствольное оружие": "Underbarrel Launchers", "Штурмовые винтовки и автоматы": "Assault Rifles", Снайпинг: "Sniping", "Марксманские винтовки": "DMRs",
  "Холодное оружие": "Melee", Револьверы: "Revolvers", "Метательное оружие": "Throwables", Поиск: "Search", Дробовики: "Shotguns", Пистолеты: "Pistols", "Штурмовые винтовки": "Assault Rifles", "Снайперские винтовки": "Sniper Rifles", "Пехотные винтовки": "DMRs", Метание: "Throwables", "Ближний бой": "Melee", Обыск: "Search",
};
const REWARDS = { ...json(CONTENT, "rewards-en"), ...words2 };
const untranslated = new Set();
function english(s) {
  const flat = s.replace(/(\d),(\d)/g, "$1.$2");
  let m;
  if ((m = /^(.+) опыта$/.exec(s))) return `${m[1]} XP`;
  if ((m = /^(\S+) репутации (.+)$/.exec(flat)) && GIVERS[m[2]]) return `${m[1]} reputation, ${traderBy[GIVERS[m[2]]].en}`;
  if ((m = /^(\S+) уров(?:ень|ня|ней) навыка (.+)$/.exec(s)) && SKILLS[m[2]]) return `${m[1]} ${SKILLS[m[2]]} skill`;
  if ((m = /^(\d+) ур\.$/.exec(s))) return `Level ${m[1]}`;
  if ((m = /^Лояльность: (.+), (\d) ур\.$/.exec(s)) && GIVERS[m[1]]) return `Loyalty: ${traderBy[GIVERS[m[1]]].en}, level ${m[2]}`;
  if (s === "Откроется не сразу, через время") return "Opens after a delay";
  if (s === "Можно выполнить совместно") return "Can be done co-op";
  if (s === "Часть целей можно выполнить совместно") return "Some objectives can be done co-op";
  if (REWARDS[s]) return REWARDS[s];
  if (!/[а-яё]/i.test(s)) return s;
  untranslated.add(s);
  return null;
}
const both = (s) => {
  const ru = bare(s).replace(/\s+/g, " ");
  const en = english(ru);
  return { ru, ...(en && en !== ru ? { en } : {}) };
};

// ---------- Карточки ----------
const PANELS = { "Награда за квест": "reward", "Пригодится для прохождения квеста": "useful", "Стартовые предметы": "start" };
const UNLOCKS = { покупки: "buy", бартера: "barter", крафта: "craft" };
const count = (n) => Number(/\d[\d\s]*/.exec(n ?? "")?.[0].replace(/\s/g, "") ?? 1);
const tile = (i) => [itemOf(i.name, i.img), count(i.n)];
/** Дело идёт в рейде, но место не названо */
const RAID = /^(?:Устранить|Убить|Ликвидировать|Уничтожить|Найти|Выжить|Нанести|Сделать)/;
const LEAVE = /передать|отдать|принести|сдать/i;
const cards = {};
const quests = [];

function blocksOf(quest, links, used) {
  const out = [];
  let picture = 0;
  let table = 0;
  const lines = text[quest.slug] ?? [];
  for (const [i, line] of lines.entries()) {
    const m = /^([ITV])(\d*)$/.exec(line);
    if (m) {
      const n = Number(m[2] || 1);
      if (m[1] === "V") {
        const said = lines[i - 1] ?? "";
        if (/(?:^|[^а-яё])видео(?![а-яё])/i.test(said)) report.video.push({ quest: title(quest), text: said });
        continue;
      }
      if (m[1] === "T") {
        for (let k = 0; k < n; k++) {
          const t = TB.tables[quest.slug]?.[table++];
          if (t) out.push(["t", tableOf(t, quest)]);
          else problems.push(`${quest.title}: нет таблицы ${table}`);
        }
        continue;
      }
      if (out.at(-1)?.[0] !== "i") out.push(["i", []]);
      for (let k = 0; k < n; k++) {
        const caption = quest.imgs[picture++]?.[1];
        const name = String(picture).padStart(2, "0");
        const size = sizeOf(quest.slug, name);
        if (!size) problems.push(`${quest.title}: нет фото ${name}`);
        out.at(-1)[1].push([name, ...(size ?? [1, 1]), bare(caption ?? "")]);
      }
    } else if (line.startsWith("- ")) {
      if (out.at(-1)?.[0] !== "l") out.push(["l", []]);
      out.at(-1)[1].push(inline(line.slice(2), links, used));
    } else if (line.startsWith("# ")) out.push(["h", inline(line.slice(2), links, used)]);
    else if (line.startsWith("! ")) out.push(["n", inline(line.slice(2), links, used)]);
    else out.push(["p", inline(line, links, used)]);
  }
  if (picture !== quest.imgs.length) problems.push(`${quest.title}: фото ${picture} из ${quest.imgs.length}`);
  return out;
}

const FACTIONS = ["bear", "usec"];
/** Снимок места из второй базы: в пакете фото он лежит под своим путём */
const withShots = ({ id, ...p }) => ({ ...p, ...(p.shots ? { shots: p.shots.map((s) => `2/${s}`) } : {}) });
function goalsOf(quest, mates) {
  const ours = quest.goals.map((g) => ({ ru: bare(g), ids: [], places: [], maps: [] }));
  const more = [];
  for (const mate of mates) {
    const found = matchGoals(quest.goals, mate.goals.map((g) => g.ru));
    const side = mates.length > 1 && FACTIONS.includes(mate.faction) ? mate.faction : null;
    const placed = (g) => (g.places ?? []).map((p) => ({ ...withShots(p), ...(side && !p.fac ? { fac: side } : {}) }));
    const matched = new Set(found.values());
    for (const [i, j] of found) {
      const g = mate.goals[j];
      const own = ours[i];
      own.ids.push(g.id);
      own.en ??= g.en;
      own.type ??= g.type;
      for (const flag of ["opt", "fir", "any", "n"]) if (g[flag] && !own[flag]) own[flag] = g[flag];
      own.maps.push(...(g.maps ?? []));
      own.places.push(...placed(g));
    }
    for (const [j, g] of mate.goals.entries()) {
      if (matched.has(j)) continue;
      const places = placed(g).filter((p) => !ours.some((o) => o.places.some((q) => q.m === p.m && Math.hypot(q.p[0] - p.p[0], q.p[2] - p.p[2]) < 3)));
      if (places.length && !more.some((x) => x.id === g.id)) more.push({ id: g.id, type: g.type, ru: g.ru, en: g.en, places, ...(g.opt ? { opt: true } : {}) });
    }
  }
  const goals = ours.map((g, i) => {
    const seen = new Set();
    const places = g.places.filter((p) => {
      const key = `${p.m} ${p.p.map((v) => Math.round((v ?? 0) / 2))}`;
      return !seen.has(key) && seen.add(key);
    });
    let maps = [...new Set([...g.maps, ...places.map((p) => p.m)])];
    if (!maps.length) maps = mapsIn(g.ru);
    if (maps.length > 8) maps = [];
    const any = maps.length ? false : (g.any ?? (!g.ids.length && RAID.test(g.ru) && !LEAVE.test(g.ru) && !mates.length));
    return {
      id: g.ids[0] ?? `${quest.slug}.${i + 1}`, ru: g.ru, ...(g.en ? { en: g.en } : {}), ...(g.ids.length > 1 ? { was: g.ids.slice(1) } : {}),
      ...(g.opt ? { opt: true } : {}), ...(any ? { any: true } : {}), ...(maps.length ? { maps } : {}), ...(places.length ? { places } : {}),
    };
  });
  return { goals, more };
}

// По этим спискам квесты только перебираем: от очереди зависят номера одинаковых целей, а с ними отметки игрока
const queue = Object.fromEntries(Object.entries(lists).map(([slug, list]) => [who(slug), [...new Set(list.map(([s]) => s))].filter((s) => Q[s])]));
const taken = new Set();
const goalIds = new Set();
const ordered = traders.flatMap((t) => (queue[t.id] ?? []).filter((s) => GIVERS[Q[s].giver] === t.id && !taken.has(s) && taken.add(s)));
for (const slug of Object.keys(Q)) if (!taken.has(slug)) ordered.push(slug);

/** «Название»|адрес из списков «до» и «после» → квест или раздел дерева */
function relation(line, quest) {
  const [name, address] = line.split("|");
  const plain = bare(name).replace(/^«|»$/g, "");
  const slug = address?.split("/").pop();
  if (questByTitle.has(norm(plain))) return questByTitle.get(norm(plain));
  if (Q[slug]) return slug;
  const section = sectionOf(plain);
  if (section !== undefined) return nodeId(section);
  report.mismatch.push({ quest: title(quest), what: "связь без карточки", base: plain });
  return null;
}
const nodeOf = new Map(nodeSlug.map((slug, i) => [slug, i]));
/** 0.3.0 знала связи со статусами: «начат», «провален». Для тех же пар оставляем их */
function statuses(mates, prev) {
  for (const m of mates) for (const [id, wanted] of m.prev) if (slugOfDev.get(id) === prev) return wanted;
  return ["complete"];
}

for (const slug of ordered) {
  const quest = Q[slug];
  const pair = pairs[slug] ?? {};
  const mates = (pair.dev ?? []).map((d) => devBySlug.get(d));
  const chapter = chapterById.get(pair.chapter);
  const node = D.q[nodeOf.get(slug)];
  if (!node) problems.push(`«${quest.title}» нет на дереве`);
  if (!mates.length && !chapter) report.noPair.push(title(quest));

  const links = quest.links.map((l) => linkOf(l, quest) ?? bare(l[0]));
  const used = [];
  const sum = (quest.sum ?? []).map((l) => inline(l, links, used));
  const blocks = blocksOf(quest, links, used);
  for (const l of used) if (l.k === "item" && !items.get(l.id).seen.includes(slug)) items.get(l.id).seen.push(slug);

  const { goals, more } = goalsOf(quest, mates);
  // Места прежней главы стояли отдельным списком: в новой карточке это точки главы на картах
  if (chapter) more.push(...chapter.goals.filter((g) => g.places).map((g) => ({ ...g, places: g.places.map(withShots) })));
  for (const g of [...goals, ...more]) {
    if (goalIds.has(g.id)) g.id = `${slug}.${g.id}`;
    goalIds.add(g.id);
  }

  const panels = (quest.panels ?? []).map((p) => {
    if (!PANELS[p.h]) problems.push(`${quest.title}: новый раздел «${p.h}»`);
    return { h: PANELS[p.h], ...(p.str?.length ? { str: p.str.map(([k, s]) => [k === "EXP:" ? "xp" : k === "REP:" ? "rep" : k === "wallet" ? "money" : "gift", both(s)]) } : {}), ...(p.items?.length ? { items: p.items.map(tile) } : {}) };
  });
  const unlocks = (quest.unl ?? []).map((g) => {
    const h = UNLOCKS[/для (\S+)/.exec(g.h)?.[1]];
    if (!h) problems.push(`${quest.title}: новый раздел «${g.h}»`);
    const early = /при принятии/.test(g.h);
    return {
      h, ...(early ? { early } : {}),
      u: g.u.map((i) => {
        const [id, n] = tile(i);
        const level = (i.tx ?? []).map((x) => /^(\d) lvl$/.exec(x)?.[1]).find(Boolean);
        const from = { ...(who(i.t) ? { tr: who(i.t) } : {}), ...(LOYALTY.test(i.l ?? "") ? { l: Number(i.l) } : {}), ...(level ? { bench: Number(level) } : {}) };
        items.get(id).get.push({ ...from, open: h, after: slug });
        return { i: id, n, ...from };
      }),
    };
  });

  // Предметы со счётчиками: список с дерева, там же короткие имена
  // «С собой: камера ×3», а на дереве одна: в карточке счётчик считает до трёх
  const bring = new Map((quest.sum ?? []).map((s) => /^С собой: \{(\d+)\} ×(\d+)$/.exec(s)).filter(Boolean).map((m) => [norm(quest.links[m[1] - 1][0]), Number(m[2])]));
  const need = (node?.i ?? []).map(([name, short, n, mark]) => {
    const id = itemOf(name, "");
    if (!iconFiles.has(id) && pageIcon.has(norm(name))) iconFiles.set(id, pageIcon.get(norm(name)));
    items.get(id).need.push([slug, n, ...(mark === "G" ? [1] : [])]);
    const more = bring.get(norm(name)) ?? 0;
    return [id, short, n, mark, ...(more > n ? [more] : [])];
  });
  for (const p of panels) if (p.h === "useful") for (const [id] of p.items ?? []) if (!items.get(id).need.some(([s]) => s === slug) && !items.get(id).seen.includes(slug)) items.get(id).seen.push(slug);

  const parent = typeof node?.p === "number" ? nodeId(node.p) : null;
  const before = [...new Set([...quest.prev.map((l) => relation(l, quest)), parent].filter(Boolean))];
  const after = [...new Set(quest.next.map((l) => relation(l, quest)).filter(Boolean))];
  const excl = [...new Set(mates.flatMap((m) => m.excl ?? []).map((id) => slugOfDev.get(id)).filter((s) => s && s !== slug))];
  const level = Number(/^(\d+) ур\.$/.exec(quest.req.find((r) => /^\d+ ур\.$/.test(r)) ?? "")?.[1] ?? node?.l ?? 0);
  const faction = mates.length === 1 && FACTIONS.includes(mates[0].faction) ? mates[0].faction : null;
  const maps = [...new Set([...goals, ...more].flatMap((g) => [...(g.maps ?? []), ...(g.places ?? []).map((p) => p.m)]))];
  const wide = [...quest.goals, ...(quest.sum ?? [])].join(" ") + " " + (quest.sum ?? []).flatMap((s) => [...s.matchAll(/\{(\d+)\}/g)].map((m) => quest.links[m[1] - 1][0])).join(" ");
  const where = maps.length ? maps : mapsIn(wide);
  const mate = mates[0];
  const guide = chapter ? devGuides.chapters[chapter.id] : mates.map((m) => devGuides.quests[m.slug]).find((g) => g?.en);
  const en = mate?.en?.replace(/ \((?:variant \d|BEAR|USEC)\)$/, mates.length > 1 ? "" : "$&") ?? chapter?.en;
  if (!en || !guide?.en) report.noEnglish.push(title(quest));
  for (const m of mates) {
    if (!!m.kappa !== !!quest.kappa) report.mismatch.push({ quest: title(quest), what: "Каппа", base: quest.kappa ? "да" : "нет", other: m.kappa ? "да" : "нет" });
    if ((m.level ?? 0) !== level && !(level <= 1 && (m.level ?? 0) <= 1)) report.mismatch.push({ quest: title(quest), what: "уровень", base: level || "нет", other: m.level ?? "нет" });
    if (m.goals.length !== quest.goals.length) report.mismatch.push({ quest: title(quest), what: "число целей", base: quest.goals.length, other: m.goals.length });
    if (GIVERS[quest.giver] !== m.trader) report.mismatch.push({ quest: title(quest), what: "торговец", base: quest.giver, other: traderBy[m.trader].ru });
    const theirs = m.prev.map(([id]) => slugOfDev.get(id)).filter(Boolean);
    const lost = theirs.filter((s) => !before.includes(s));
    const extra = before.filter((s) => !s.startsWith("@") && !theirs.includes(s));
    if (lost.length || extra.length) report.mismatch.push({ quest: title(quest), what: "предыдущие", base: before.filter((s) => !s.startsWith("@")).map((s) => title(Q[s])).join("; ") || "нет", other: theirs.map((s) => title(Q[s])).join("; ") || "нет" });
  }
  const picture = sizeOf(slug, "cover");
  if (!picture) report.noCover.push(title(quest));

  quests.push({
    id: slug, ru: title(quest), ...(en ? { en } : {}), trader: GIVERS[quest.giver] ?? problems.push(`неизвестный торговец ${quest.giver}`),
    ...(level ? { level } : {}), req: quest.req.map(both), ...(quest.coop ? { coop: both(quest.coop) } : {}), ...(quest.kappa ? { kappa: true } : {}), ...(quest.season ? { season: true } : {}),
    ...(faction ? { faction } : {}), ...(picture ? {} : { bare: true }), ...(GIVERS[quest.giver] === "story" ? { story: true } : {}),
    prev: before.map((s) => [s, statuses(mates, s)]), ...(after.length ? { after } : {}), ...(excl.length ? { excl } : {}), ...(where.length ? { maps: where } : {}),
    goals, ...(more.length ? { more } : {}), ...(need.length ? { need } : {}),
    ...(mates.length || chapter ? { was: [...mates.map((m) => m.id), ...(chapter ? [chapter.id] : [])] } : {}),
  });
  cards[slug] = {
    cover: picture ?? null, links: used, sum, blocks, panels, unlocks,
    ...(guide?.en ? { en: guide.en } : {}),
  };
}

// ---------- Предметы: ключи, где взять, значки ----------
const keys = keysOf();
for (const [id, item] of items) {
  const key = keys.get(id) ?? keys.get(norm(item.ru));
  const places = Object.keys(mapset).flatMap((m) => (rawMaps[m]?.locks ?? []).filter((l) => l.key === id).map((l) => spot(m, l.position)));
  if (key || places.length) item.key = places.length ? { places } : {};
  if (!iconFiles.has(id)) {
    const page = pageIcon.get(norm(item.ru));
    if (page) iconFiles.set(id, page);
    else if (key?.icon) iconFiles.set(id, key.icon);
    // Предметы новее баз: их значки лежат у нас
    else if (existsSync(join(CONTENT, "icons", `${id}.webp`))) iconFiles.set(id, join(CONTENT, "icons", `${id}.webp`));
  }
  if (iconFiles.has(id)) item.icon = 1;
  const once = new Set();
  item.get = item.get.filter((g) => !once.has(JSON.stringify(g)) && once.add(JSON.stringify(g)));
  for (const field of ["need", "seen", "get"]) if (!item[field].length) delete item[field];
  if (!item.en) delete item.en;
}

// ---------- Дерево ----------
const tree = {
  roots: Object.entries(D.roots).map(([name, x]) => [GIVERS[name], x]),
  nodes: D.q.map((q, i) => {
    const p = typeof q.p === "string" ? GIVERS[q.p.slice(1)] : nodeId(q.p);
    return { id: nodeId(i), x: q.x, y: q.y, c: q.c, r: q.r, p, ru: bare(q.d ?? ""), ...(q.need ? { need: bare(q.need) } : {}), ...(q.grp ? { grp: bare(q.grp) } : {}), ...(q.k ? { k: 1 } : {}), ...(q.l ? { l: q.l } : {}) };
  }),
};

// ---------- Порядок в «Списке»: как на дереве ----------
const treeNode = new Map(tree.nodes.map((n) => [n.id, n]));
const sectionIds = new Map(sections.map((s) => [s.id, s]));
const questIds = new Map(quests.map((q) => [q.id, q]));
/** Раздел своего торговца, под которым квест стоит на дереве. Пусто: ни под каким */
function sectionAbove(quest) {
  for (let id = quest.id; treeNode.has(id); id = treeNode.get(id).p) if (sectionIds.has(id)) return sectionIds.get(id).trader === quest.trader ? id : "";
  return "";
}
/** Первым идёт то, что раньше в списке и ни от кого впереди не зависит */
function settle(units, needs) {
  const left = [...units];
  const out = [];
  while (left.length) {
    const at = left.findIndex((u) => !left.some((x) => x !== u && needs(u, x)));
    if (at < 0) return null;
    out.push(...left.splice(at, 1));
  }
  return out;
}
const ownPrev = (q) => q.prev.map(([id]) => questIds.get(id)).filter((p) => p?.trader === q.trader);
const partOf = (q) => /^(.+?)[.,]?\s+Часть (\d+)(.*)$/.exec(q.ru);
function ordering(trader) {
  const above = new Map(quests.filter((q) => q.trader === trader).map((q) => [q, sectionAbove(q)]));
  const own = [...above.keys()].sort((a, b) => treeNode.get(a.id).y - treeNode.get(b.id).y || treeNode.get(a.id).x - treeNode.get(b.id).x);
  const rank = (s) => (s === "" ? 9 : (sectionIds.get(s).l ?? 0));
  const groups = [...new Set(own.map((q) => above.get(q)))].sort((a, b) => rank(a) - rank(b)).map((s) => ({ s, q: own.filter((q) => above.get(q) === s) }));
  const placed = settle(groups, (a, b) => a.q.some((q) => ownPrev(q).some((p) => b.q.includes(p))));
  if (!placed) return problems.push(`${trader}: разделы дерева зависят друг от друга по кругу`), [];
  return placed.map(({ s, q: list }) => {
    // Части одного квеста идут подряд, если между ними ничего не обязано стоять
    const chains = new Map();
    for (const q of list) {
      const [, name, , tail] = partOf(q) ?? [];
      const key = name ? `${name}|${tail}` : q.id;
      chains.set(key, [...(chains.get(key) ?? []), q]);
    }
    let units = [...chains.values()].map((c) => c.sort((a, b) => Number(partOf(a)?.[2]) - Number(partOf(b)?.[2])));
    const needs = (a, b) => a.some((q) => ownPrev(q).some((p) => b.includes(p)));
    let sorted = settle(units, needs);
    if (!sorted) {
      units = list.map((q) => [q]);
      sorted = settle(units, needs);
      report.torn = [...(report.torn ?? []), `${trader} ${s}`];
    }
    if (!sorted) return problems.push(`${trader}: квесты раздела ${s} зависят друг от друга по кругу`), [s, []];
    return [s, sorted.flat().map((q) => q.id)];
  });
}
const order = Object.fromEntries(traders.map((t) => [t.id, ordering(t.id)]));
const place = new Map(traders.flatMap((t) => order[t.id].flatMap(([, ids]) => ids)).map((id, i) => [id, i]));
quests.sort((a, b) => place.get(a.id) - place.get(b.id));

// ---------- Квесты, которых в третьей базе нет ----------
const kept = new Set(slugOfDev.keys());
const gone = dev.quests.filter((q) => !kept.has(q.id));
writeFileSync(join(CONTENT, "gone.json"), `${JSON.stringify(gone, null, 1)}\n`);
report.gone = gone.map((q) => `${q.ru} (${traderBy[q.trader].ru}${q.arena ? ", Арена" : ""})`);
report.untranslated = [...untranslated];

if (problems.length) {
  console.error(`Карточки не собраны:\n  ${[...new Set(problems)].join("\n  ")}`);
  process.exit(1);
}
const save = (name, value) => writeFileSync(join(DATA, `${name}.json`), JSON.stringify(value));
save("quests", { date: dev.date, traders, sections, order, quests, gone: Object.fromEntries(gone.map((q) => [q.id, q.ru])) });
save("cards", cards);
save("tree", tree);
save("items", Object.fromEntries(items));
save("layers", layers);
writeFileSync(join(DEV, "icons.json"), JSON.stringify(Object.fromEntries(iconFiles)));
writeFileSync(join(APP, ".cache", "cards-report.json"), JSON.stringify(report, null, 1));

const total = Object.values(report.text).reduce((a, b) => a + b, 0);
console.log(`Карточек ${quests.length}, разделов ${sections.length}, узлов дерева ${tree.nodes.length}, предметов ${items.size} (со значком ${iconFiles.size})`);
console.log(`Ссылки: точное место ${report.exact}, примерное ${report.near}, слой ${report.layer}, места квеста ${report.quest}, просто карта ${report.map}, метки без пары ${report.unknownMarkers.length}`);
console.log(`        предметы ${report.item}, квесты ${report.link}, контейнеры ${report.box}, остались текстом ${total}`);
console.log(`Без пары в прежних источниках ${report.noPair.length}, без английского ${report.noEnglish.length}, прежних квестов убрано ${gone.length}`);
