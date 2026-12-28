// Свои квесты (content/season2.mjs): то, чего в третьей базе ещё нет. Приводим к её виду и подмешиваем, саму базу не трогаем.
import { quests, words } from "../../content/season2.mjs";

const STEP = 385;
const ROW = 480;
const COLORS = { Прапор: 0, Терапевт: 1, Лыжник: 2, Миротворец: 3, Механик: 4, Барахольщик: 5, Егерь: 6, Скупщик: 7, Смотритель: 8 };
const SOON = ["Квест появился вместе со вторым сезоном. Прохождения пока нет, добавим в следующей версии."];
const SOON_EN = ["This quest arrived with Season 2. There is no guide yet, it will come in a later version."];
const mapWords = { Резерв: "rezerv", Маяк: "mayak", Лес: "les", Таможня: "tamozhnya", Берег: "bereg", Развязка: "razvyazka", Улицы: "ulici", Эпицентр: "epitsentr" };

export const words2 = words;
/** Те, кого в базе ещё нет: появились, значит запись базы главнее */
const fresh = (known) => quests.filter((q) => !known[q.slug]);
const place = ([m, x, y, z, r]) => ({ m, p: [x, y, z], top: y, bottom: y, ...(r ? { r } : {}) });
const goalsOf = (q) => (q.goals ?? []).map(([ru, en, { at, maps, opt, any }], i) => ({
  id: `${q.slug}.${i + 1}`, type: "own", ru, en, ...(opt ? { opt: true } : {}), any: !!any, maps: maps ?? [...new Set((at ?? []).map(([m]) => m))], places: (at ?? []).map(place),
}));

/** Записи третьей базы с добавкой */
export function withOwnFacts(facts) {
  const list = fresh(facts.quests);
  const slugOf = new Map(quests.map((q) => [q.ru, q.slug]));
  for (const q of list) {
    const links = [];
    const text = (line) => line.replace(/\{(i|q|m|at):([^}]+)\}/g, (_, kind, body) => {
      const [n, said] = body.split("|");
      if (kind === "i") links.push([n, "/ru/item/-"]);
      else if (kind === "q") links.push([n, `/ru/quest/${slugOf.get(n) ?? "-"}`]);
      else if (kind === "m") links.push([n, `/ru/map/${mapWords[n] ?? n}`]);
      else {
        const places = q.goals[n - 1][2].at.map(place);
        links.push([said, { m: places[0].m, places }]);
      }
      return `{${links.length}}`;
    });
    const lines = (q.soon ? SOON : q.guide).map(text);
    const str = [...(q.xp ? [["EXP:", `+${q.xp.toLocaleString("ru").replace(/\s/g, " ")} опыта`]] : []), ...(q.money ? [["wallet", q.money]] : []), ...(q.gift ?? []).map((g) => ["gift", g])];
    const tiles = (all) => all.map(([name, n]) => ({ name, n: `x${n}` }));
    facts.quests[q.slug] = {
      slug: q.slug, title: q.ru, links, sum: null, imgs: [], goals: goalsOf(q).map((g) => g.ru), giver: q.giver, req: q.req ?? [], ...(q.season ? { season: true } : {}), kappa: false, coop: q.coop ?? "",
      prev: slugOf.has(q.under) ? [`«${q.under}»|/ru/quest/${slugOf.get(q.under)}`] : [], next: quests.filter((x) => x.under === q.ru).map((x) => `«${x.ru}»|/ru/quest/${x.slug}`),
      panels: [...(q.start ? [{ h: "Стартовые предметы", items: tiles(q.start) }] : []), ...(str.length || q.items ? [{ h: "Награда за квест", str, items: tiles(q.items ?? []) }] : [])],
      unl: Object.values(Object.groupBy(q.open ?? [], ([h, , , , early]) => `Открывается для ${h} ${early ? "при принятии" : "после выполнения"} квеста`) ?? {}).map((g) => ({ h: `Открывается для ${g[0][0]} ${g[0][4] ? "при принятии" : "после выполнения"} квеста`, u: g.map(([, name, t, l]) => ({ name, n: "x1", t, l: l ? String(l) : "" })) })),
      own: lines,
    };
  }
  return facts;
}
/** Тексты прохождений */
export const ownTexts = (all) => Object.fromEntries(Object.values(all).filter((q) => q.own).map((q) => [q.slug, q.own]));

/** То, что для остальных квестов приходит с tarkov.dev и из вики: цели с местами и английский */
export function ownDev(known, traders) {
  const block = (line) => (line.startsWith("- ") ? ["l", [[1, line.slice(2)]]] : line.startsWith("# ") ? ["h", line.slice(2)] : ["p", line]);
  const blocks = (lines) => lines.map(block).reduce((out, b) => (b[0] === "l" && out.at(-1)?.[0] === "l" ? (out.at(-1)[1].push(...b[1]), out) : [...out, b]), []);
  return quests.filter((q) => known[q.slug]?.own).map((q) => ({
    slug: `own:${q.slug}`, id: q.slug, ru: q.ru, ...(q.en ? { en: q.en } : {}), trader: traders[q.giver], goals: goalsOf(q),
    prev: quests.filter((x) => x.ru === q.under).map((x) => [x.slug, ["complete"]]), guide: { en: { blocks: blocks(q.soon ? SOON_EN : q.guideEn) } },
  }));
}

/** Дерево: новые ветки встают правым краем под своим разделом, всё, что правее, отодвигается */
export function withOwnTree(D, known) {
  const at = new Map(D.q.map((q, i) => [q.n, i]));
  const list = quests.filter((q) => !at.has(q.ru) && (!known || known[q.slug]?.own));
  const names = new Set(list.map((q) => q.ru));
  for (const root of [...new Set(list.filter((q) => !names.has(q.under)).map((q) => q.under))]) {
    const top = at.get(root);
    if (top === undefined) throw new Error(`content/season2.mjs: на дереве нет «${root}»`);
    const family = new Set([top]);
    for (let grown = true; grown; ) {
      grown = false;
      D.q.forEach((q, i) => { if (!family.has(i) && family.has(q.p)) grown = !!family.add(i); });
    }
    const edge = Math.max(...[...family].map((i) => D.q[i].x));
    // Столбец: свой, а если не сказан, как у родителя
    const col = new Map();
    const branch = [];
    const walk = (name, parent) => { for (const q of list.filter((x) => x.under === name)) { col.set(q.ru, q.col ?? parent); branch.push(q); walk(q.ru, col.get(q.ru)); } };
    walk(root, 0);
    const wide = Math.max(...col.values()) + 1;
    for (const q of D.q) if (q.x > edge) q.x += Math.ceil(wide) * STEP;
    for (const name in D.roots) if (D.roots[name] > edge) D.roots[name] += Math.ceil(wide) * STEP;
    for (const q of branch) {
      const p = at.get(q.under);
      const y = D.q[p].y + ROW;
      at.set(q.ru, D.q.length);
      D.q.push({ x: Math.round(edge + STEP * (col.get(q.ru) + 1)), y, c: COLORS[q.giver], k: 0, l: 0, n: q.ru, d: `${q.season ? "Сезонный PvP. " : ""}${q.about ?? "Прохождения пока нет"}`, i: (q.need ?? []).map(([name, short, n]) => [name, short, n, "W"]), r: y, p });
    }
  }
  return D;
}
