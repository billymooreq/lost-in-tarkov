import { describe, expect, it } from "vitest";
import { fitInside, project, projectBounds, union, unproject } from "../src/lib/geo";
import { MAPS } from "./maps";

const map = (id: string) => MAPS.find((m) => m.id === id)!;
const near = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 6);
  expect(p.y).toBeCloseTo(y, 6);
};

describe("координаты", () => {
  const t = (rotation: number) => ({ rotation, transform: [2, 10, 3, 20] as [number, number, number, number] });

  // Посчитано руками по формулам tarkov-dev: поворот, затем x*2+10 и z*(-3)+20
  it("без поворота", () => near(project(t(0), 5, 7), 20, -1));
  it("поворот 90", () => near(project(t(90), 5, 7), -4, 5));
  it("поворот 180", () => near(project(t(180), 5, 7), 0, 41));
  it("поворот 270", () => near(project(t(270), 5, 7), 24, 35));

  it("обратное преобразование возвращает исходную точку на всех картах", () => {
    for (const m of MAPS) {
      const [x, z] = unproject(m, project(m, 123.4, -56.7));
      expect(x).toBeCloseTo(123.4, 6);
      expect(z).toBeCloseTo(-56.7, 6);
    }
  });

  it("границы карты дают прямоугольник положительного размера, точка внутри остаётся внутри", () => {
    for (const m of MAPS) {
      const rect = projectBounds(m, m.bounds);
      expect(rect.w).toBeGreaterThan(0);
      expect(rect.h).toBeGreaterThan(0);
      const [[x0, z0], [x1, z1]] = m.bounds;
      const p = project(m, x0 + (x1 - x0) * 0.3, z0 + (z1 - z0) * 0.8);
      expect(p.x).toBeGreaterThan(rect.x);
      expect(p.x).toBeLessThan(rect.x + rect.w);
      expect(p.y).toBeGreaterThan(rect.y);
      expect(p.y).toBeLessThan(rect.y + rect.h);
    }
  });

  it("Таможня не отражена: общага правее и ниже ЗБ-1011", () => {
    const dorms = project(map("customs"), 200, 150);
    const zb1011 = project(map("customs"), 621.5, -126.48);
    expect(dorms.x).toBeGreaterThan(zb1011.x);
    expect(dorms.y).toBeGreaterThan(zb1011.y);
  });
});

describe("наложение SVG", () => {
  it("сохраняет пропорции и центрирует", () => {
    expect(fitInside({ x: 0, y: 0, w: 200, h: 100 }, 50, 50)).toEqual({ x: 50, y: 0, w: 100, h: 100 });
    expect(fitInside({ x: 10, y: 20, w: 100, h: 200 }, 50, 50)).toEqual({ x: 10, y: 70, w: 100, h: 100 });
  });
  it("область вписывания включает маркеры за краем карты", () => {
    expect(union({ x: 0, y: 0, w: 10, h: 10 }, [{ x: -5, y: 12 }])).toEqual({ x: -5, y: 0, w: 15, h: 12 });
  });
});
