// Предметы: где найти, купить, сделать, с кого падают. И все метки карт четвёртой базы.
//
//   node scripts/finds-build.mjs      после cards-build.mjs
//
// Четвёртая база (tarkov-database 4) главная для предметов. Координаты дверей, контейнеров и лута берём из данных
// игры, а тексты и фото из базы. Чего в базе нет, добираем: прежние базы, потом json.tarkov.dev.
//   content/finds.json       правки руками: чей ключ на метке, пояснения, «не проверено»
//   content/categories.json  английские названия категорий меток
//   content/item-kinds.json  виды мест, где лежит предмет: у кого в базе нет своей страницы
// Пишет: marks.json (все метки), finds.json (карточки предметов), layers.json (контейнеры, боссы) и дополняет items, quests.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bareText, norm } from "./lib/base3.mjs";
import { goods, hasBase4, hunts, spotsOf, wordsOf } from "./lib/base4.mjs";
import { matcher } from "./lib/keymarks.mjs";
import { all, boxOf, markedLayer, MOBS, mobMarks } from "./lib/mark-layers.mjs";
import { syncGoals } from "./lib/goal-sync.mjs";
import { fixMarks } from "./lib/marks-fix.mjs";
import { buildKinds, plan as kindPlan, textOf } from "./lib/kinds.mjs";
import { huntPlaces } from "./lib/hunt-places.mjs";
import { keysOf } from "./lib/keys.mjs";
import { atEdge, drawn, edges, toEdge } from "./lib/edges.mjs";
import { fuse, level, thin, TWIN } from "./lib/fuse.mjs";
import { bossId, boxKind, layerPoints, onMap, outside, rawData, rawMaps, round } from "./lib/layers.mjs";
import { APP, BASE4, CONTENT, DATA, DEV, RAW } from "./lib/paths.mjs";
import { places as photosOf } from "./lib/photos4.mjs";
import { applyMarks, placeOf } from "./lib/quest-marks.mjs";

const json = (dir, name) => JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
if (!hasBase4()) throw new Error("Нет папки tarkov-database 4: без неё предметы не собрать");
const fixes = json(CONTENT, "finds");
const english = json(CONTENT, "categories");
/** Номер предмета → [название, виды мест…] */
const itemKinds = json(CONTENT, "item-kinds");
/** Что показывают метки находок, кроме самой вещи: пояснение или «сюда нести» */
const { roles, badPhotos, ...rules } = json(CONTENT, "marks");
const book = json(DATA, "quests");
const items = json(DATA, "items");
const layers = json(DATA, "layers");
const icons = json(DEV, "icons");
const mapset = new Map(json(DATA, "mapset").maps.map((m) => [m.id, m]));
const MAPS = [...mapset.keys()];
const cards = json(DATA, "cards");
const api = json(RAW, "items").data.items;
const { questItems } = json(RAW, "tasks").data;
const dict = { ru: { ...json(RAW, "maps_ru").data, ...json(RAW, "items_ru").data, ...json(RAW, "tasks_ru").data }, en: { ...json(RAW, "maps_en").data, ...json(RAW, "items_en").data, ...json(RAW, "tasks_en").data } };
const problems = [];
const report = { photos: null, far: [], lone: {}, keys: [], buy: [], barter: [], hunts: [], cats: [], source: {} };

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const at = ({ x, y, z }) => [round(x), round(y), round(z)];
const name = (id, lang) => bareText(dict[lang][`${id} Name`] ?? "");

// ---------- Точки данных игры ----------
/** Те же места, но у другого варианта карты вещей больше */
const VARIANTS = { "ground-zero": ["ground-zero", "ground-zero-21"], factory: ["factory", "night-factory"] };
const loose = {};
for (const m of MAPS) {
  loose[m] = [];
  for (const variant of VARIANTS[m] ?? [m]) {
    for (const l of rawMaps[variant]?.lootLoose ?? []) {
      const p = at(l.position);
      if (!onMap(m, p[0], p[2])) continue;
      const twin = loose[m].find((o) => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < 0.3);
      if (twin) for (const i of l.items) twin.items.add(i);
      else loose[m].push({ p, items: new Set(l.items) });
    }
  }
}
const KEYS = Object.values(api).filter((i) => i.types.includes("keys")).map((i) => ({ id: i.id, name: name(i.id, "ru") }));
const isKey = new Set(KEYS.map((k) => k.id));
// ---------- Метки: уточняем места ----------
// Планы домов стоят сбоку от карты, и метка с плана пересчитывается мимо: точное место известно из данных игры
for (const [id, { p }] of Object.entries(fixes.marksAt)) {
  const mark = all.find((m) => m.id === Number(id));
  if (!mark) problems.push(`content/finds.json: нет метки ${id}`);
  else if (!loose[mark.m].some((l) => l.p.every((v, i) => Math.abs(v - p[i]) < 0.15))) problems.push(`content/finds.json: у метки ${id} точка игры сдвинулась, место надо пересмотреть`);
  else Object.assign(mark, { p: [...p], trust: 0 });
}
// В базе у метки назван не тот ключ
for (const [id, { key }] of Object.entries(fixes.keyOf)) {
  const mark = all.find((m) => m.id === Number(id));
  if (mark) mark.key = key;
  else problems.push(`content/finds.json: нет метки ${id}`);
}
// Вместо снимка места в базе лежит обложка квеста
for (const m of all) if (badPhotos.includes(m.id)) m.photo = null;
const photos = await photosOf([...new Set(all.map((m) => m.photo).filter(Boolean))].sort());
report.photos = photos.report;
const base = goods();
const itemsOf = new Map();
const idOf = new Map();
const byName = new Map();
for (const key of Object.keys(dict.ru)) if (key.endsWith(" Name") && api[key.slice(0, -5)]) byName.set(norm(dict.ru[key]), byName.get(norm(dict.ru[key])) ?? key.slice(0, -5));
for (const [id, item] of Object.entries(items)) byName.set(norm(item.ru), id);
for (const [key, good] of base) {
  const id = byName.get(key);
  if (!id) { problems.push(`предмета «${good.name}» из базы 4 нет среди наших`); continue; }
  idOf.set(good.slug, id);
  good.id = id;
  for (const c of good.cats) itemsOf.set(c, (itemsOf.get(c) ?? new Set()).add(id));
}
for (const [id, [called, ...kinds]] of Object.entries(itemKinds)) {
  if (!items[id] && !api[id]) problems.push(`content/item-kinds.json: предмета «${called}» среди наших нет`);
  else if (base.has(norm(items[id]?.ru ?? name(id, "ru")))) problems.push(`content/item-kinds.json: у «${called}» уже есть страница в базе, строку убрать`);
  else for (const c of kinds) itemsOf.set(c, (itemsOf.get(c) ?? new Set()).add(id));
}
/** В каких видах мест бывает предмет */
const kindsOf = (id) => base.get(norm(items[id].ru))?.cats ?? itemKinds[id]?.slice(1) ?? [];

