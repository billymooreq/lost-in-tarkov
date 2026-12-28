// Сверка с настоящей страницей tarkov.dev. Файл tarkov-dev.positions.json снят из её DOM:
// доли ширины и высоты подложки, на которых стоят маркеры (для тайлов: доли плоскости).
// Обновить: node _claudework/tools/golden.mjs, затем make-fixture.mjs
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { fitInside, project, projectBounds } from "../src/lib/geo";
import { DATA, MAPS } from "./maps";
import golden from "./tarkov-dev.positions.json";

type Row = { name: string; kind: string; pos: [number, number]; at: [number, number] };
const positions = golden as unknown as Record<string, Row[]>;

it.each(MAPS.map((m) => [m.id, m] as const))("%s: маркеры там же, где на tarkov.dev", (_, map) => {
  const rows = positions[map.id];
  expect(rows).toBeDefined();
  let frame = { x: 0, y: 0, w: 256, h: 256 };
  // Наши рисунки снаружи совпадают с границами карты, а страница рисует их плитками
  if (map.svgUrl) {
    const svg = readFileSync(`${DATA}/svg/${map.svgFile}`, "utf8");
    const [, , w, h] = svg.match(/viewBox="([^"]+)"/)![1].split(" ").map(Number);
    frame = fitInside(projectBounds(map, map.svgBounds ?? map.bounds), w, h);
  } else {
    frame.w = frame.h = map.tileSize;
  }
  for (const row of rows) {
    const p = project(map, row.pos[0], row.pos[1]);
    const error = Math.hypot((p.x - frame.x) / frame.w - row.at[0], (p.y - frame.y) / frame.h - row.at[1]);
    // Leaflet округляет положение до целого пикселя, это до 0.3% ширины карты
    expect(error, `${row.name} (${row.kind})`).toBeLessThan(0.004);
  }
});
