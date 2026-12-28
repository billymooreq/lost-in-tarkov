// Одна вещь, одна метка: место из карточки предмета или ссылки это та же метка, что в списке видов на карте
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("../src/lib/api", () => ({ getLegend: async () => null, getPlaces: async () => ({}), report: () => {}, signUrl: (s: string) => s }));
import { type Legend, read, type RawPlaces } from "../src/lib/marks.svelte";
import type { CardData } from "../src/lib/quests/book";
import { type Cats, type Find, type LayerPoint, pointsOf, type RawMark } from "../src/lib/quests/finds";
import { lies, Twins } from "../src/lib/twins";

const data = <T,>(name: string): T => JSON.parse(readFileSync(new URL(`../src-tauri/data/${name}.json`, import.meta.url), "utf8"));
const legend = data<Legend>("kinds");
const maps = Object.keys(legend.counts);
const twins = Object.fromEntries(maps.map((m) => [m, new Twins(read(m, data<RawPlaces>(`places/${m}`), legend.names))]));
const { cats, ...rest } = data<Record<string, Find> & { cats: unknown }>("finds");
const finds = Object.entries(rest as Record<string, Find>).filter(([id]) => /^[0-9a-f]{24}$/.test(id));
const layers = data<Record<string, Record<string, LayerPoint[]>>>("layers");
const source = { marks: async (): Promise<RawMark[]> => [], layer: async (m: string, l: string) => layers[m]?.[l] ?? [] };

describe("общие метки", () => {
  it("место предмета, дверь и россыпь: та же метка, что в списке видов", async () => {
    const lost: string[] = [];
    let n = 0;
    for (const [id, find] of finds) for (const m of maps) for (const part of ["spots", "door", "loose"]) for (const g of await pointsOf({ ...find, cats: undefined }, cats as Cats, m, part, source)) {
      if (g.quest) continue;
      n++;
      const twin = twins[m].ofItem(g, id);
      if (!twin) lost.push(`${id} ${m} ${part} ${g.place.p}`);
      else if (part === "door" && (!twin.look.key?.includes(id) || lies(twin.look, twin.cat))) lost.push(`${id} ${m}: не та дверь ${g.place.p}`);
    }
    expect(lost).toEqual([]);
    expect(n).toBeGreaterThan(5000);
  });
  it("ящики из слоёв: та же метка", () => {
    const lost = Object.entries(layers).flatMap(([m, all]) => Object.entries(all).filter(([l]) => l.startsWith("box")).flatMap(([l, points]) => points.filter((p) => !twins[m]?.ofBox(p)).map((p) => `${m} ${l} ${p}`)));
    expect(lost).toEqual([]);
  });
  it("дверь, рычаг и лут из ссылки квеста: та же метка", () => {
    const lost: string[] = [];
    for (const [slug, card] of Object.entries(data<Record<string, CardData>>("cards"))) for (const link of card.links) for (const p of ("places" in link && link.places) || []) {
      // Место ключа без своей метки рисуем обычным ключом
      if (p.look && !(/key/.test(p.look.s) && !p.look.key) && p.look.s !== "key" && !twins[p.m].ofLink(p)) lost.push(`${slug}: ${link.t} ${p.look.s} ${p.p}`);
    }
    expect(lost).toEqual([]);
  });
  it("дверь в кабинет Круглова", async () => {
    const id = "5c1d0f4986f7744bb01837fa";
    const doors = await pointsOf(rest[id] as Find, cats as Cats, "the-lab", "door", source);
    const door = doors.find((d) => d.t === "Дверь в кабинет Круглова")!;
    expect(twins["the-lab"].ofItem(door, id)).toMatchObject({ cat: "s57", look: { s: "door-with-electronic-lock", key: [id], extra: { ru: "Дверь в кабинет Круглова" } } });
  });
});