/** Каждой метке своя точка игры, ближние пары первыми. reach: насколько метка может промахнуться */
function snap(list, points, reach) {
  const pairs = [];
  list.forEach((m, i) => points.forEach((p, j) => {
    const d = flat(m.p, p.p);
    if (d <= reach(m) && (m.trust === 2 || m.p[1] === null || Math.abs(m.p[1] - p.p[1]) < 6) && (!p.fits || p.fits(m))) pairs.push([d, i, j]);
  }));
  pairs.sort((a, b) => a[0] - b[0]);
  const [byMark, byPoint] = [new Map(), new Set()];
  for (const [d, i, j] of pairs) {
    if (byMark.has(i) || byPoint.has(j)) continue;
    byMark.set(i, j);
    byPoint.add(j);
    Object.assign(list[i], { was: list[i].p, moved: d, p: points[j].p, trust: 0, game: true });
  }
}
const REACH = [2, 9, 22, 0];
const miss = (kind, list, points) => {
  for (const m of list) {
    if (m.game || !points.length) continue;
    const d = Math.min(...points.map((p) => flat(m.p, p.p)));
    if (d > 25) report.far.push({ kind, id: m.id, map: m.m, name: m.name, trust: m.trust, d: Math.round(d) });
    else report.lone[kind] = (report.lone[kind] ?? 0) + 1;
  }
};
const byKey = new Map(KEYS.map((k) => [norm(k.name), k.id]));
for (const m of MAPS) {
  const here = all.filter((x) => x.m === m && x.p);
  for (const kind of new Set(Object.values(boxOf))) {
    const list = here.filter((x) => boxOf[x.c] === kind);
    const points = rawMaps[m].lootContainers.filter((c) => boxKind(c) === kind).map((c) => ({ p: at(c.position) }));
    snap(list, points, (x) => REACH[x.trust]);
    miss("контейнеры", list, points);
  }
  for (const kind of MOBS) {
    const { marks, points } = mobMarks(m, kind);
    snap(marks, points, (x) => REACH[x.trust]);
  }
  const doors = here.filter((x) => x.group === "Двери" && x.key);
  for (const d of doors) {
    d.keyId = byKey.get(norm(d.key)) ?? byName.get(norm(d.key));
    if (!d.keyId) problems.push(`метка ${d.id}: неизвестный ключ «${d.key}»`);
  }
  // Ключ открывает не только двери: сейф, кассу, схрон
  for (const x of here) if (x.group === "Контейнеры" && x.key) x.keyId = byKey.get(norm(x.key)) ?? byName.get(norm(x.key)) ?? (problems.push(`метка ${x.id}: неизвестный ключ «${x.key}»`), undefined);
  const locks = rawMaps[m].locks.map((l) => ({ p: at(l.position), fits: (x) => x.keyId === l.key }));
  snap(doors, locks, () => 60);
  for (const d of doors) {
    const own = locks.filter((l) => l.fits(d));
    if (own.length && (d.moved ?? 0) > 25) report.far.push({ kind: "двери", id: d.id, map: m, name: d.name, trust: 1, d: Math.round(d.moved) });
    else if (own.length && !d.game) miss("двери", [d], own);
  }
}

// ---------- Мимо рисунка ----------
// Рисунок Лабиринта приблизительный: метка у самой стены может выйти за линию. Остальному луту за краем карты места нет
const SHIFT = { "the-labyrinth": 7 };
/** Лут и ящики у самого края: метка пересчитана с ошибкой в несколько метров, само место на рисунке есть */
const EDGE = { Лут: 13, Контейнеры: 13 };
report.off = [];
for (const m of all) {
  if (!m.p || m.group === "Подписи" || drawn[m.m].at(m.p[0], m.p[2])) continue;
  const [, , d] = drawn[m.m].nearest(m.p[0], m.p[2]) ?? [0, 0, Infinity];
  const to = m.group === "Выходы" || d <= Math.max(SHIFT[m.m] ?? 0, EDGE[m.group] ?? 0) ? toEdge(m.m, m.p[0], m.p[2]) : null;
  report.off.push({ id: m.id, map: m.m, name: wordsOf(m) || m.kind, d: Math.round(d), kept: !!to });
  m.p = to ? [to[0], m.p[1], to[1]] : null;
  if (to && EDGE[m.group] && d > 3) m.trust = 2;
}
for (const item of Object.values(items)) if (item.key?.places) {
  item.key.places = item.key.places.filter((p) => drawn[p.m].at(p.p[0], p.p[2]));
  if (!item.key.places.length) delete item.key.places;
}

// ---------- Ключи: чьи метки ----------
const fixed = {};
for (const [id, names] of Object.entries(fixes.keyMarks)) fixed[id] = names.map((n) => byKey.get(norm(n)) ?? byName.get(norm(n)) ?? (problems.push(`content/finds.json: нет предмета «${n}»`), ""));
function around(mark) {
  const out = new Map();
  if (!mark.p) return out;
  for (const l of loose[mark.m]) {
    const d = flat(l.p, mark.p);
    if (d < 8 && (mark.trust > 1 || mark.p[1] === null || Math.abs(l.p[1] - mark.p[1]) < 3.5)) for (const i of l.items) if (!(out.get(i) <= d)) out.set(i, d);
  }
  return out;
}
const keysOn = matcher(KEYS, around, fixed);
/** Предмет → его собственные метки: ключи по названию, редкие вещи по своей категории */
const ownMarks = new Map();
const own = (id, mark) => ownMarks.set(id, [...(ownMarks.get(id) ?? []), mark]);
for (const m of all) {
  if (m.c !== "s33" && m.c !== "s34") continue;
  // База сама говорит, какой это ключ. Не говорит: узнаём по словам метки
  const said = m.key && (byKey.get(norm(m.key)) ?? byName.get(norm(m.key)));
  const found = !m.p ? [] : said ? [said] : keysOn(m);
  if (!found.length) report.keys.push({ id: m.id, map: m.m, name: m.name, text: m.text });
  for (const id of found) own(id, m);
}
/** Категория одного-трёх предметов: её метки и есть их места */
const NARROW = 3;
const narrow = new Set([...itemsOf].filter(([c, set]) => c[0] === "s" && set.size <= NARROW).map(([c]) => c));
for (const m of all) if (narrow.has(m.c) && m.p) for (const id of itemsOf.get(m.c)) own(id, m);

