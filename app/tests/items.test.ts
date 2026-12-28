import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apply, Book, countKey, EMPTY, type Item, plan, type Progress, type QuestData, stateOf } from "../src/lib/quests/book";
import { type Cats, type Find, isKnown, mapsOf, pointsOf, type RawMark, type Source } from "../src/lib/quests/finds";
import { addToStock, stockOf } from "../src/lib/quests/stock";
import { farScale } from "../src/lib/engine";
// @ts-expect-error скрипт сборки без типов
import { names } from "../scripts/lib/packed.mjs";
import { DATA, MAPS as CONFIGS } from "./maps";

const MAPS = CONFIGS.map((m) => m.id);
const text = (file: string) => readFileSync(`${DATA}/${file}`, "utf8");
const read = <T>(file: string): T => JSON.parse(text(file));
const data = read<QuestData>("quests.json");
const items = read<Record<string, Item>>("items.json");
const layers = read<Record<string, Record<string, [number, number, number][]>>>("layers.json");
const marks = read<{ maps: Record<string, Record<string, RawMark[]>> }>("marks.json").maps;
const { cats, ...rest } = read<Record<string, unknown>>("finds.json") as { cats: Cats } & Record<string, unknown>;
const finds = rest as Record<string, Find>;
const book = new Book(data);
const needed = [...new Set(book.quests.flatMap((q) => (q.need ?? []).map(([id]) => id)))];
const from: Source = { marks: async (m, c) => marks[m]?.[c] ?? [], layer: async (m, l) => layers[m]?.[l] ?? [] };
const max: Progress = EMPTY;

