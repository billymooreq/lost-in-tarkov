import { describe, expect, it } from "vitest";
import { chordOf, isPressed, labelOf } from "../src/lib/raid/hotkeys";
import { add, firstStrip, HOME, mapPage, newTab, putMapPage, read, write } from "../src/lib/tabs";
import { MAPS } from "./maps";

const press = (code: string, held = "") => ({ code, ctrlKey: held.includes("c"), altKey: held.includes("a"), shiftKey: held.includes("s"), metaKey: held.includes("w") });

describe("клавиши режима рейда", () => {
  it("записываются по месту на клавиатуре и подписаны понятно", () => {
    expect(chordOf(press("KeyM"))).toBe("KeyM");
    expect(chordOf(press("Comma", "ca"))).toBe("Ctrl+Alt+Comma");
    expect([labelOf("Comma"), labelOf("Ctrl+Alt+KeyM"), labelOf("Numpad5")]).toEqual(["<", "Ctrl + Alt + M", "Num 5"]);
    for (const code of ["Escape", "Tab", "Enter", "PageUp", "ControlLeft", "", "F11", "MetaLeft"]) expect(chordOf(press(code)), code).toBeNull();
    expect(chordOf(press("KeyM", "w"))).toBeNull();
  });
  it("в поле ввода буква печатается, вне поля работает и с Shift, и с Ctrl", () => {
    expect(isPressed("KeyM", press("KeyM"), true)).toBe(false);
    for (const held of ["", "s", "c", "cs"]) expect(isPressed("KeyM", press("KeyM", held), false), held).toBe(true);
    expect(isPressed("KeyM", press("KeyM", "a"), false)).toBe(false);
    // Ctrl+K это поиск, даже если клавишей выбрали K
    expect(isPressed("KeyK", press("KeyK", "c"), false)).toBe(false);
    expect(isPressed("Ctrl+KeyM", press("KeyM", "c"), true)).toBe(true);
    expect(isPressed("Ctrl+KeyM", press("KeyM"), false)).toBe(false);
  });
});

describe("карта поверх игры та же, что в программе", () => {
  const at = { x: 5, y: 7, zoom: 2, floor: null };
  it("берётся вкладка, где карту видели последней, и туда же возвращается сделанное", () => {
    let strip = firstStrip({ ...HOME, map: "woods" });
    const map = strip.active;
    strip = add({ ...strip, seen: map }, newTab({ ...HOME, screen: "quests", quest: "a", map: "shoreline" }), true);
    const page = mapPage(strip, "customs");
    expect([page.id, page.view.map, page.view.screen]).toEqual([map, "woods", "maps"]);
    const next = putMapPage(strip, page.id, { ...page.view, map: "factory", at: at as never });
    expect(next.tabs[0].view.map).toBe("factory");
    expect(next.tabs[0].view.at).toEqual(at);
    expect(next.tabs[1]).toBe(strip.tabs[1]);
    expect(next.active).toBe(strip.active);
  });
  it("карту ещё не выбирали: берётся первая из просьбы, помнится и после перезапуска", () => {
    const strip = firstStrip();
    expect(mapPage(strip, "customs").view.map).toBe("customs");
    const ids = new Set(MAPS.map((m) => m.id));
    const two = add(strip, newTab({ ...HOME, screen: "quests", quest: "a" }), true);
    const again = read(write({ ...two, seen: two.tabs[0].id }), ids)!;
    expect(again.seen).toBe(again.tabs[0].id);
  });
});