// Остальной лут: место рядом с точкой, где бывают вещи этой категории
for (const m of MAPS) {
  const list = all.filter((x) => x.m === m && x.p && x.group === "Лут");
  const points = loose[m].map((l) => ({
    p: l.p,
    fits: (x) => [...(x.c === "s33" || x.c === "s34" ? [...ownMarks].filter(([, marks]) => marks.includes(x)).map(([id]) => id) : (itemsOf.get(x.c) ?? []))].some((i) => l.items.has(i)),
  }));
  snap(list, points, (x) => [1, 5, 12, 0][x.trust]);
}

// ---------- Россыпь: метки, у которых бывает именно эта вещь ----------
// Метка говорит только «здесь лежит электроника». Какая именно, знают данные игры: рядом с меткой есть точка этой вещи.
// Насколько рядом, зависит от точности метки. Показываем саму метку, своих точек не добавляем
const BESIDE = [3, 6, 12, 0];
/** Метка → что лежит рядом по данным игры */
const besides = new Map();
for (const m of MAPS) for (const x of all) {
  if (x.m !== m || !x.p || x.group !== "Лут") continue;
  const near = loose[m].filter((l) => flat(x.p, l.p) <= BESIDE[x.trust] && (x.trust === 2 || x.p[1] === null || Math.abs(x.p[1] - l.p[1]) < 4));
  if (near.length) besides.set(x, new Set(near.flatMap((l) => [...l.items])));
}
const lootOf = Map.groupBy(all.filter((x) => besides.has(x)), (x) => x.c);

// ---------- Все метки в данные ----------
const cats = {};
const out = {};
for (const m of all) {
  if (!cats[m.c]) {
    if (/^s|^none/.test(m.c) && !english[m.c]) problems.push(`content/categories.json: нет английского для ${m.c} «${m.kind}»`);
    const box = boxOf[m.c] && Object.values(rawData.lootContainers).find((c) => c.normalizedName === boxOf[m.c]);
    const kind = english[boxOf[m.c]] ?? null;
    cats[m.c] = { ru: kind?.ru ?? m.kind, en: kind?.en ?? english[m.c] ?? (box ? dict.en[box.name] : m.kind), g: m.group, ...(boxOf[m.c] ? { box: boxOf[m.c] } : {}) };
  }
  const photo = photos.of(m.photo);
  const words = wordsOf(m);
  ((out[m.m] ??= {})[m.c] ??= []).push([m.id, ...(m.p ? [round(m.p[0]), m.p[1] === null ? null : round(m.p[1]), round(m.p[2])] : [null, null, null]), m.trust, ...(words || photo || m.outline ? [words] : []), ...(photo || m.outline ? [photo ?? 0] : []), ...(m.outline ? [m.outline] : [])]);
}
const count = (m, c) => (boxOf[c] ? boxPoints(m, boxOf[c]).length : (out[m]?.[c] ?? []).filter((x) => x[1] !== null).length);
function boxPoints(m, kind) {
  const found = markedLayer(m, `box:${kind}`);
  if (found) (layers[m] ??= {})[`box:${kind}`] = found;
  return found ?? [];
}

// ---------- Кто что носит ----------
const mobMaps = new Map();
const leadOf = new Map();
for (const m of MAPS) for (const variant of VARIANTS[m] ?? [m]) for (const b of rawMaps[variant]?.bosses ?? []) {
  for (const id of [bossId(b), ...(b.escorts ?? []).map(bossId)]) {
    const maps = mobMaps.get(id) ?? mobMaps.set(id, new Map()).get(id);
    if (!maps.has(m) && rawMaps[m].bosses.some((x) => bossId(x) === bossId(b))) maps.set(m, bossId(b));
  }
}
const carried = new Map();
for (const [mob, x] of Object.entries(rawData.mobs)) {
  if (!mobMaps.get(mob)?.size) continue;
  const worn = new Set((x.equipment ?? []).filter((e) => !/^pocket/i.test(e.attributes?.slot ?? "")).map((e) => e.item));
  const loot = new Map((x.items ?? []).map((i) => [i.id, i.attributes?.prevalence ?? 0]));
  for (const id of new Set([...worn, ...loot.keys()])) carried.set(id, [...(carried.get(id) ?? []), { mob, worn: worn.has(id), pct: loot.get(id) ?? 0 }]);
}
/** Боссов показываем заметных: вещь на них надета или бывает хотя бы в каждом двадцатом кармане */
function bossesOf(id, alone) {
  const list = (carried.get(id) ?? []).filter((x) => x.worn || x.pct >= (alone ? 0.5 : 5)).sort((a, b) => b.worn - a.worn || b.pct - a.pct);
  const seen = new Set();
  return list.flatMap(({ mob, worn, pct }) => {
    const who = { ru: dict.ru[rawData.mobs[mob].name] ?? mob, en: dict.en[rawData.mobs[mob].name] ?? mob };
    if (seen.has(who.ru)) return [];
    seen.add(who.ru);
    const maps = [...mobMaps.get(mob)].map(([m, lead]) => {
      const layer = `boss:${lead}`;
      ((layers[m] ??= {})[layer] = markedLayer(m, layer) ?? []);
      return layers[m][layer].length ? [m, layer] : null;
    }).filter(Boolean);
    return maps.length ? [{ ...who, ...(worn ? { worn: 1 } : { pct: Math.round(pct) || 1 }), maps }] : [];
  }).slice(0, 5);
}

