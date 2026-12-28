// Метки квестов и находок: ни одной мимо рисунка, ни одного повтора, пояснения и общие места отдельно.
// @ts-ignore проверка рисунка общая со сборкой данных
import { drawnOn } from "../scripts/lib/drawn.mjs";
import { beforeAll, describe, expect, it } from "vitest";
import { Book, type CardData, type Place, type QuestData } from "../src/lib/quests/book";
import { type Cats, type Find, mapsOf, pointsOf, type RawMark, type Spot } from "../src/lib/quests/finds";
import { placeFloors } from "../src/lib/places";
import { MAPS, read } from "./maps";

const book = new Book(read("quests.json") as QuestData);
const cards = read("cards.json") as Record<string, CardData>;
const { cats, ...finds } = read("finds.json") as Record<string, Find> & { cats: Cats };
const layers = read("layers.json") as Record<string, Record<string, [number, number, number][]>>;
const marks = (read("marks.json") as { maps: Record<string, Record<string, RawMark[]>> }).maps;
const edges = read("edges.json") as { map: string; kind: string; name: string; to: [number, number] }[];
const compact = read("compact.json") as { maps: Record<string, { extracts: { name: { en: string }; faction: string; pos: number[] }[]; transits: { target: string | null; pos: number[] }[] }> };
const drawn: Record<string, { at: (x: number, z: number) => boolean }> = {};
beforeAll(async () => {
  await Promise.all(MAPS.map(async (m) => (drawn[m.id] = await drawnOn(m.id))));
}, 60_000);

const flat = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const goals = book.quests.flatMap((q) => [...q.goals, ...(q.more ?? [])].map((g) => ({ q, g })));
const hunts = Object.entries(finds).flatMap(([id, f]) => (f.hunt ?? []).map((h) => ({ id, h })));
const outside = (m: string, p: (number | null)[]) => !!drawn[m] && !drawn[m].at(p[0]!, p[2]!);

describe("рисунок карты", () => {
  it("места квестов на рисунке, а кто за ним, тот стоит на краю и помечен", () => {
    const places = [...goals.flatMap(({ q, g }) => (g.places ?? []).map((p) => ({ p, what: `${q.ru}: ${g.ru}` }))), ...Object.entries(cards).flatMap(([id, c]) => c.links.flatMap((l) => (l.k === "map" ? (l.places ?? []).map((p) => ({ p, what: `${id}: ссылка ${l.t}` })) : [])))];
    expect(places.length).toBeGreaterThan(1500);
    expect(places.filter(({ p }) => outside(p.m, p.p)).map(({ p, what }) => `${what} ${p.m} ${p.p}`)).toEqual([]);
  });
  it("места предметов и точки игры на рисунке", () => {
    const bad: string[] = [];
    for (const [id, f] of Object.entries(finds)) {
      for (const s of [...(f.spots ?? []), ...(f.doors ?? []), ...(f.hunt ?? []).flatMap((h) => [...(h.find ?? []), ...(h.put ?? []), ...(h.info ?? [])])]) if (outside(s.m, s.p)) bad.push(`${id} ${s.m} ${s.p}`);
      for (const [m, list] of Object.entries(f.loose ?? {})) for (const p of list) if (outside(m, p)) bad.push(`${id} россыпь ${m} ${p}`);
    }
    for (const [m, kinds] of Object.entries(layers)) for (const [k, list] of Object.entries(kinds)) for (const p of list) if (outside(m, p)) bad.push(`${k} ${m} ${p}`);
    for (const [m, kinds] of Object.entries(marks)) for (const [k, list] of Object.entries(kinds).filter(([k]) => cats[k])) for (const [n, x, y, z] of list) if (x !== null && outside(m, [x, y, z])) bad.push(`метка ${n} ${k} ${m}`);
    expect(bad).toEqual([]);
  });
  it("выходы и переходы за рисунком стоят на его краю", () => {
    const at = (m: string, kind: string, name: string) => edges.find((e) => e.map === m && e.kind === kind && e.name === name);
    let checked = 0;
    for (const { id } of MAPS) {
      for (const e of compact.maps[id].extracts) if (outside(id, e.pos)) expect(at(id, "extract", `${e.faction}|${e.name.en}`), `${id} ${e.name.en}`).toBeTruthy();
      for (const e of compact.maps[id].transits) if (outside(id, e.pos)) expect(at(id, "transit", e.target ?? ""), `${id} ${e.target}`).toBeTruthy();
      checked++;
    }
    expect(checked).toBe(13);
    for (const e of edges) expect(outside(e.map, [e.to[0], 0, e.to[1]]), `${e.map} ${e.name}`).toBe(false);
  });
});

