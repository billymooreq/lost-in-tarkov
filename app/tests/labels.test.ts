import { expect, it } from "vitest";
import { layout } from "../src/lib/labels";

const item = (x: number, y: number, name = "Выход") => ({ x, y, name, labelWidth: 50 });

it("одиночный значок стоит точно в своей точке", () => {
  expect(layout([item(100, 100)], 26, 18)[0]).toMatchObject({ dx: 0, dy: 0 });
});

it("совпавшие значки встают рядом, подпись общая", () => {
  const [a, b] = layout([item(100, 100), item(101, 100)], 26, 18);
  expect(101 + b.dx - (100 + a.dx)).toBeGreaterThanOrEqual(26);
  expect([a.label, b.label].filter(Boolean)).toHaveLength(1);
});

it("подписи не накладываются друг на друга", () => {
  const items = Array.from({ length: 30 }, (_, i) => item((i % 6) * 45, Math.floor(i / 6) * 40, `n${i}`));
  const slots = layout(items, 26, 18);
  const boxes = slots.flatMap((s, i) =>
    s.label ? [{ x: items[i].x + s.label.x, y: items[i].y + s.label.y }] : [],
  );
  expect(boxes.length).toBeGreaterThan(5);
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b) => {
      expect(Math.abs(a.x - b.x) >= 50 || Math.abs(a.y - b.y) >= 18).toBe(true);
    }),
  );
});

it("у соседних разных выходов каждая подпись стоит со стороны своего значка", () => {
  const [a, b] = layout([item(100, 100, "Левый"), item(102, 100, "Правый")], 26, 18);
  expect(a.label!.x + 50).toBeLessThan(a.dx);
  expect(b.label!.x).toBeGreaterThan(b.dx);
});

it("подпись у края окна разворачивается внутрь", () => {
  const [slot] = layout([item(190, 50)], 26, 18, { x0: 0, y0: 0, x1: 200, y1: 100 });
  expect(190 + slot.label!.x + 50).toBeLessThanOrEqual(200);
});

it("маркеры без подписи не сдвигаются", () => {
  const plain = { ...item(100, 100, ""), labelWidth: 0 };
  expect(layout([plain, { ...plain }], 26, 18).every((s) => !s.dx && !s.dy && !s.label)).toBe(true);
});