// ---------- Купить, обменять, сделать ----------
const slugOfTask = new Map(book.quests.flatMap((q) => (q.was ?? []).map((id) => [id, q.id])));
const TRADERS = Object.fromEntries(Object.values(json(RAW, "traders").data).map((t) => [t.id, t.normalizedName]));
const known = new Set(book.traders.map((t) => t.id));
const STATIONS = { lavatory: "lavatory", "water-collector": "water", medstation: "medstation", "nutrition-unit": "kitchen", workbench: "workbench", "intelligence-center": "intel", "booze-generator": "still" };
const hideout = Object.fromEntries(Object.values(json(RAW, "hideout").data).map((h) => [h.id, STATIONS[h.normalizedName]]));
const digits = (n, by) => String(n).replace(/\B(?=(\d{3})+$)/g, by);
const CUR = { RUB: "₽", USD: "$", EUR: "€" };
const price = (n, cur) => ({ ru: `${digits(n, "\u00a0")}\u00a0${cur}`, en: `${digits(n, ",")} ${cur}` });
const limit = (n) => (n ? { x: { ru: `Лимит: ${n} шт`, en: `Limit: ${n} pcs` } } : {});
/** Предмет, который видно только в чужом обмене: имя и значок у него тоже должны быть */
function ensure(id) {
  if (!items[id]) {
    const ru = name(id, "ru");
    if (!ru) { problems.push(`нет названия предмета ${id}`); return id; }
    items[id] = { ru, en: name(id, "en") || ru, sr: bareText(dict.ru[`${id} ShortName`] ?? "") || null, se: bareText(dict.en[`${id} ShortName`] ?? "") || null };
  }
  if (!icons[id]) {
    const file = ["png", "webp", "jpg"].map((e) => join(BASE4, "img/items", `${id}.${e}`)).find(existsSync);
    if (file) icons[id] = file;
  }
  if (icons[id]) items[id].icon = 1;
  return id;
}
const cell = (id, n, tool) => [ensure(id), items[id]?.sr ?? items[id]?.ru ?? "", n, ...(tool ? [1] : [])];
const sameRow = (r) => [r.buy ? "buy" : r.b ? "craft" : "barter", r.tr ?? r.b, r.l ?? 0, (r.need ?? []).map((c) => `${c[0]}x${c[2]}`).sort().join()].join("|");
const barters = Object.values(json(RAW, "barters").data);
const crafts = Object.values(json(RAW, "crafts").data);
const after = (task) => (task && slugOfTask.get(typeof task === "string" ? task : task.id) ? { after: slugOfTask.get(typeof task === "string" ? task : task.id) } : {});
/** Торговцы, о которых рассказывает четвёртая база */
const SEEN = new Set([...base.values()].flatMap((g) => [...g.buy, ...g.barter].map((r) => r.tr)));
/** Сборка из магазина продаётся под своим номером: ищем её у самого оружия */
const presets = new Map();
for (const x of Object.values(api)) if (x.types.includes("preset") && x.properties?.baseItem) presets.set(x.properties.baseItem, [...(presets.get(x.properties.baseItem) ?? []), x]);
function waysOf(id, item) {
  const good = base.get(norm(item.ru));
  const theirs = {
    buy: [api[id], ...(presets.get(id) ?? [])].flatMap((x) => x?.buyFromTrader ?? []).filter((b) => known.has(TRADERS[b.trader])).map((b) => ({ tr: TRADERS[b.trader], l: b.minTraderLevel, buy: true, x: price(b.price, CUR[b.currency]), ...after(b.taskUnlock) })),
    barter: barters.filter((b) => b.offeredItem.item === id && known.has(TRADERS[b.trader])).map((b) => ({ tr: TRADERS[b.trader], l: b.minTraderLevel, need: b.requiredItems.map((r) => cell(r.item, r.count)), ...(b.offeredItem.count > 1 ? { n: b.offeredItem.count } : {}), ...limit(b.buyLimit), ...after(b.taskUnlock) })),
    craft: crafts.filter((c) => c.productItem.item === id && hideout[c.station]).map((c) => ({ b: hideout[c.station], l: c.level, need: c.requiredItems.map((r) => cell(r.item, r.count, r.attributes?.tool)), ...(c.productItem.count > 1 ? { n: c.productItem.count } : {}), ...after(c.taskUnlock) })),
  };
  const ours = {
    buy: (good?.buy ?? []).map((b) => ({ tr: b.tr, l: b.l, buy: true, x: price(b.price, b.cur) })),
    barter: (good?.barter ?? []).map((b) => ({ tr: b.tr, l: b.l, need: b.need.map((c) => cell(idOf.get(c.slug) ?? c.id, c.n)), ...(b.n > 1 ? { n: b.n } : {}), ...limit(b.limit) })),
    craft: (good?.craft ?? []).map((c) => ({ b: c.b, l: c.l, need: c.need.map((x) => cell(idOf.get(x.slug) ?? x.id, x.n, x.tool)), ...(c.n > 1 ? { n: c.n } : {}) })),
  };
  const rows = [];
  for (const kind of ["buy", "barter", "craft"]) {
    // Рефа, Скупщика и других особых торговцев четвёртая база не знает
    const list = ours[kind].length ? [...ours[kind], ...theirs[kind].filter((x) => x.tr && !SEEN.has(x.tr))] : theirs[kind];
    if (list.length) (report.source[kind] ??= {})[ours[kind].length ? "база 4" : "tarkov.dev"] = (report.source[kind]?.[ours[kind].length ? "база 4" : "tarkov.dev"] ?? 0) + 1;
    const lvl = (x) => x.filter((r) => !r.tr || SEEN.has(r.tr)).map((r) => `${r.tr ?? r.b} ${r.l}`).sort().join(", ");
    if (kind !== "craft" && ours[kind].length && theirs[kind].length && lvl(ours[kind]) !== lvl(theirs[kind]) && item.need) report[kind].push({ item: item.ru, base: lvl(ours[kind]), other: lvl(theirs[kind]) });
    for (const r of list) {
      const twin = theirs[kind].find((x) => x.after && x.tr === r.tr && x.l === r.l && (kind === "buy" || sameRow(x) === sameRow(r)));
      if (twin && !theirs[kind].some((x) => !x.after && x.tr === r.tr && x.l === r.l)) r.after = twin.after;
      if (!rows.some((x) => sameRow(x) === sameRow(r) && (x.x?.ru ?? "") === (r.x?.ru ?? ""))) rows.push(r);
    }
  }
  // Что открывают квесты и таблицы прохождений третьей базы
  for (const r of item.get ?? []) {
    const kind = r.open ?? (r.buy ? "buy" : r.b ? "craft" : "barter");
    const same = rows.find((x) => (x.buy ? "buy" : x.b ? "craft" : "barter") === kind && (r.tr ? x.tr === r.tr && (!r.l || x.l === r.l) : !!x.b) && (!r.need || sameRow({ ...r, x: undefined }) === sameRow(x)));
    if (same) {
      if (r.after && !same.after) same.after = r.after;
    } else if (r.open || !rows.some((x) => (x.buy ? "buy" : x.b ? "craft" : "barter") === kind)) rows.push(r);
  }
  for (const r of rows) if (r.need) for (const c of r.need) ensure(c[0]);
  return rows;
}

