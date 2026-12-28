// Что можно включить на карте: лут, ключи, ящики, двери, рычаги. Каждая точка это метка четвёртой базы со своим рисунком.
//   content/kinds.json   разделы и названия, что включает рычаг, метки новее базы
// Пишет kinds.json (список видов), places/<карта>.json (точки) и signs/ (рисунки меток).
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { norm } from "./base3.mjs";
import { wordsOf } from "./base4.mjs";
import { level } from "./fuse.mjs";
import { rawMaps, round } from "./layers.mjs";
import { BASE4, CONTENT, DATA } from "./paths.mjs";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
export const plan = read(join(CONTENT, "kinds.json"));
/** Размер метки на карте, если он не равен размеру картинки: «категория|файл», «категория» или «файл» → [ширина, высота] */
const SIZES = read(join(CONTENT, "sign-sizes.json"));
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

// ---------- Рисунки ----------
const files = new Map(["Лут", "Контейнеры", "Двери и замки"].flatMap((dir) => readdirSync(join(BASE4, "Иконки", dir)).map((file) => [file, join(BASE4, "Иконки", dir, file)])));
/** Рисунки меток, которых в базе ещё нет: рисуем сами */
for (const file of readdirSync(join(CONTENT, "signs"))) files.set(file, join(CONTENT, "signs", file));
/** Картинки метки нет в базе: берём обычную для её вида */
const INSTEAD = { "close_red.png": "ammo-box.webp" };
/** Имя рисунка → { file, size: на карте, natural: сам файл } */
const signs = new Map();
const measured = new Map(await Promise.all([...files].map(async ([file, path]) => [file, await sharp(path).metadata()])));
/** Рисунок метки: те же картинка и размер, что у неё в базе */
export function signOf(cat, icon) {
  const file = INSTEAD[icon] ?? icon;
  const path = files.get(file);
  if (!path) return null;
  const { width, height } = measured.get(file);
  const size = SIZES[`${cat}|${file}`] ?? SIZES[cat] ?? SIZES[file] ?? [width, height];
  const own = size[0] === width && size[1] === height;
  const name = file.replace(/\.(\w+)$/, (_, ext) => (ext === "svg" ? "-svg" : "")).replace(/[^a-z0-9-]/gi, "-") + (own ? "" : `-${size.join("x")}`);
  if (!signs.has(name)) signs.set(name, { path, size, own: own && !file.endsWith(".svg") });
  return name;
}
/** Мелкие рисунки кладём точка в точку, остальные вдвое крупнее, чтобы их было из чего уменьшать. Возвращает имя → [ширина, высота, во сколько раз файл крупнее] */
async function saveSigns() {
  const dir = join(DATA, "signs");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const out = {};
  await Promise.all([...signs].map(async ([name, { path, size: [w, h], own }]) => {
    const k = own ? 1 : 2;
    const picture = own ? sharp(path) : sharp(path, path.endsWith(".svg") ? { density: 384 } : {}).resize(w * k, h * k, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } });
    writeFileSync(join(dir, `${name}.webp`), await picture.webp({ lossless: true }).toBuffer());
    out[name] = [w, h, k];
  }));
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

