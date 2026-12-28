import { describe, expect, it } from "vitest";
import { activeOf, add, close, firstStrip, HOME, move, newTab, openedQuest, read, readView, reopen, type Strip, write } from "../src/lib/tabs";
import { MAPS } from "./maps";

const maps = new Set(MAPS.map((m) => m.id));
const quest = (id: string) => newTab({ ...HOME, screen: "quests", quest: id });
const names = (s: Strip) => s.tabs.map((t) => t.view.quest ?? t.view.screen).join(" ");
const many = (...ids: string[]) => ids.reduce((s, id) => add(s, quest(id), true), firstStrip());

describe("вкладки", () => {
  it("новые встают за текущей в том порядке, в каком их открыли", () => {
    let s = many("a", "b");
    s = { ...s, active: s.tabs[0].id };
    const group = new Set<number>();
    for (const id of ["x", "y", "z"]) {
      const tab = quest(id);
      s = add(s, tab, false, group);
      group.add(tab.id);
    }
    expect(names(s)).toBe("maps x y z a b");
    expect(activeOf(s).view.screen).toBe("maps");
    expect(openedQuest(s, "y")).toBe(s.tabs[2]);
    // Вкладка предмета поверх того же квеста не считается открытым квестом
    const item = newTab({ ...HOME, screen: "quests", quest: "w", overlay: { item: "1" } });
    expect(openedQuest(add(s, item, false), "w")).toBeUndefined();
  });

  it("закрыли текущую: открывается соседняя, закрыли последнюю: карта", () => {
    let s = many("a", "b", "c");
    s = { ...s, active: s.tabs[2].id };
    s = close(s, [s.active]);
    expect(activeOf(s).view.quest).toBe("c");
    s = close(s, [s.active]);
    expect(activeOf(s).view.quest).toBe("a");
    s = close(s, s.tabs.map((t) => t.id));
    expect(names(s)).toBe("maps");
    expect(s.closed).toHaveLength(4);
    s = reopen(s);
    expect(activeOf(s).view.quest).toBe("a");
    s = reopen(s);
    expect(activeOf(s).view.screen).toBe("maps");
  });

  it("возвращается на своё место", () => {
    let s = many("a", "b", "c");
    s = close(s, [s.tabs[2].id]);
    expect(names(s)).toBe("maps a c");
    expect(names(reopen(s))).toBe("maps a b c");
  });

  it("переставляется", () => {
    const s = many("a", "b", "c");
    expect(names(move(s, s.tabs[3].id, 0))).toBe("c maps a b");
    expect(names(move(s, s.tabs[0].id, 2))).toBe("a b maps c");
    expect(move(s, s.tabs[1].id, 1)).toBe(s);
  });

  it("после перезапуска всё на месте", () => {
    let s = many("a", "b");
    const at = { map: "customs", floor: 1, camera: [2, 3, 4] as [number, number, number], picked: "x" };
    s = { ...s, active: s.tabs[1].id, tabs: s.tabs.map((t, i) => (i ? t : { ...t, view: { ...t.view, map: "customs", at, scroll: 120 }, past: Array(30).fill(HOME) })) };
    s = close(s, [s.tabs[2].id]);
    const back = read(write(s), maps)!;
    expect(names(back)).toBe("maps a");
    expect(activeOf(back).view.quest).toBe("a");
    expect(back.tabs[0].view).toEqual(s.tabs[0].view);
    expect(back.tabs[0].past).toHaveLength(10);
    expect(back.closed.map((c) => c.tab.view.quest)).toEqual(["b"]);
    expect(write(back)).toBe(write(read(write(back), maps)!));
  });

  it("испорченный файл не мешает: берём, что уцелело", () => {
    for (const bad of [null, "", "{", "[]", "null", '{"v":2}', '{"v":1}', '{"v":1,"tabs":[{}]}', '{"v":1,"tabs":7,"active":"x"}']) expect(read(bad, maps), String(bad)).toBeNull();
    const s = read(JSON.stringify({ v: 1, active: 9, tabs: [null, { view: { screen: "maps", map: "no-such" } }, { view: { screen: "quests", tab: 5, scroll: "x", at: { map: 3 }, filter: 1, request: { map: "customs", places: [1, { m: "customs", p: [1, null, 3], top: 0, bottom: 0 }] } } }] }), maps)!;
    expect(s.tabs).toHaveLength(1);
    expect(activeOf(s).view).toMatchObject({ screen: "quests", tab: "tree", scroll: 0, at: null, request: { map: "customs", quest: null } });
    expect(activeOf(s).view.request!.places).toHaveLength(1);
    expect(readView(HOME, maps)).toEqual(HOME);
  });
});