// ---------- Где лежит ----------
const SURE = /гарант|100\s?%|в каждом рейде|всегда лежит/i;
const wiki = keysOf();
/** Предмет → квесты, за которые его дают */
const rewards = new Map();
for (const [slug, card] of Object.entries(cards)) for (const panel of card.panels) if (panel.h === "reward") for (const [id] of panel.items ?? []) rewards.set(id, [...new Set([...(rewards.get(id) ?? []), slug])]);
const NEAR = 1.6;
/** Столько мест без слов карточка ещё перечисляет */
const FEW = 12;
const finds = {};
const shotOf = (mark) => photos.of(mark?.photo);
const pointOf = (p, more) => ({ p: [round(p[0]), p[1] === null || p[1] === undefined ? null : round(p[1]), round(p[2])], ...more });
/** Слова, которые стоят на десятках меток, о месте ничего не говорят */
const often = new Map();
for (const m of all) often.set(wordsOf(m), (often.get(wordsOf(m)) ?? 0) + 1);
const EMPTYISH = /^(ключи?\.?$|комната с ценной добычей|удачный спавн|ценная добыча)/i;
const WHERE = /(?:^|\s)((?:на|в|во|под|за|у|возле|рядом|внутри|около|между|над|слева|справа|посреди|среди)\s+[^.]+)(?:\.|$)/i;
const stems = (text) => norm(text).split(" ").filter((w) => w.length > 2).map((w) => w.slice(0, 5));
/** Метка говорит о своей вещи, а карточка о нашей: оставляем только «где». «Биткойн на кресле» у ключа: «На кресле» */
function sayOf(id, mark) {
  const words = wordsOf(mark);
  // Метка самой находки: слова о ней и есть
  if (!id) return words;
  if (!words || often.get(words) >= 8 || EMPTYISH.test(words)) return "";
  const said = new Set(stems(words));
  const mine = [...stems(items[id].ru), ...stems(items[id].sr ?? "")].some((x) => said.has(x)) || (isKey.has(id) && /ключ|карт/i.test(words));
  if (mine) return words;
  const place = WHERE.exec(words)?.[1];
  return place ? place[0].toUpperCase() + place.slice(1) : "";
}
const captioned = (mark, id) => ({ ...(sayOf(id, mark) ? { t: sayOf(id, mark) } : {}), ...(shotOf(mark) ? { ph: [shotOf(mark)] } : {}), ...(SURE.test(wordsOf(mark)) ? { sure: 1 } : {}) });

/** Только метки: своя вещь названа на самой метке, а у россыпи её вид. Общих «может лежать где угодно» точек у ключей нет */
function placesOf(id, key) {
  const spots = [];
  const rest = {};
  const mine = ownMarks.get(id) ?? [];
  for (const x of mine) {
    const twin = spots.find((s) => s.m === x.m && flat(s.p, x.p) < NEAR && !(s.t && sayOf(id, x) && s.t !== sayOf(id, x)));
    const c = captioned(x, id);
    if (twin) { twin.t ??= c.t; if (c.ph) twin.ph = [...(twin.ph ?? []), ...c.ph]; if (c.sure) twin.sure = 1; }
    else spots.push({ m: x.m, ...pointOf(x.p, { ...(x.trust === 2 ? { a: 1 } : {}), ...c }) });
  }
  if (!key) for (const c of kindsOf(id)) for (const x of lootOf.get(c) ?? []) if (besides.get(x).has(id) && !mine.includes(x)) (rest[x.m] ??= []).push(x.p);
  // Мест много, а сказать о них нечего: это россыпь, в карточке хватит числа
  if (key || spots.length <= FEW) return tidy(spots, rest);
  const told = (s) => s.t || s.ph || s.sure;
  for (const s of spots.filter((s) => !told(s))) (rest[s.m] ??= []).push(s.p);
  return tidy(spots.filter(told), rest);
}
/** Повторы сливаем: и у подписанных мест, и в россыпи */
function tidy(spots, rest) {
  const own = fuse(spots, "ph");
  const before = Object.values(rest).flat().length;
  for (const m of Object.keys(rest)) {
    rest[m] = thin(rest[m], own.filter((s) => s.m === m).map((s) => s.p));
    if (!rest[m].length) delete rest[m];
  }
  report.twins.spots += spots.length - own.length;
  report.twins.loose += before - Object.values(rest).flat().length;
  return { spots: own, rest };
}
// ---------- Ключи, которые квестам не нужны, но стоят на карте ----------
for (const id of new Set([...all.filter((m) => m.keyId).map((m) => m.keyId), ...[...ownMarks.keys()].filter((id) => isKey.has(id))])) {
  if (items[id]?.key) continue;
  const told = wiki.get(id) ?? wiki.get(norm(items[id]?.ru ?? name(id, "ru")));
  if (told?.icon) icons[id] ??= told.icon;
  ensure(id);
  items[id].key = {};
}
report.twins = { spots: 0, loose: 0, goals: 0 };
report.locks = [];
/** Слова о двери без «нужен такой-то ключ». Сейф или схрон называем, а кассы магазина стоят рядами: их только считаем */
const ROW = 3;
function lockWords(mark, all) {
  const said = fixes.doorWords[mark.id];
  if (said) return { t: said.ru, en: said.en };
  const words = textOf(mark, mark.kind);
  if (words) return { t: words };
  if (mark.group !== "Контейнеры" || all.filter((x) => x.c === mark.c).length > ROW) return {};
  return { t: cats[mark.c].ru, en: cats[mark.c].en };
}
const rank = (s) => (s.sure ? 0 : 2) + (s.ph ? 0 : 1) + (s.t ? 0 : 0.5);

