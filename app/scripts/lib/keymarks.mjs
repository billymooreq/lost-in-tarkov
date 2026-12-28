// Какой ключ лежит на метке карты: база называет ключи по-разному, «Общ 220», «Сан306 В», «красная карта».
import { norm } from "./base3.mjs";

const STOP = new Set("ключ ключа ключи карта карты карту от для из на в и с к у комнаты комната комнате двери дверь лаб общежития санатория спавн спот номера номер номере магазина один спавнов ещё еще крыла terragroup labs место спавна квест".split(" "));
const SAME = [
  [/сан\s?(\d+)\s*([зв])(?![а-я])/gi, (_, n, w) => `номера кабинета ${n} ${w.toLowerCase() === "з" ? "западного" : "восточного"} санаторий`],
  [/сан\s?кладовая/gi, "подсобок"], [/рентген/gi, "лучевой диагностики"], [/зав\. ?общежития/gi, "заведующего"], [/труп(?:а|ной комнаты)(?![а-я])|комнаты с трупами/gi, "помещения телами"],
  [/киба/gi, "kiba arms наружной"], [/гошана?/gi, "goshan"], [/экипажа/gi, "жилых отсеков"], [/администратора/gi, "администрации"], [/тест-зона \(оруж\.\)/gi, "оружейной тест зоны"], [/резака?/gi, "газовый резак"], [/общаги/gi, "общ"], [/складской комнаты на заправке/gi, "кладовки заправки"],
  [/красн(?:ая|ой)/gi, "красная"], [/желт(?:ая|ой)|жёлт(?:ая|ой)/gi, "желтая"], [/зел[её]н(?:ая|ой)/gi, "зеленая"], [/фиолетов(?:ая|ой)/gi, "фиолетовая"], [/ч[её]рн(?:ая|ой)/gi, "черная"], [/син(?:яя|ей)/gi, "синяя"],
];
const stem = (w) => (/\d/.test(w) ? w : w.slice(0, 5));
const words = (s) => new Set(norm(SAME.reduce((t, [a, b]) => t.replace(a, b), s)).split(" ").filter((w) => !STOP.has(w)).map(stem));

/** keys: [{ id, name, short }]; around(mark): номер предмета → расстояние до его точки в данных игры */
export function matcher(keys, around, fixed) {
  const often = {};
  const known = keys.map((k) => {
    const w = words(k.name + (/общежития/.test(k.name) ? " общ" : ""));
    for (const x of w) often[x] = (often[x] ?? 0) + 1;
    return { ...k, w };
  });
  const score = (key, said) => {
    let [hit, all] = [0, 0];
    for (const x of key.w) {
      all += 1 / often[x];
      if (said.has(x)) hit += 1 / often[x];
    }
    return all ? hit / all : 0;
  };
  return function keysOn(mark) {
    if (fixed[mark.id]) return fixed[mark.id];
    const near = around(mark);
    const rank = (text) => {
      const said = words(text);
      return known.map((k) => ({ k, s: score(k, said), d: near.get(k.id) ?? Infinity })).sort((a, b) => b.s + (b.d < 8 ? 0.3 : 0) - (a.s + (a.d < 8 ? 0.3 : 0)));
    };
    const good = (x) => x && (x.s >= 0.74 || (x.s >= 0.45 && x.d < 8));
    const quest = /^Квест/.test(mark.name);
    let list = quest ? [] : rank(mark.name);
    if (!good(list[0])) list = rank(`${quest ? "" : mark.name} ${mark.text}`);
    if (good(list[0])) {
      // «104 и 105» и «206 … или 219»: у каждого свой номер
      const said = words(mark.name);
      const rooms = list.filter((x) => x.s >= 0.9 && [...x.k.w].some((w) => /^\d+$/.test(w) && said.has(w)));
      const numbers = [...said].filter((w) => /^\d+$/.test(w));
      if (!quest && numbers.length > 1 && rooms.length > 1) return numbers.map((n) => rooms.find((x) => x.k.w.has(n))?.k.id).filter(Boolean);
      return [list[0].k.id];
    }
    // Названия нет: верим данным игры, если рядом точка одного-двух ключей
    const close = [...near].filter(([, d]) => d < 2.5).sort((a, b) => a[1] - b[1]).map(([id]) => id).filter((id) => known.some((k) => k.id === id));
    return close.length <= 2 ? close : [];
  };
}