describe("где найти предмет", () => {
  it("496 нужных предмета: у каждого есть карточка и сведения", () => {
    expect(needed).toHaveLength(496);
    expect(needed.filter((id) => !items[id] || !finds[id])).toEqual([]);
  });

  it("каждая ссылка предмета на категорию меток находит столько точек, сколько обещано", async () => {
    const bad: string[] = [];
    for (const [id, find] of Object.entries(finds)) {
      for (const [cat, where] of find.cats ?? []) {
        expect(cats[cat]?.ru && cats[cat]?.en, cat).toBeTruthy();
        for (const [m, n] of where) {
          expect(MAPS, m).toContain(m);
          const got = await pointsOf(find, cats, m, cat, from);
          if (got.length !== n) bad.push(`${items[id]?.ru} ${cats[cat].ru} ${m}: ${got.length} вместо ${n}`);
        }
      }
      for (const boss of find.boss ?? []) for (const [m, layer] of boss.maps) if (!(await pointsOf(find, cats, m, layer, from)).length) bad.push(`${items[id]?.ru}: ${boss.ru} ${m}`);
    }
    expect(bad).toEqual([]);
  });

  it("«Показать на карте» никогда не открывает пустую карту", async () => {
    const bad: string[] = [];
    for (const [id, find] of Object.entries(finds)) for (const [m, n] of mapsOf(find)) { const shown = (await pointsOf(find, cats, m, "own", from)).length; if (shown !== n) bad.push(`${items[id]?.ru}: ${m} ${n}, на карте ${shown}`); }
    expect(bad).toEqual([]);
  });

  it("место предмета всегда стоит на метке, где назван он сам, а не там, что им открывают", () => {
    const bad: string[] = [];
    const flat = (a: (number | null)[], b: (number | null)[]) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
    for (const [id, find] of Object.entries(finds)) for (const s of find.spots ?? []) {
      const near = Object.entries(marks[s.m]).filter(([c]) => /^s/.test(c)).flatMap(([, list]) => list).filter((m) => m[1] !== null && flat([m[1], 0, m[3]], s.p) < 2.1);
      if (!near.length) bad.push(`${items[id].ru}: ${s.m} ${s.p} без метки`);
      if (items[id].key && find.doors?.some((d) => d.m === s.m && flat(d.p, s.p) < 0.5) && !s.t) bad.push(`${items[id].ru}: ${s.m} ${s.p} лежит в том, что открывает`);
    }
    expect(bad).toEqual([]);
  });

  it("чёрная ключ-карта открывает две двери, кабинет Круглова и его сейф, а лежит в других местах", () => {
    const card = finds[Object.keys(items).find((id) => items[id].ru === "Ключ-карта TerraGroup Labs (Черная)")!];
    const office = (s: { m: string; p: (number | null)[] }) => s.m === "the-lab" && s.p[0]! < -258 && s.p[2]! < -368;
    expect(card.doors).toHaveLength(4);
    expect(card.doors!.filter(office)).toHaveLength(2);
    expect(card.spots!.length).toBeGreaterThan(0);
    expect(card.spots!.filter(office)).toEqual([]);
  });

  it("у каждого ключа сказано, что он открывает, а чего не знаем, о том молчим", () => {
    const silent = Object.entries(finds).filter(([id, f]) => items[id]?.key && !f.doors && !f.opens).map(([id]) => items[id].ru).sort();
    expect(silent).toEqual(["Ключ от комнаты пыток", "Ключ от оружейного сейфа"]);
    for (const f of Object.values(finds)) if (f.opens) expect(f.opens.ru && f.opens.en && !f.doors).toBeTruthy();
  });


  it("одно место не стоит дважды: примерная метка с плана дома и рядом точная точка без слов", () => {
    const bad: string[] = [];
    for (const [id, { spots = [] }] of Object.entries(finds)) for (const s of spots.filter((x) => x.a)) {
      const twin = spots.find((x) => x.m === s.m && !x.a && !x.t && !x.ph && Math.hypot(x.p[0] - s.p[0], x.p[2] - s.p[2]) < 45);
      if (twin) bad.push(`${items[id].ru}: ${s.m} ${s.p} и ${twin.p}`);
    }
    expect(bad).toEqual([]);
    // Ключ под колесом лежит у самой машины
    const post = finds[Object.keys(items).find((id) => items[id].ru === "Ключ от машины Почты Руси")!];
    const [key] = post.spots!;
    expect(Math.min(...post.doors!.map((d) => Math.hypot(d.p[0] - key.p[0], d.p[2] - key.p[2])))).toBeLessThan(5);
  });

  it("квестовые предметы открываются из карточек квестов", () => {
    const hunted = book.quests.flatMap((q) => q.hunt ?? []);
    expect(hunted.length).toBeGreaterThan(100);
    expect(hunted.filter((id) => !items[id] || !finds[id])).toEqual([]);
  });

  it("нечего сказать: об этом говорим прямо", () => {
    expect(isKnown(null)).toBe(false);
    expect(isKnown({ get: [] })).toBe(false);
    expect(isKnown({ opens: { ru: "Дверь", en: "Door" } })).toBe(true);
  });

  it("чужих адресов в данных нет", () => {
    // В mapset.json адреса служат именами рисунков внутри пакета карт, программа по ним не ходит
    for (const file of readdirSync(DATA).filter((f) => f.endsWith(".json") && f !== "mapset.json")) {
      const found = text(file).match(/https?:\/\/[^"\s)]+|www\.[^"\s)]+|tarkov\.help/gi) ?? [];
      const strange = found.filter((url) => !/^https:\/\/(escapefromtarkov\.fandom\.com|www\.youtube\.com|youtu\.be|tarkov\.dev|github\.com)/.test(url));
      expect([...new Set(strange)], file).toEqual([]);
    }
  });
});