for (const [id, item] of Object.entries(items)) {
  // Двери новее базы: их метки записаны в content/kinds.json
  const newDoors = kindPlan.more.filter((m) => m.keyId === id).map((m) => ({ trust: 2, ...m }));
  if (newDoors.length) item.key ??= {};
  if (!item.need && !item.seen && !item.key) continue;
  const { spots, rest } = placesOf(id, isKey.has(id) || item.key);
  const boxes = new Set();
  const cat = kindsOf(id).filter((c) => !narrow.has(c) && !(boxOf[c] && (boxes.has(boxOf[c]) || !boxes.add(boxOf[c])))).map((c) => {
    if (!cats[c]) return report.cats.push({ item: item.ru, c, where: "категории нет в метках" }), null;
    const where = MAPS.map((m) => [m, count(m, c)]).filter(([, n]) => n);
    if (!where.length) report.cats.push({ item: item.ru, c, where: "нет точек" });
    return where.length ? [c, where] : null;
  }).filter(Boolean);
  const alone = !spots.length && !Object.keys(rest).length && !cat.length;
  const boss = bossesOf(id, alone);
  // Что открывает ключ: двери, сейфы, кассы. Замок из данных игры без метки не показываем: там одним ключом «закрыты» и двери, которые не открываются
  const doors = item.key ? [...all.filter((m) => m.keyId === id && m.p), ...newDoors] : [];
  if (item.key?.places) report.locks.push(...item.key.places.filter((l) => !doors.some((d) => d.m === l.m && flat(d.p, l.p) < 1.5)).map((l) => ({ item: item.ru, m: l.m, p: l.p })));
  const opens = Object.entries(fixes.opens).find(([n]) => norm(n) === norm(item.ru))?.[1];
  if (opens && doors.length) problems.push(`content/finds.json: у ключа «${item.ru}» есть метки того, что он открывает, слова не нужны`);
  const way = waysOf(id, item);
  const note = Object.entries(fixes.notes).find(([n]) => norm(n) === norm(item.ru))?.[1];
  if (note?.quest && !book.quests.some((q) => q.id === note.quest)) problems.push(`content/finds.json: нет квеста ${note.quest}`);
  const card = {
    ...(note ? { note: { ru: note.ru, en: note.en, ...(note.quest ? { quest: note.quest } : {}) } } : {}),
    ...(spots.length ? { spots: spots.sort((a, b) => rank(a) - rank(b)) } : {}),
    ...(Object.keys(rest).length ? { loose: rest } : {}),
    ...(cat.length ? { cats: cat } : {}),
    ...(boss.length ? { boss } : {}),
    ...(way.length ? { get: way } : {}),
    ...(rewards.has(id) ? { reward: rewards.get(id) } : {}),
    ...(opens ? { opens } : {}),
    ...(doors.length ? { doors: doors.map((d) => ({ m: d.m, ...pointOf(d.p, { ...(d.trust === 2 ? { a: 1 } : {}), ...(d.extra ? { t: d.extra.ru, en: d.extra.en } : lockWords(d, doors)), ...(shotOf(d) ? { ph: [shotOf(d)] } : {}) }) })) } : {}),
  };
  if (Object.keys(card).length) finds[id] = card;
  delete item.get;
  if (item.key) item.key = 1;
}
for (const item of Object.values(items)) delete item.get;
for (const n of Object.keys(fixes.opens)) if (!byName.has(norm(n))) problems.push(`content/finds.json: нет предмета «${n}»`);

// ---------- Квестовые предметы и сюжетные находки ----------
const questByRu = new Map(book.quests.map((q) => [norm(q.ru), q]));
const questById = new Map(book.quests.map((q) => [q.id, q]));
const things = new Map(Object.values(questItems).map((i) => [norm(name(i.id, "ru")), i.id]));
const byMark = new Map(all.map((m) => [m.id, m]));
const exact = spotsOf();
for (const q of book.quests) delete q.hunt;
let made = 0;
/** Метки, о которых уже сказано в находках */
const hunted = new Set();
const goalsOf = [];
for (const h of hunts()) {
  const quest = questById.get(h.quest) ?? questByRu.get(norm(h.quest));
  const place = exact.find((e) => norm(e.name) === norm(h.name) && e.story === !!h.story && (h.story || !quest || norm(e.quest) === norm(quest.ru)));
  if (!quest) { problems.push(`находка «${h.name}»: нет квеста ${h.quest}`); continue; }
  if (!place) { problems.push(`находка «${h.name}» (${quest.ru}): нет в координатах`); continue; }
  const id = things.get(norm(h.name)) ?? byName.get(norm(h.name)) ?? `q${createHash("sha1").update(`${h.quest}|${norm(h.name)}`).digest("hex").slice(0, 10)}`;
  if (!items[id]) {
    items[id] = { ru: bareText(h.name), ...(name(id, "en") ? { en: name(id, "en") } : {}), sr: null, se: null, ...(h.story ? { story: 1 } : {}) };
    made++;
  }
  ensureIcon(id);
  items[id].quest = [...new Set([...(items[id].quest ?? []), quest.id])];
  const numbers = [...h.find, ...h.put];
  const role = (n) => (h.put.includes(n) || roles[n] === "put" ? "put" : roles[n] ? "info" : "find");
  const own = (kind) => numbers.filter((n) => role(n) === kind).map((n) => byMark.get(n)).filter((m) => m?.p);
  const spotOf = (m, p, about) => ({ m, ...pointOf(p, about ? { a: 1 } : {}) });
  const dress = (mark) => captioned(mark, null);
  /** Координаты базы не говорят, что это: место рядом с пояснением туда же и относится */
  const free = (points, kinds) => points.filter((x) => !kinds.flatMap(own).some((m) => m.m === x.m && flat(m.p, x.p) < 2));
  const find = huntPlaces(free(place.find, ["info", "put"]), own("find"), dress, spotOf);
  const put = huntPlaces(free(place.put, ["info"]), own("put"), dress, spotOf);
  // Предмет лежит ровно там, куда ведёт пояснение: точка уже есть
  const info = own("info").filter((n) => ![...find, ...put].some((s) => s.m === n.m && flat(s.p, n.p) < 0.6)).map((mark) => {
    const { ru, en } = roles[mark.id];
    const { ph } = dress(mark);
    return { ...spotOf(mark.m, mark.p, mark.trust === 2), t: ru, en, ...(ph ? { ph } : {}) };
  });
  for (const n of numbers) hunted.add(n);
  report.hunts.push({ item: h.name, quest: quest.ru, find: find.length, put: put.length, info: info.length, ph: [...find, ...put].filter((s) => s.ph).length });
  goalsOf.push({ quest: quest.id, name: h.name, find, put, info });
  const card = (finds[id] ??= {});
  card.hunt = [...(card.hunt ?? []), { q: quest.id, ...(bareText(h.text) ? { t: bareText(h.text) } : {}), ...(find.length ? { find } : {}), ...(put.length ? { put } : {}), ...(info.length ? { info } : {}) }];
  if (fixes.unsure.some((n) => norm(n) === norm(h.name))) card.unsure = 1;
  quest.hunt = [...(quest.hunt ?? []), id];
}
function ensureIcon(id) {
  if (!icons[id]) {
    const file = ["png", "webp", "jpg"].map((e) => join(BASE4, "img/items", `${id}.${e}`)).find(existsSync);
    if (file) icons[id] = file;
  }
  if (icons[id]) items[id].icon = 1;
}
for (const n of fixes.unsure) if (!Object.values(items).some((i) => norm(i.ru) === norm(n))) problems.push(`content/finds.json: нет предмета «${n}»`);