describe("повторы", () => {
  /** Выше этого уже другой этаж, как в сборке, с поправкой на округление координат */
  const STOREY = 2.45;
  const level = (a: Place, b: Place) => a.p[1] === null || b.p[1] === null || Math.abs(a.p[1] - b.p[1]) < STOREY;
  const floors = (p: Place) => placeFloors(MAPS.find((m) => m.id === p.m)!, p).join();
  it("у одной цели нет двух точек ближе 2 м на одном этаже", () => {
    const bad = goals.flatMap(({ q, g }) => (g.places ?? []).flatMap((a, i) => (g.places ?? []).slice(i + 1).filter((b) => a.m === b.m && a.fac === b.fac && flat(a.p as number[], b.p as number[]) < 2 && level(a, b) && floors(a) === floors(b)).map((b) => `${q.id}: ${g.ru} ${a.p} и ${b.p}`)));
    expect(bad).toEqual([]);
  });
  it("у предмета нет двух мест и двух точек россыпи ближе 2 м на одном этаже", () => {
    const bad: string[] = [];
    const twins = (what: string, list: { m: string; p: (number | null)[]; ph?: unknown[]; a?: 1 }[]) =>
      list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
        if (a.m !== b.m || flat(a.p as number[], b.p as number[]) >= 2 || (a.p[1] !== null && b.p[1] !== null && Math.abs(a.p[1] - b.p[1]) >= STOREY)) return;
        // Примерное место со своим снимком: это другое место, где именно, неизвестно
        if ((a.a || b.a) && a.ph && b.ph) return;
        bad.push(`${what} ${a.m} ${a.p} и ${b.p}`);
      }));
    for (const [id, f] of Object.entries(finds)) {
      for (const h of f.hunt ?? []) twins(`${id} находка`, h.find ?? []);
      twins(`${id} место`, f.spots ?? []);
      for (const [m, list] of Object.entries(f.loose ?? {})) twins(`${id} россыпь`, list.map((p) => ({ m, p })));
    }
    expect(bad).toEqual([]);
  });
});

describe("что лежит, а что только объясняет", () => {
  const from = { marks: async (m: string, c: string) => marks[m]?.[c] ?? [], layer: async (m: string, l: string) => layers[m]?.[l] ?? [] };
  const key = (s: Spot | Place) => `${s.m} ${s.p}`;
  it("пояснения не среди мест, у каждого есть слова на двух языках", () => {
    const info = hunts.flatMap(({ id, h }) => (h.info ?? []).map((s) => ({ id, h, s })));
    expect(info.length).toBeGreaterThan(0);
    for (const { id, h, s } of info) {
      expect(s.t && s.en, `${id} ${key(s)}`).toBeTruthy();
      expect([...(h.find ?? []), ...(h.put ?? [])].map(key), id).not.toContain(key(s));
    }
  });
  it("«Показать на карте»: пояснений нет, их показывает только своя кнопка", async () => {
    let checked = 0;
    for (const [id, f] of Object.entries(finds)) {
      const info = (f.hunt ?? []).flatMap((h) => h.info ?? []);
      if (!info.length) continue;
      checked++;
      for (const [m, n] of mapsOf(f)) {
        const points = await pointsOf(f, cats, m, "own", from);
        expect(points.length, `${id} ${m}`).toBe(n);
        expect(points.filter((p) => p.info), `${id} ${m}`).toEqual([]);
      }
      for (const m of new Set(info.map((s) => s.m))) expect((await pointsOf(f, cats, m, "info", from)).length, `${id} ${m}`).toBe(info.filter((s) => s.m === m).length);
    }
    expect(checked).toBeGreaterThan(0);
  });
});

// Лишнего на карте нет: ящики и россыпь стоят только там, где есть метка базы
const RAW = read("marks.json") as { cats: Record<string, { g: string; box?: string }>; maps: Record<string, Record<string, [number, number | null, number | null, number | null, number][]>> };
const markedAt = (map: string, test: (c: { g: string; box?: string }) => boolean) =>
  Object.entries(RAW.maps[map] ?? {}).filter(([c]) => test(RAW.cats[c])).flatMap(([, list]) => list.filter((m) => m[1] !== null).map((m) => ({ p: m.slice(1, 4) as number[], trust: m[4] })));

it("каждый ящик стоит на метке, и ни одна метка ящика не потеряна", () => {
  const bad: string[] = [];
  for (const [map, kinds] of Object.entries(layers)) for (const [key, list] of Object.entries(kinds)) {
    if (!key.startsWith("box:")) continue;
    const marks = markedAt(map, (c) => !!c.box && key.slice(4).split(",").includes(c.box));
    for (const p of list) if (!marks.some((m) => flat(m.p, p) < 0.2)) bad.push(`${map} ${key} ${p}: нет метки`);
    for (const m of marks) if (!list.some((p) => flat(p as number[], m.p) < 1.1)) bad.push(`${map} ${key} ${m.p}: метка потеряна`);
  }
  expect(bad).toEqual([]);
});

it("россыпь стоит ровно на метках лута тех видов, где бывает эта вещь", () => {
  const near = new Map<string, boolean>();
  const bad: string[] = [];
  for (const [id, f] of Object.entries(finds)) for (const [map, list] of Object.entries(f.loose ?? {})) for (const p of list) {
    const key = `${map} ${p}`;
    if (!near.has(key)) near.set(key, markedAt(map, (c) => ["Лут", "Боевой пропуск", "Прочее"].includes(c.g)).some((m) => flat(m.p, p as number[]) < 1.1));
    if (!near.get(key)) bad.push(`${id} ${key}`);
  }
  expect(bad).toEqual([]);
});
