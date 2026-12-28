import { expect, it } from "vitest";
import { readSettings } from "../src/lib/settings";

it("карта поверх игры по умолчанию плотная, выбор игрока остаётся", () => {
  expect(readSettings(null).seeMap).toBe(100);
  // 0.10.0 записывала 55 сама
  expect(readSettings(JSON.stringify({ seeMap: 55, seeApp: 60 }))).toMatchObject({ seeMap: 100, seeApp: 60 });
  expect(readSettings(JSON.stringify({ seeMap: 40 })).seeMap).toBe(40);
  // С 0.10.1 это 55 выбрал игрок
  expect(readSettings(JSON.stringify({ seeMap: 55, form: 1 })).seeMap).toBe(55);
});