// ---------- Точки квестов и ссылки на метки ----------
const shotsOf = (mark) => (photos.of(mark.photo) ? { shots: [photos.of(mark.photo)[0]] } : {});
const hasFloors = (map) => mapset.get(map).floors.length > 0;
report.quests = applyMarks(book.quests, all.filter((m) => !hunted.has(m.id)), (mark) => photos.of(mark.photo), hasFloors);
const placeOfSpot = (s) => ({ m: s.m, p: s.p, top: s.p[1] ?? 0, bottom: s.p[1] ?? 0, ...(s.a ? { r: 10 } : {}), ...(s.p[1] === null && hasFloors(s.m) ? { f: "?" } : {}), ...(s.ph ? { shots: s.ph.map(([name]) => name) } : {}) });
report.sync = syncGoals(book.quests, goalsOf, placeOfSpot);
for (const q of book.quests) for (const g of [...q.goals, ...(q.more ?? [])]) if (g.places) {
  const before = g.places.length;
  g.places = fuse(g.places, "shots");
  report.twins.goals += before - g.places.length;
  g.places.forEach(atEdge);
}
report.links = { found: 0, rough: 0, lost: [] };
for (const [slug, card] of Object.entries(cards)) {
  for (const link of card.links) {
    if (!link.nums) continue;
    const found = link.nums.map((n) => byMark.get(n)).filter((m) => m?.p && m.m === link.m);
    if (found.length && found.length === link.nums.length) {
      link.places = found.map((m) => ({ ...placeOf(m, hasFloors(m.m)), ...shotsOf(m), mark: m.id }));
      delete link.near;
      report.links[found.some((m) => m.trust === 2) ? "rough" : "found"]++;
    } else report.links.lost.push({ quest: slug, t: link.t, nums: link.nums });
    delete link.nums;
  }
}

// ---------- Правки после проверки глазами и этапы ----------
const fixed4 = fixMarks({ quests: book.quests, cards, finds }, rules, {
  outlineOfMark: (id) => byMark.get(id)?.outline ?? null,
  placeOfMark: (id) => (byMark.get(id)?.p ? { ...placeOf(byMark.get(id), hasFloors(byMark.get(id).m)), ...shotsOf(byMark.get(id)), mark: id } : null),
  fromSpot: placeOfSpot,
  hasFloors,
});
problems.push(...fixed4.problems);
report.fixes = fixed4.report;
for (const q of book.quests) for (const g of [...q.goals, ...(q.more ?? [])]) g.places?.forEach(atEdge);
for (const card of Object.values(cards)) for (const link of card.links) link.places?.forEach(atEdge);

// ---------- Виды на карте и вид мест из ссылок ----------
const keyMarks = new Map();
for (const [id, list] of ownMarks) if (isKey.has(id)) for (const m of list) keyMarks.set(m, [...(keyMarks.get(m) ?? []), id]);
const { maps: compact } = json(DATA, "compact");
const kinds = await buildKinds({
  marks: all, english, maps: MAPS, problems,
  exits: (map) => new Map(compact[map].extracts.map((e) => [e.name.ru, e.name])),
  keysOf: (m) => (/^s3[34]$/.test(m.c) ? (keyMarks.get(m) ?? []) : []),
  photoOf: (m) => photos.of(m.photo),
  keyByName: (n) => byKey.get(norm(n)) ?? byName.get(norm(n)),
  // Из карточки предмета и из списка видов открывается одна и та же метка, поэтому и слова с фото у неё одни
  enrich: (places, looks, names) => {
    for (const [id, said] of Object.entries(fixes.doorWords)) {
      const x = looks.get(Number(id));
      if (!x) problems.push(`content/finds.json: метки ${id} нет в списке видов, слова двери показать негде`);
      else if (!x.t && !x.extra?.ru) x.extra = { ...x.extra, ru: said.ru, en: said.en };
    }
    for (const [id, find] of Object.entries(finds)) {
      for (const s of find.spots ?? []) {
        const x = places[s.m].find((o) => flat(o.p, s.p) < 0.3 && level(o.p, s.p));
        if (!x) { problems.push(`у места предмета «${items[id].ru}» нет метки: ${s.m} ${s.p}`); continue; }
        if (s.t && !x.t && !x.extra?.ru && norm(s.t) !== norm(names[x.c].ru) && norm(s.t) !== norm(items[id].ru)) x.t = s.t;
        if (s.ph) x.ph ??= s.ph[0];
      }
      // Створки одной двери в списке видов слиты: у ключа тоже одна дверь
      if (find.doors) find.doors = find.doors.filter((s) => places[s.m].some((o) => o.keys.includes(id) && flat(o.p, s.p) < 0.3 && level(o.p, s.p)) || !places[s.m].some((o) => o.keys.includes(id) && flat(o.p, s.p) < 2.5 && level(o.p, s.p)));
    }
  },
});
report.kinds = kinds.report;
/** Место из ссылки на карте выглядит так же, как в своём виде. Своей метки оно не помнит: ищем точку рядом, а вид подсказывают слова ссылки */
const WORDS = [
  [/рычаг|кнопк|рубильник|электричеств/i, /^s65$/, 3],
  [/(спавн|появлен|место|сумк).*ключ|ключ[а-я]* .*(спавн|на карте)|^ключ на карте/i, /^s3[34]$/, 3],
  [/двер|комнат|кабинет|серверн|контейнер|секци|офис|склад|квартир|которую открывает/i, /^s(5|57|124)$/, 2],
  [/./, /^(s33|s34|s5|s57|s65|s124|s125)$/, 0.3],
  // Ящик только там, где слова о нём: записи и метеостанцию рисунок ящика запутал бы
  [/^отмеченн|hdd|сейф|ящик/i, /^c\d+$/, 0.3],
];
const viewOf = (x) => ({ ...kinds.names[x.c], s: x.sign, ...(x.keys.length ? { key: x.keys } : {}), ...(x.t ? { t: x.t } : {}), ...(x.extra ? { extra: x.extra } : {}), ...(x.ph ? { ph: x.ph } : {}) });
const lookOf = (place, words) => {
  const own = kinds.looks.get(place.mark);
  delete place.mark;
  if (own) return viewOf(own);
  for (const [say, cat, reach] of WORDS) {
    if (!say.test(words)) continue;
    const near = kinds.places[place.m].filter((x) => cat.test(x.c) && flat(x.p, place.p) < reach && level(x.p, place.p)).sort((x, y) => flat(x.p, place.p) - flat(y.p, place.p))[0];
    if (near) return viewOf(near);
    // Места ключа без своей метки: рисунок обычного ключа
    if (cat.test("s33")) return reach === 3 ? { ...kinds.names.s33, s: "key" } : null;
  }
  return null;
};
for (const card of Object.values(cards)) {
  const places = card.links.flatMap((link) => (link.k === "map" ? (link.places ?? []).map((p) => ({ p, words: link.t })) : []));
  for (const x of places) x.look = lookOf(x.p, x.words);
  // Почти все места ссылки одного вида: остальные такие же, просто метка у них чуть в стороне
  for (const link of card.links) {
    const mine = places.filter((x) => link.places?.includes(x.p));
    const look = mine.find((x) => x.look?.s === "key" || x.look?.key)?.look;
    if (look && mine.filter((x) => x.look).length > mine.length / 2) for (const x of mine) x.look ??= { s: look.s, ru: look.ru, en: look.en };
  }
  // «Отмеченное место» и «Место появления ключа» в одной карточке ведут в одни точки
  for (const x of places) {
    const look = x.look ?? places.find((o) => o.look && o.p.m === x.p.m && flat(o.p.p, x.p.p) < 0.3 && level(o.p.p, x.p.p))?.look;
    if (look) x.p.look = look;
  }
}
for (const q of book.quests) for (const g of [...q.goals, ...(q.more ?? [])]) for (const p of g.places ?? []) delete p.mark;

