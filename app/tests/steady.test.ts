import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Steady } from "../src/lib/steady";

describe("этаж по наведению: курсор остановился или пролетел", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const make = () => {
    const said: (string | null)[] = [];
    return { said, steady: new Steady((id) => said.push(id)) };
  };

  it("остановился: сказали один раз, ушёл: сказали один раз", () => {
    const { said, steady } = make();
    steady.over("a", 0, 0);
    vi.advanceTimersByTime(59);
    expect(said).toEqual([]);
    vi.advanceTimersByTime(1);
    for (let i = 0; i < 20; i++) steady.over("a", i, 0), vi.advanceTimersByTime(20);
    expect(said).toEqual(["a"]);
    for (let i = 0; i < 20; i++) steady.over(null, 40 + i, 0), vi.advanceTimersByTime(20);
    expect(said).toEqual(["a", null]);
  });

  it("быстрый пролёт через сотню точек: ни слова", () => {
    const { said, steady } = make();
    for (let i = 0; i < 400; i++) steady.over(i % 3 ? `p${i >> 2}` : null, i * 12, 0), vi.advanceTimersByTime(8);
    steady.over(null, 9999, 0);
    vi.advanceTimersByTime(500);
    expect(said).toEqual([]);
  });

  it("с показанной точки улетели через другие: прежняя забыта вовремя, новые не мелькают", () => {
    const { said, steady } = make();
    steady.over("a", 0, 0);
    vi.advanceTimersByTime(60);
    for (let i = 1; i < 50; i++) steady.over(`p${i}`, i * 12, 0), vi.advanceTimersByTime(8);
    expect(said).toEqual(["a", null]);
  });

  it("на соседнюю точку переходим без возврата к выбранному этажу", () => {
    const { said, steady } = make();
    steady.over("a", 0, 0);
    vi.advanceTimersByTime(60);
    steady.over("b", 20, 0);
    vi.advanceTimersByTime(500);
    expect(said).toEqual(["a", "b"]);
  });

  it("карту двигают: показанное остаётся, новое не появляется", () => {
    const { said, steady } = make();
    steady.over("a", 0, 0);
    vi.advanceTimersByTime(60);
    steady.over(null, 30, 0);
    steady.hold();
    steady.over("b", 60, 0);
    vi.advanceTimersByTime(500);
    expect(said).toEqual(["a"]);
    steady.release();
    steady.over("b", 60, 0);
    vi.advanceTimersByTime(60);
    expect(said).toEqual(["a", "b"]);
  });

  it("нажали на точку и увели курсор: свой этаж вернулся", () => {
    const { said, steady } = make();
    steady.over("a", 0, 0);
    vi.advanceTimersByTime(60);
    steady.hold();
    steady.release();
    steady.over("a", 0, 0);
    vi.advanceTimersByTime(500);
    expect(said).toEqual(["a"]);
    steady.over(null, 80, 0);
    vi.advanceTimersByTime(90);
    expect(said).toEqual(["a", null]);
  });

  it("карты больше нет: молчим", () => {
    const { said, steady } = make();
    steady.over("a", 0, 0);
    steady.forget();
    vi.advanceTimersByTime(500);
    expect(said).toEqual([]);
  });
});
