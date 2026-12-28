import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  activeWork, addCount, allDone, apply, Book, type CardData, EMPTY, isFree, type Item, plan, type Progress, type Quest, type QuestData, readProgress, spotsOf, stateOf, toggleGoal, withoutSpot,
} from "../src/lib/quests/book";
import { buildIndex, search } from "../src/lib/quests/search";
import { type TreeData, layoutNode, W } from "../src/lib/quests/treeLayout";
import { DATA, MAPS } from "./maps";

const read = <T>(file: string): T => JSON.parse(readFileSync(`${DATA}/${file}`, "utf8"));
const data = read<QuestData>("quests.json");
const cards = read<Record<string, CardData>>("cards.json");
const tree = read<TreeData>("tree.json");
const items = read<Record<string, Item>>("items.json");
const layers = read<Record<string, Record<string, unknown[]>>>("layers.json");
const book = new Book(data);
const usual = book.quests.filter((q) => !q.story);
const quest = (ru: string) => book.quests.find((q) => q.ru === ru)!;
const max: Progress = EMPTY;
const mark = (p: Progress, q: Quest, m: "active" | "done" | "failed" | null, all = true) => apply(book, p, plan(book, p, q, m), all);

/** Остатки разметки, пустые места и ключи словаря вместо текста */
const RAW = /\{\{|\}\}|\[\[|\]\]|<\/?[a-z]+|'''|&[a-z]+;|undefined|Категория:|Category:|[<>]=|\bnull\b|\[object|^\s*$|^[0-9a-f]{24}\b|^[ITV]\d*$|https?:/i;
const texts = (value: unknown): string[] =>
  typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(texts) : value && typeof value === "object" ? Object.values(value).flatMap(texts) : [];

describe("данные квестов", () => {
  it("541 карточка, 37 разделов, 578 узлов, 128 для Каппы", () => {
    expect(data.quests).toHaveLength(541);
    expect(data.sections).toHaveLength(37);
    expect(tree.nodes).toHaveLength(578);
    expect(Object.keys(cards)).toHaveLength(541);
    expect(book.byId.size).toBe(578);
    expect(data.quests.filter((q) => q.kappa)).toHaveLength(128);
    expect(Object.values(data.order).flatMap((parts) => parts.flatMap(([, ids]) => ids)).sort()).toEqual(data.quests.map((q) => q.id).sort());
    for (const q of book.quests) {
      expect(book.traders.has(q.trader), q.ru).toBe(true);
      expect(cards[q.id], q.ru).toBeDefined();
      for (const [id] of q.prev) expect(book.byId.has(id), `${q.ru}: ${id}`).toBe(true);
      for (const id of [...(q.after ?? []), ...(q.excl ?? [])]) expect(book.byId.has(id), `${q.ru}: ${id}`).toBe(true);
    }
  });

  it("в «Списке» ни один квест не стоит выше своего предыдущего у того же торговца, части идут подряд", () => {
    const bad: string[] = [];
    for (const [trader, parts] of Object.entries(data.order)) {
      const place = new Map(parts.flatMap(([, ids]) => ids).map((id, i) => [id, i]));
      expect(new Set(parts.map(([id]) => id)).size, trader).toBe(parts.length);
      for (const [section, ids] of parts) {
        if (section) expect(data.sections.find((s) => s.id === section)?.trader, section).toBe(trader);
        for (const id of ids) {
          const q = book.get(id);
          expect(q.trader).toBe(trader);
          for (const [before] of q.prev) if ((place.get(before) ?? -1) > place.get(id)!) bad.push(`${trader}: «${book.get(before).ru}» ниже «${q.ru}»`);
        }
        // «Часть 2» сразу после «Части 1», если обе в одном разделе
        ids.forEach((id, i) => {
          const [, name, n] = book.get(id).ru.match(/^(.*?)[.,]? Часть (\d+)$/) ?? [];
          const after = name && ids.findIndex((x) => book.get(x).ru.replace(/[.,]? Часть/, " Часть") === `${name} Часть ${+n + 1}`);
          if (typeof after === "number" && after >= 0 && after !== i + 1) bad.push(`${trader}: «${book.get(id).ru}» и следующая часть не рядом (${i}, ${after})`);
        });
      }
    }
    expect(bad).toEqual([]);
  });

  it("нигде нет сырых ключей, чужих адресов и пустых строк", () => {
    const bad: string[] = [];
    for (const q of book.quests) {
      const { ru, en, goals, req, coop, onlyRu } = q;
      for (const s of texts([ru, en, goals.map((g) => [g.ru, g.en]), req, coop])) if (RAW.test(s)) bad.push(`${ru}: ${s}`);
      if (!onlyRu) for (const s of [en, ...req.map((r) => r.en)]) if (/[а-яё]/i.test(s)) bad.push(`${ru} EN: ${s}`);
      const card = cards[q.id];
      for (const [type, body] of card.blocks) {
        if (!body || (Array.isArray(body) && !body.length)) bad.push(`${ru}: пустой блок`);
        if (type === "p" || type === "h" || type === "n" || type === "l") for (const s of texts(body)) if (RAW.test(s)) bad.push(`${ru}: ${s.slice(0, 80)}`);
      }
      for (const p of card.panels) for (const [, s] of p.str ?? []) {
        if (RAW.test(s.ru)) bad.push(`${ru} награда: ${s.ru}`);
        if (/[а-яё]/i.test(s.en ?? s.ru)) bad.push(`${ru} награда EN: ${s.en}`);
      }
      // Пустая ячейка таблицы бывает, пустой абзац нет
      for (const [type, body] of card.en?.blocks ?? []) for (const s of texts(type === "l" ? body.map((l) => l[1]) : body)) if (s !== "" ? RAW.test(s) : type !== "t") bad.push(`${ru} вики: ${s.slice(0, 80)}`);
    }
    expect(bad).toEqual([]);
  });

  it("каждая ссылка куда-то ведёт, лишних и потерянных нет", () => {
    const bad: string[] = [];
    for (const q of book.quests) {
      const { links, blocks, sum } = cards[q.id];
      const used = new Set(texts([sum, blocks.filter((b) => b[0] !== "i" && b[0] !== "t")]).flatMap((s) => [...s.matchAll(/\{(\d+)\}/g)].map((m) => +m[1])));
      links.forEach((link, i) => {
        if (!used.has(i)) bad.push(`${q.ru}: ссылка ${i} «${link.t}» нигде не стоит`);
        if (!link.t.trim()) bad.push(`${q.ru}: ссылка ${i} без слов`);
        if (link.k === "map") {
          if (!MAPS.some((m) => m.id === link.m)) bad.push(`${q.ru}: карта ${link.m}`);
          if (link.places?.some((p) => p.m !== link.m)) bad.push(`${q.ru}: «${link.t}» места другой карты`);
          if (link.layer && !(link.layer in (layers[link.m] ?? {}))) bad.push(`${q.ru}: слой ${link.m} ${link.layer}`);
        } else if (link.k === "item" ? !items[link.id] : link.k !== "box" && !book.byId.has(link.id)) bad.push(`${q.ru}: ${link.k} ${"id" in link && link.id}`);
      });
      for (const n of used) if (!links[n]) bad.push(`${q.ru}: нет ссылки ${n}`);
      for (const id of [...(q.need ?? []).map((n) => n[0]), ...cards[q.id].panels.flatMap((p) => p.items ?? []).map((t) => t[0]), ...cards[q.id].unlocks.flatMap((u) => u.u).map((u) => u.i)]) if (!items[id]) bad.push(`${q.ru}: предмет ${id}`);
    }
    expect(bad).toEqual([]);
  });

  it("значок лежит у каждого предмета, которому он обещан", () => {
    for (const [id, item] of Object.entries(items)) expect(existsSync(`${DATA}/icons/${id}.webp`), item.ru).toBe(!!item.icon);
    for (const t of data.traders) if (t.id !== "story") expect(existsSync(`${DATA}/icons/trader-${t.id}.webp`), t.ru).toBe(true);
  });

  it("точки стоят внутри своих карт", () => {
    const bad: string[] = [];
    for (const q of book.quests) {
      for (const p of [...[...q.goals, ...(q.more ?? [])].flatMap((g) => g.places ?? []), ...cards[q.id].links.flatMap((l) => (l.k === "map" ? (l.places ?? []) : []))]) {
        const map = MAPS.find((m) => m.id === p.m);
        if (!map) bad.push(`${q.ru}: ${p.m}`);
        else {
          const [[x0, z0], [x1, z1]] = map.bounds;
          const near = (v: number, a: number, b: number) => v > Math.min(a, b) - 60 && v < Math.max(a, b) + 60;
          if (!near(p.p[0], x0, x1) || !near(p.p[2], z0, z1)) bad.push(`${q.ru}: ${p.m} ${p.p}`);
        }
        expect(p.r === undefined || p.r > 0).toBe(true);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe("дерево", () => {
  // Настоящие ширины букв знает только браузер, здесь с запасом; точная проверка в _claudework/tools/tree.mjs
  const measure = (text: string, font: string) => text.length * Number(/(\d+)px/.exec(font)![1]) * 0.6;
  const labels = { how: "Как пройти?", level: (n: number) => `${n} lvl`, active: "Делаю", done: "Выполнено" };
  const layouts = tree.nodes.map((node) => {
    const q = book.get(node.id);
    return { node, q, layout: layoutNode(node, { name: q.ru, about: node.ru, lines: Infinity, need: q.need ?? [] }, !!q.section, labels, measure) };
  });

  it("у каждого узла есть квест и то, что выше", () => {
    const ids = new Set(tree.nodes.map((n) => n.id));
    const roots = new Set(tree.roots.map(([id]) => id));
    expect(ids.size).toBe(578);
    for (const node of tree.nodes) expect(ids.has(node.p) || roots.has(node.p), node.id).toBe(true);
    for (const { node, q } of layouts) if (!q.section) expect(!!node.k, q.ru).toBe(!!q.kappa);
  });

  it("всё внутри узла помещается по ширине", () => {
    for (const { q, layout } of layouts) for (const zone of layout.zones) expect(zone.x >= 15 && zone.x + zone.w <= W - 15, `${q.ru}: ${zone.part}`).toBe(true);
  });
});

describe("состояния", () => {
  // Первый квест цепочки и тот, что открывается только им
  const next = usual.find((q) => q.prev.length === 1 && q.prev[0][1].join() === "complete" && !q.excl && !book.get(q.prev[0][0]).section && !book.get(q.prev[0][0]).excl && book.get(q.prev[0][0]).prev.every(([id]) => isFree(book.get(id))))!;
  const first = book.get(next.prev[0][0]);

  it("выполнил, и следующий стал доступен", () => {
    expect(stateOf(book, max, first)).toBe("open");
    expect(stateOf(book, max, next)).toBe("locked");
    const p = mark(max, first, "done");
    expect(stateOf(book, p, next)).toBe("open");
    // Уровень и фракция ничего не закрывают
    for (const faction of ["bear", "usec"]) expect(stateOf(book, p, { ...next, level: 70, faction })).toBe("open");
  });

  it("предлагает отметить предыдущие, и после этого квест действительно открыт", () => {
    for (const q of usual) {
      const asked = plan(book, max, q, "active");
      const p = apply(book, max, asked, true);
      expect(p.quests[q.id]).toBe("active");
      const without = apply(book, p, plan(book, p, q, null), false);
      expect(["open", "failed"], `${q.ru} после отметки предыдущих`).toContain(stateOf(book, without, q));
      expect(asked.before.some(([id]) => book.get(id).section)).toBe(false);
      const one = apply(book, max, asked, false).quests;
      expect(Object.keys(one).filter((id) => !book.get(id).section), q.ru).toEqual([q.id]);
    }
  });

  it("раздел лояльности отмечает сам игрок, и он открывает свои квесты", () => {
    const section = [...book.byId.values()].find((q) => q.section && q.l === 2)!;
    const q = usual.find((x) => x.prev.length === 1 && x.prev[0][0] === section.id)!;
    expect(stateOf(book, max, q)).toBe("locked");
    expect(stateOf(book, mark(max, section, "done"), q)).toBe("open");
    expect(mark(max, q, "active", false).quests[section.id]).toBe("done");
  });

  it("предупреждает о взаимоисключающих в обе стороны", () => {
    const [a, b, c] = ["Реагент. Часть 4", "Простое любопытство", "Большой заказчик"].map(quest);
    const p = mark(max, book.get(a.prev[0][0]), "done");
    const asked = plan(book, p, a, "done");
    expect(asked.fails.sort()).toEqual([b.id, c.id].sort());
    expect(plan(book, p, a, "active").fails).toEqual([]);
    const after = apply(book, p, asked, true);
    expect([a, b, c].map((q) => stateOf(book, after, q))).toEqual(["done", "failed", "failed"]);
  });

  it("цель отмечает квест «делаю сейчас», выполненный квест целей не хранит", () => {
    const q = usual.find((x) => x.goals.length > 2 && !x.goals.some((g) => g.opt))!;
    let p = toggleGoal(max, q, q.goals[0]);
    expect(p.quests[q.id]).toBe("active");
    expect(allDone(p, q)).toBe(false);
    for (const g of q.goals.slice(1)) p = toggleGoal(p, q, g);
    expect(allDone(p, q)).toBe(true);
    expect(mark(p, q, "done", false).goals).toEqual({});
  });

  it("счётчик не выходит за свои пределы", () => {
    const q = usual.find((x) => x.need?.some((n) => n[2] > 2))!;
    const i = q.need!.findIndex((n) => n[2] > 2);
    let p = addCount(max, q, i, -1);
    expect(p.counts).toEqual({});
    for (let k = 0; k < q.need![i][2] + 3; k++) p = addCount(p, q, i, 1);
    expect(Object.values(p.counts)).toEqual([q.need![i][2]]);
  });
});

it("места Эпицентра не двоятся: у варианта 21+ часть зон в источнике сдвинута", () => {
  for (const name of ["Needle in a Haystack", "Shady Contractor", "New Paths"]) {
    const q = book.quests.find((x) => x.en.startsWith(name));
    if (!q) continue;
    for (const g of q.goals) expect((g.places ?? []).filter((p) => p.m === "ground-zero" && p.o).length, `${name}: ${g.ru}`).toBeLessThan(2);
  }
});

describe("подсветка карт", () => {
  it("загорается, гаснет по целям и по выполнению", () => {
    const q = usual.find((x) => {
      const maps = new Set(x.goals.flatMap((g) => (g.places ?? []).map((p) => p.m)));
      return maps.size === 2 && !x.more && x.goals.every((g) => !g.places || new Set(g.places.map((p) => p.m)).size === 1);
    })!;
    let p = mark(max, q, "active");
    const [one, two] = [...new Set(q.goals.flatMap((g) => (g.places ?? []).map((x) => x.m)))];
    expect(activeWork(book, p).maps.get(one)).toEqual([q]);
    expect(activeWork(book, p).maps.get(two)).toEqual([q]);
    expect(spotsOf(book, p, one, ["active"]).length).toBeGreaterThan(0);
    for (const g of q.goals.filter((x) => x.maps?.includes(one) || x.places?.some((pl) => pl.m === one))) p = toggleGoal(p, q, g);
    expect(activeWork(book, p).maps.has(one)).toBe(false);
    expect(activeWork(book, p).maps.has(two)).toBe(true);
    expect(spotsOf(book, p, one, ["active"])).toEqual([]);
    p = mark(p, q, "done", false);
    expect(activeWork(book, p).maps.size).toBe(0);
  });

  it("квест без карты идёт в «Любая карта», цели без места в список «без точки»", () => {
    const any = usual.find((q) => q.goals.length && !q.more && q.goals.every((g) => g.any))!;
    const work = activeWork(book, mark(max, any, "active", false));
    expect(work.any).toEqual([any]);
    expect(work.maps.size).toBe(0);
    const bare = usual.find((q) => !q.more && q.goals.some((g) => g.maps?.length === 1 && !g.places))!;
    const goal = bare.goals.find((g) => g.maps?.length === 1 && !g.places)!;
    expect(withoutSpot(mark(max, bare, "active", false), bare, goal.maps![0])).toContain(goal);
  });

  it("глава сюжета подсвечивается так же", () => {
    const chapter = book.quests.find((c) => c.id === "batya")!;
    const p = mark(max, chapter, "active");
    expect(activeWork(book, p).maps.get("customs")).toEqual([chapter]);
    expect(spotsOf(book, p, "customs", ["active"]).every((s) => s.group === "active")).toBe(true);
  });

  it("места обеих фракций на карте", () => {
    const q = usual.find((x) => {
      const sides = new Set(x.goals.flatMap((g) => (g.places ?? []).map((p) => p.fac)));
      return sides.has("usec") && sides.has("bear") && !x.faction;
    })!;
    const map = q.goals.flatMap((g) => g.places ?? []).find((p) => p.fac === "usec")!.m;
    const sides = new Set(spotsOf(book, mark(max, q, "active"), map, ["active"]).flatMap((s) => s.tasks.filter((t) => t.quest === q).map((t) => t.fac)));
    expect([...sides]).toEqual(expect.arrayContaining(["bear", "usec"]));
  });
});

describe("прогресс", () => {
  it("читает свой файл и не верит чужому", () => {
    const p = mark(max, quest("Проба пера"), "done");
    expect(readProgress(JSON.stringify(p), book)).toEqual(p);
    for (const bad of ["", "[]", "{}", "null", "1", '{"quests":5}', "{"]) expect(readProgress(bad, book), bad).toBeNull();
    expect(readProgress('{"v":2,"quests":{"a":"done","b":"взлом"},"level":900,"side":"scav"}', book)).toEqual({ ...EMPTY, quests: { a: "done" } });
  });

  it("отметки 0.3.0 переезжают: квесты, цели, главы, а без пары сохраняются отдельно", () => {
    const moved = book.quests.filter((q) => q.was?.length);
    expect(moved.length).toBeGreaterThan(450);
    const quests = Object.fromEntries(moved.map((q, i) => [q.was![0], (["done", "active", "failed"] as const)[i % 3]]));
    const [gone] = Object.keys(data.gone);
    const goal = moved.find((q) => q.goals.some((g) => /^[0-9a-f]{24}/.test(g.id)))!.goals.find((g) => /^[0-9a-f]{24}/.test(g.id))!;
    const p = readProgress(JSON.stringify({ v: 1, level: 42, side: "usec", quests: { ...quests, [gone]: "done" }, goals: { [goal.id]: true, чужая: true } }), book)!;
    moved.forEach((q, i) => expect(p.quests[q.id], q.ru).toBeDefined());
    for (const q of moved.filter((x) => x.was!.length === 1 && book.was.get(x.was![0])!.length === 1)) expect(p.quests[q.id], q.ru).toBe(quests[q.was![0]]);
    // Уровень и фракция прежних версий больше не нужны
    expect([p.v, "level" in p, "side" in p]).toEqual([2, false, false]);
    expect(p.goals[goal.id]).toBe(true);
    expect(p.old).toEqual({ quests: { [gone]: "done" }, goals: { чужая: true } });
    // Второе чтение уже нового файла ничего не меняет
    expect(readProgress(JSON.stringify(p), book)).toEqual(p);
  });

  it("взятый раньше квест после переноса не оказывается закрытым из-за раздела", () => {
    const q = usual.find((x) => x.was?.length && x.prev.length === 1 && book.get(x.prev[0][0]).section && (book.get(x.prev[0][0]).l ?? 1) > 1)!;
    const p = readProgress(JSON.stringify({ v: 1, level: 60, side: null, quests: { [q.was![0]]: "done" }, goals: {} }), book)!;
    expect(p.quests[q.prev[0][0]]).toBe("done");
  });
});

describe("поиск", () => {
  const index = buildIndex(usual);
  const top = (text: string) => search(index, text)[0]?.ru;
  it("на двух языках, с опечатками и чужой раскладкой", () => {
    expect(top("проба пера")).toBe("Проба пера");
    expect(top("debut")).toBe("Проба пера");
    expect(top("Прба пира")).toBe("Проба пера");
    expect(top("ghj,f gthf")).toBe("Проба пера");
    expect(top("реагент 4")).toBe("Реагент. Часть 4");
    expect(top("chemical part 4")).toBe("Реагент. Часть 4");
    expect(top("колекционер")).toBe("Коллекционер");
    expect(search(index, "ыыыыыы")).toEqual([]);
  });
});