// Пакет собирают отдельно, в чистой папке его нет
const PACK = "../tarkov-info-photos.pack";
describe.skipIf(!existsSync(PACK))("фото предметов", () => {
  it("каждое лежит в пакете", () => {
    const have: { broken: number; has: (name: string) => boolean } = names(PACK);
    expect(have.broken).toBe(0);
    const wanted = new Set<string>();
    for (const find of Object.values(finds)) for (const s of [...(find.spots ?? []), ...(find.doors ?? []), ...(find.hunt ?? []).flatMap((h) => [...(h.find ?? []), ...(h.put ?? [])])]) for (const [name] of s.ph ?? []) wanted.add(name);
    for (const byCat of Object.values(marks)) for (const list of Object.values(byCat)) for (const m of list) if (m[6]) wanted.add(m[6][0]);
    for (const q of data.quests) for (const s of JSON.stringify(q).match(/"[234]\/[^"]+"/g) ?? []) wanted.add(JSON.parse(s));
    expect(wanted.size).toBeGreaterThan(1000);
    expect([...wanted].filter((name) => !have.has(name))).toEqual([]);
  });
});

describe("раздел «Предметы»", () => {
  /** Сумма по квестам напрямую, без взаимоисключающих */
  const alone = (p: Progress, id: string) =>
    book.quests.filter((q) => !["done", "failed"].includes(stateOf(book, p, q))).reduce((sum, q) => sum + (q.need ?? []).filter((n) => n[0] === id).reduce((a, n) => a + Math.max(n[2], n[4] ?? 0), 0), 0);

  it("сумма нужного сходится с квестами у всех 496 предметов", () => {
    const stock = new Map(stockOf(book, max).map((s) => [s.id, s]));
    expect(needed.filter((id) => !stock.has(id) && alone(max, id) > 0)).toEqual([]);
    const differ: string[] = [];
    for (const id of needed) {
      const s = stock.get(id);
      if (!s) continue;
      const rivals = s.lines.flatMap((l) => l.shares).filter((x) => x.rival).reduce((sum, x) => sum + x.want, 0);
      if (s.want + rivals !== alone(max, id)) differ.push(`${items[id].ru}: ${s.want}+${rivals}, по квестам ${alone(max, id)}`);
      // Не посчитан только тот, у кого есть посчитанный соперник
      for (const line of s.lines) for (const x of line.shares.filter((x) => x.rival)) expect(line.shares.some((y) => !y.rival), `${items[id].ru}: ${x.quest.ru}`).toBe(true);
    }
    expect(differ).toEqual([]);
  });

  it("квесты BEAR и USEC вместе не складываются, сторона видна по отметкам", () => {
    const id = "59e7715586f7742ee5789605"; // респиратор: «Витамины» у BEAR, «БАДы» у USEC, по 4 штуки
    const [bear, usec] = ["Витамины", "БАДы"].map((ru) => book.quests.find((q) => q.ru === ru)!);
    const rivals = (p: Progress) => stockOf(book, p).find((s) => s.id === id)!.lines.flatMap((l) => l.shares).filter((x) => x.rival).map((x) => x.quest);
    for (const [mine, other] of [[bear, usec], [usec, bear]]) expect(rivals({ ...max, quests: { [mine.id]: "active" } })).toEqual([other]);
    for (const s of stockOf(book, max)) for (const l of s.lines) expect(new Set(l.shares.flatMap((x) => (x.rival || !x.quest.faction ? [] : [x.quest.faction]))).size, items[s.id].ru).toBeLessThan(2);
  });

  it("выполненный и проваленный квесты больше ничего не просят", () => {
    const q = book.quests.find((x) => x.need?.length && !x.excl?.length && !x.story)!;
    const [id] = q.need![0];
    const before = stockOf(book, max).find((s) => s.id === id)!.want;
    for (const mark of ["done", "failed"] as const) {
      const after = stockOf(book, apply(book, max, plan(book, max, q, mark), false)).find((s) => s.id === id)?.want ?? 0;
      expect(before - after).toBeGreaterThanOrEqual(q.need![0][2]);
    }
  });

  it("собранное сначала достаётся тому, что делаю сейчас, потом по порядку дерева", () => {
    const pickStock = stockOf(book, max).find((s) => s.lines.some((l) => l.shares.filter((x) => !x.rival && !x.quest.excl?.length).length > 2))!;
    const line = pickStock.lines.find((l) => l.shares.filter((x) => !x.rival && !x.quest.excl?.length).length > 2)!;
    const last = line.shares.filter((x) => !x.rival && !x.quest.excl?.length).at(-1)!;
    const p: Progress = { ...max, quests: { [last.quest.id]: "active" } };
    let now = addToStock(book, p, pickStock.id, line.fir, 1);
    expect(now.counts).toEqual({ [countKey(last.quest, last.at)]: 1 });
    now = addToStock(book, now, pickStock.id, line.fir, 10000);
    const full = stockOf(book, now).find((s) => s.id === pickStock.id)!.lines.find((l) => l.fir === line.fir)!;
    expect(full.have).toBe(full.want);
    expect(addToStock(book, now, pickStock.id, line.fir, -10000).counts).toEqual({});
  });
});

describe("мелкие точки издалека", () => {
  it("карта целиком: вполовину меньше, вблизи в свою величину, без скачков назад", () => {
    expect([0.6, 1].map(farScale)).toEqual([0.5, 0.5]);
    expect([8, 30].map(farScale)).toEqual([1, 1]);
    const sizes = Array.from({ length: 90 }, (_, i) => farScale(0.6 + i * 0.1));
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
  });
});