if (problems.length) {
  console.error(`Предметы не собраны:\n  ${[...new Set(problems)].join("\n  ")}`);
  process.exit(1);
}
// Слои, о которых просят ссылки карточек, тоже по меткам. Меток нет: ссылка открывает просто карту
report.layers = { marked: 0, empty: [] };
for (const [m, kinds] of Object.entries(layers)) for (const key of Object.keys(kinds)) {
  if (/^(exits|coop)$/.test(key)) continue;
  const found = markedLayer(m, key);
  kinds[key] = found ?? [];
  if (found) report.layers.marked++;
  else report.layers.empty.push(`${m} ${key}`);
}
for (const card of Object.values(cards)) for (const link of card.links) if (link.k === "map" && link.layer && !layers[link.m]?.[link.layer]?.length) delete link.layer;
const used = new Set(Object.values(finds).flatMap((f) => (f.cats ?? []).map(([c]) => c)));
const save = (file, value) => writeFileSync(join(DATA, `${file}.json`), JSON.stringify(value));
save("marks", { cats, maps: out });
save("finds", { ...finds, cats: Object.fromEntries(Object.entries(cats).filter(([c]) => used.has(c)).map(([c, { ru, en, box }]) => [c, { ru, en, ...(box ? { box } : {}) }])) });
save("items", items);
save("layers", layers);
save("edges", edges.map(({ map, kind, name, to }) => ({ map, kind, name, to })));
save("quests", book);
save("cards", cards);
writeFileSync(join(DEV, "icons.json"), JSON.stringify(icons));
writeFileSync(join(DEV, "photos4.json"), JSON.stringify([...photos.pack]));
writeFileSync(join(APP, ".cache", "finds-report.json"), JSON.stringify(report, null, 1));

const needed = Object.entries(items).filter(([, i]) => i.need);
const has = (test) => needed.filter(([id]) => test(finds[id] ?? {})).length;
console.log(`Меток ${all.length}, категорий ${Object.keys(cats).length}, уточнено по данным игры ${all.filter((m) => m.game).length}`);
console.log(`Нужных предметов ${needed.length}: свои точки ${has((f) => f.spots || f.loose)}, лут и контейнеры ${has((f) => f.cats)}, боссы ${has((f) => f.boss)}, купить или сделать ${has((f) => f.get)}, без сведений ${needed.length - has((f) => f.spots || f.loose || f.cats || f.boss || f.get || f.hunt || f.note)}`);
console.log(`Квестовых и сюжетных находок ${report.hunts.length} (новых карточек ${made}), фото ${photos.report.kept} новых, ${photos.report.inBase3} уже были`);
console.log(`Точки квестов: уточнено ${report.quests.fixed.length}, добавлено ${report.quests.added.length}, фото ${report.quests.photos}, спорных ${report.quests.far.length}; ссылки: ${report.links.found + report.links.rough} нашлись, без места ${report.links.lost.length}`);
console.log(`Далеко от данных игры: ${report.far.length}, ключей без хозяина: ${report.keys.length}`);
console.log(`Мимо рисунка: убрано ${outside.length} точек игры и ${report.off.filter((x) => !x.kept).length} меток, на край поставлено выходов ${edges.length}; повторов слито: россыпь ${report.twins.loose}, места предметов ${report.twins.spots}, цели ${report.twins.goals}`);
console.log(`Правок после проверки глазами: ${Object.values(report.fixes.ops).reduce((a, b) => a + b, 0)}, квестов с этапами ${report.fixes.stages}`);
console.log(`Виды на карте: ${Object.values(kinds.places).flat().length} точек, рисунков ${readdirSync(join(DATA, "signs")).length}, без места ${report.kinds.lost.length}, повторов ${report.kinds.twins}, створок ${report.kinds.leaves}`);
for (const line of report.fixes.alone) console.log(`  ссылка ведёт только на убранную точку: ${line}`);
console.log(`Слои: по меткам ${report.layers.marked}, без меток ${report.layers.empty.length} (${report.layers.empty.join(", ")})`);