// ---------- Слова ----------
/** Эти предложения только называют ключ или повторяют вид двери */
const LOCK = [/^(?:нужен|нужна|требуется|необходим[ао]?) /i, /^для (?:открытия|доступа внутрь|входа внутрь) (?:нужен|нужна|требуется) /i, /^дверь (?:с (?:механическим|электронным) замком|открываемая |закрыт(?:а|ая) на )/i, /^закрыт(?:а|ая)? на /i, /^ключ(?:-карта [а-яё]+)?$/i];
const sentences = (text) => text.split(/(?<=[^\s.]{2}|\))\. (?=[A-ZА-ЯЁ"])/);
/** Слова метки без того, что карточка и так пишет: названия вида и ключа */
export function textOf(mark, name) {
  let words = wordsOf(mark);
  if (mark.group === "Двери" || mark.keyId) {
    words = sentences(words).filter((s) => !LOCK.some((x) => x.test(s.trim()))).join(". ").trim();
    words = words && words[0].toUpperCase() + words.slice(1);
  }
  if (/^s3[34]$/.test(mark.c)) words = words.replace(/^Ключи? - [^.]*(?:\. |$)|^Ключи$/i, "");
  return norm(words) === norm(name) || norm(words) === norm(mark.kind) ? "" : words;
}

/** Рычаги: у многих точное место есть в данных игры */
const SWITCH = 3.5;
/** Створки одной двери и повторы */
const LEAF = 2.5;
const SAME = 0.3;

/**
 * marks: все метки с уточнёнными местами, у двери и сейфа keyId это нужный ключ; keysOf(mark) ключи, которые здесь лежат;
 * photoOf(mark) снимок; exits(map) названия выходов карты.
 */
export async function buildKinds({ enrich, marks, english, keysOf, photoOf, keyByName, exits, maps, problems }) {
  const kindOf = new Map();
  const names = {};
  const list = plan.sections.map((s) => ({ id: s.id, ru: s.ru, en: s.en, kinds: s.kinds.map((k) => ({ ...k, cats: k.cats ?? [k.id] })) }));
  // Виды, которых в базе нет ни одной метки
  const fresh = Object.entries(plan.fresh).map(([c, x]) => ({ c, kind: x.ru, ...x }));
  for (const x of fresh) if (marks.some((m) => m.c === x.c)) problems.push(`content/kinds.json: метки ${x.c} уже есть в базе, убрать из fresh`);
  const about = new Map([...fresh, ...marks].map((m) => [m.c, m]));
  for (const s of list) for (const k of s.kinds) for (const c of k.cats) {
    if (kindOf.has(c)) problems.push(`content/kinds.json: категория ${c} стоит в двух местах`);
    kindOf.set(c, k);
    if (!about.has(c)) { problems.push(`content/kinds.json: меток ${c} в базе нет`); continue; }
    const en = plan.english[c] ?? english[c];
    if (!en) problems.push(`content/kinds.json: нет английского для ${c}`);
    names[c] = { ru: plan.names[c] ?? about.get(c).kind, en };
  }
  // Новый вид меток в базе не должен потеряться молча
  for (const m of about.values()) if (["Лут", "Контейнеры", "Двери", "Переключатели"].includes(m.group) && !kindOf.has(m.c) && !plan.skip[m.c]) problems.push(`content/kinds.json: некуда отнести ${m.c} «${m.kind}»`);

  const report = { lost: [], twins: 0, leaves: 0, more: plan.more.length, snapped: 0 };
  const places = Object.fromEntries(maps.map((m) => [m, []]));
  /** номер метки → как её показать */
  const looks = new Map();
  const extraOf = (m) => {
    const about = plan.switches[m.id];
    if (!about) return plan.codes[m.id] ? { code: plan.codes[m.id] } : null;
    const exit = about.exit && (exits(m.m).get(about.exit) ?? (problems.push(`content/kinds.json: на карте ${m.m} нет выхода «${about.exit}»`), null));
    return { ru: about.ru, en: about.en, ...(exit ? { exit } : {}) };
  };
  // Метка из общего раздела, которая на деле дверь
  const mine = marks.map((m) => (plan.as[m.id] ? { ...m, c: plan.as[m.id] } : m)).filter((m) => kindOf.has(m.c));
  const newer = plan.more.map((m) => ({ ...(marks.find((x) => x.c === m.c) ?? fresh.find((x) => x.c === m.c)), name: "", text: "", photo: null, key: null, trust: 2, ...m }));
  for (const m of newer) if (marks.some((x) => x.id === m.id)) problems.push(`content/kinds.json: метка ${m.id} уже есть в базе, убрать из more`);
  for (const m of [...mine, ...newer]) {
    const about = plan.switches[m.id];
    if (m.c === "s65") {
      if (!about) { problems.push(`content/kinds.json: рычаг ${m.id} «${m.name}» без пояснения`); continue; }
      const near = (rawMaps[m.m].switches ?? []).map(({ position: p }) => ({ p: [round(p.x), round(p.y), round(p.z)] })).filter((s) => m.p && flat(s.p, m.p) < SWITCH).sort((a, b) => flat(a.p, m.p) - flat(b.p, m.p))[0];
      const at = about.at?.map(round) ?? near?.p;
      if (at) { m.p = at; m.trust = 0; report.snapped++; }
    }
    if (!m.p) { report.lost.push({ id: m.id, m: m.m, name: names[m.c].ru }); continue; }
    const sign = signOf(m.c, m.icon);
    if (!sign) { problems.push(`нет рисунка ${m.icon} (${m.c})`); continue; }
    const keys = m.keyId ? [m.keyId] : about?.key ? [keyByName(about.key) ?? (problems.push(`content/kinds.json: нет предмета «${about.key}»`), "")] : keysOf(m);
    const point = { id: m.id, p: [round(m.p[0]), m.p[1] === null ? null : round(m.p[1]), round(m.p[2])], sign, c: m.c, rough: m.trust === 2 ? 1 : 0, t: m.c === "s65" || plan.codes[m.id] ? "" : textOf(m, names[m.c].ru), ph: photoOf(m), keys, extra: m.extra ?? extraOf(m) };
    looks.set(m.id, point);
    places[m.m].push(point);
  }
  for (const s of plan.moreSwitches) places[s.m].push({ id: 0, p: s.at.map(round), sign: signOf("s65", "switch.png"), c: "s65", rough: 0, t: "", ph: null, keys: [], extra: { ru: s.ru, en: s.en, exit: exits(s.m).get(s.exit) } });

  // Повторы: одна вещь, отмеченная дважды, и створки одной двери
  for (const m of maps) {
    const out = [];
    for (const x of [...places[m]].sort((a, b) => Number(!!b.ph) - Number(!!a.ph) || Number(!!b.t) - Number(!!a.t))) {
      const door = x.c === "s5" || x.c === "s57";
      const twin = out.find((o) => (door ? (o.c === "s5" || o.c === "s57") && String(o.keys) === String(x.keys) && flat(o.p, x.p) < LEAF : o.c === x.c && o.t === x.t && flat(o.p, x.p) < SAME) && level(o.p, x.p));
      if (!twin) out.push(x);
      else { report[door ? "leaves" : "twins"]++; looks.set(x.id, twin); }
    }
    places[m] = out.sort((a, b) => a.id - b.id);
  }

  enrich(places, looks, names);
  const signSize = await saveSigns();
  const trim = (row) => { while (!row.at(-1)) row.pop(); return row; };
  mkdirSync(join(DATA, "places"), { recursive: true });
  for (const file of readdirSync(join(DATA, "places"))) if (!maps.includes(file.replace(".json", ""))) rmSync(join(DATA, "places", file));
  for (const m of maps) {
    const kinds = {};
    for (const x of places[m]) (kinds[kindOf.get(x.c).id] ??= []).push(trim([...x.p, x.sign, x.c, x.rough, x.t || 0, x.ph ?? 0, x.keys.length ? x.keys : 0, x.extra ?? 0]));
    writeFileSync(join(DATA, "places", `${m}.json`), JSON.stringify(kinds));
  }
  const main = {};
  for (const m of maps) for (const x of places[m]) { const k = kindOf.get(x.c).id; ((main[k] ??= {})[x.sign] = (main[k][x.sign] ?? 0) + 1); }
  const row = ({ id, ru, en, sign, cats }) => ({ id, ru: ru ?? names[cats[0]].ru, en: en ?? names[cats[0]].en, sign: sign ?? Object.entries(main[id] ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] });
  // Рисунок вида не всегда встречается под этим именем: у фигурок он уменьшен
  const known = (r) => ({ ...r, sign: signSize[r.sign] ? r.sign : (Object.keys(signSize).find((s) => s.startsWith(r.sign)) ?? (problems.push(`content/kinds.json: у вида ${r.id} нет рисунка ${r.sign}`), "")) });
  // Самый частый рисунок категории: им рисуем её точки, когда смотрят предмет
  for (const c of Object.keys(names)) {
    const seen = {};
    for (const m of maps) for (const x of places[m]) if (x.c === c) seen[x.sign] = (seen[x.sign] ?? 0) + 1;
    const best = Object.entries(seen).sort((a, b) => b[1] - a[1])[0];
    if (best) names[c].s = best[0];
  }
  const counts = Object.fromEntries(maps.map((m) => [m, Object.fromEntries(list.flatMap((s) => s.kinds).map((k) => [k.id, places[m].filter((x) => kindOf.get(x.c) === k).length]).filter(([, n]) => n))]));
  writeFileSync(join(DATA, "kinds.json"), JSON.stringify({ sections: list.map((s) => ({ id: s.id, ru: s.ru, en: s.en, kinds: s.kinds.map((k) => known(row(k))) })), names, signs: signSize, counts }));
  return { looks, names, report, counts, places };
}
