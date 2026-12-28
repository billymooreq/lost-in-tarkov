// Лут, ящики, двери и рычаги: ни одной точки мимо рисунка, ни одного повтора, у каждой свой рисунок и понятная карточка.
import { existsSync } from "node:fs";
// @ts-ignore проверка рисунка общая со сборкой данных
import { drawnOn } from "../scripts/lib/drawn.mjs";
import { describe, expect, it } from "vitest";
import { type Legend, type RawPlaces, read as spotsFrom } from "../src/lib/marks.svelte";
import type { CardData, Item } from "../src/lib/quests/book";
import { readSettings } from "../src/lib/settings";
import { MAPS, read } from "./maps";

const legend = read("kinds.json") as Legend;
const items = read("items.json") as Record<string, Item>;
const cards = read("cards.json") as Record<string, CardData>;
const compact = read("compact.json") as { maps: Record<string, { extracts: { name: { ru: string } }[] }> };
const maps = Object.keys(legend.counts);
const places = Object.fromEntries(maps.map((m) => [m, spotsFrom(m, read(`places/${m}.json`) as RawPlaces, legend.names)]));
const all = maps.flatMap((m) => Object.entries(places[m]).flatMap(([kind, list]) => list.map((s) => ({ m, kind, ...s }))));
const rows = legend.sections.flatMap((s) => s.kinds);
const flat = (a: (number | null)[], b: (number | null)[]) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
const where = (x: (typeof all)[number]) => `${x.m} ${x.look.ru} ${x.place.p}`;

describe("виды на карте", () => {
  it("список полон: у вида есть название, рисунок и верное число", () => {
    expect(maps.length).toBe(13);
    expect(all.length).toBeGreaterThan(11_000);
    for (const k of rows) expect(k.ru && k.en && legend.signs[k.sign], k.id).toBeTruthy();
    expect(new Set(rows.map((k) => k.id)).size).toBe(rows.length);
    for (const m of maps) expect(Object.fromEntries(Object.entries(places[m]).map(([k, l]) => [k, l.length]).filter(([, n]) => n))).toEqual(legend.counts[m]);
    for (const x of all) expect(rows.some((k) => k.id === x.kind), x.kind).toBe(true);
  });

  it("у каждой точки есть рисунок и название на двух языках", () => {
    expect([...new Set(all.filter((x) => !legend.signs[x.look.s]).map((x) => x.look.s))]).toEqual([]);
    for (const name of Object.keys(legend.signs)) expect(existsSync(new URL(`../src-tauri/data/signs/${name}.webp`, import.meta.url)), name).toBe(true);
    expect(all.filter((x) => !x.look.ru || !x.look.en || /[а-яё]/i.test(x.look.en)).map(where)).toEqual([]);
  });

  it("точки на рисунке карты", async () => {
    const bad: string[] = [];
    await Promise.all(MAPS.map(async (m) => {
      if (!places[m.id]) return;
      const drawn = await drawnOn(m.id);
      for (const x of all) if (x.m === m.id && !drawn.at(x.place.p[0], x.place.p[2])) bad.push(where(x));
    }));
    expect(bad).toEqual([]);
  }, 60_000);

  it("одна вещь не отмечена дважды", () => {
    const bad: string[] = [];
    for (const m of maps) for (const list of Object.values(places[m])) for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
      const [a, b] = [list[i], list[j]];
      if (a.cat === b.cat && a.look.t === b.look.t && String(a.look.key) === String(b.look.key) && flat(a.place.p, b.place.p) < 0.3 && (a.place.p[1] === null || b.place.p[1] === null || Math.abs(a.place.p[1] - b.place.p[1]) < 1)) bad.push(`${m} ${a.look.ru} ${a.place.p}`);
    }
    expect(bad).toEqual([]);
  });

  it("у двери назван ключ, у ключа и двери есть карточка предмета", () => {
    const doors = all.filter((x) => x.cat === "s5" || x.cat === "s57");
    expect(doors.length).toBeGreaterThan(220);
    // Ключа от Арсенала Терминала среди предметов нет: на метке сказано, где он лежит
    expect(doors.filter((x) => !x.look.key && !x.look.t).map(where)).toEqual([]);
    expect(doors.filter((x) => !x.look.key).length).toBeLessThan(2);
    for (const x of all) for (const id of x.look.key ?? []) expect(items[id]?.ru, where(x)).toBeTruthy();
  });

  it("у рычага написано, что он включает, а названный выход есть на этой карте", () => {
    const levers = all.filter((x) => x.cat === "s65");
    expect(levers.length).toBeGreaterThan(20);
    for (const x of levers) expect(x.look.extra?.ru && x.look.extra.en, where(x)).toBeTruthy();
    for (const x of all) if (x.look.extra?.exit) expect(compact.maps[x.m].extracts.map((e) => e.name.ru), where(x)).toContain(x.look.extra.exit.ru);
  });

  it("слова метки не повторяют её название, а чужих адресов в них нет", () => {
    expect(all.filter((x) => x.look.t && (x.look.t === x.look.ru || /https?:|www\.|\.(ru|help|com|dev)\b/i.test(x.look.t))).map(where)).toEqual([]);
  });

  it("место из ссылки никогда не остаётся без значка и слов", () => {
    let look = 0;
    for (const [id, card] of Object.entries(cards)) for (const link of card.links) {
      if (link.k !== "map" || !link.places) continue;
      expect(link.t.trim(), id).not.toBe("");
      for (const p of link.places) {
        expect(p).not.toHaveProperty("mark");
        if (!p.look) continue;
        look++;
        expect(legend.signs[p.look.s], `${id}: ${link.t}`).toBeTruthy();
        expect(p.look.ru && p.look.en, `${id}: ${link.t}`).toBeTruthy();
      }
    }
    expect(look).toBeGreaterThan(300);
  });

  it("по умолчанию всё выключено, старые настройки читаются", () => {
    vi_navigator();
    expect(readSettings(null).kinds).toEqual([]);
    expect(readSettings('{"hidden":["scav"]}')).toMatchObject({ hidden: ["scav"], kinds: [], kindsOff: false });
  });
});
const vi_navigator = () => ((globalThis as { navigator?: unknown }).navigator ??= { language: "ru" });
