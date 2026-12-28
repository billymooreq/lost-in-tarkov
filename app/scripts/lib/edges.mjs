// Выходы и переходы, которые в игре есть, а на рисунке карты нет: ставим их на ближайший край рисунка.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drawnOn, MAPS } from "./drawn.mjs";
import { DATA } from "./paths.mjs";

const json = (name) => JSON.parse(readFileSync(join(DATA, `${name}.json`), "utf8"));
const round = (n) => Math.round(n * 10) / 10;
export const drawn = Object.fromEntries(await Promise.all(Object.keys(MAPS).map(async (m) => [m, await drawnOn(m)])));

/** Отступаем от края внутрь, чтобы значок не свисал */
const INSIDE = 2;
const FAR = 60;
export function toEdge(map, x, z) {
  const hit = drawn[map].nearest(x, z, FAR);
  if (!hit) return null;
  const [a, b, d] = hit;
  if (!d) return [round(x), round(z)];
  const [i, j] = [a + ((a - x) / d) * INSIDE, b + ((b - z) / d) * INSIDE];
  return (drawn[map].at(i, j) ? [i, j] : [a, b]).map(round);
}

/** [{ map, kind, name, from: [x, z], to: [x, z] }]: name это английское имя выхода и фракция или карта, куда ведёт переход */
export const edges = Object.entries(json("compact").maps).filter(([map]) => MAPS[map]).flatMap(([map, data]) => [
  ...data.extracts.map((e) => ({ map, kind: "extract", name: `${e.faction}|${e.name.en}`, pos: e.pos })),
  ...data.transits.map((t) => ({ map, kind: "transit", name: t.target ?? t.name.en, pos: t.pos })),
]).filter((e) => !drawn[e.map].at(e.pos[0], e.pos[2])).map(({ pos, ...e }) => {
  const to = toEdge(e.map, pos[0], pos[2]);
  if (!to) throw new Error(`${e.map}: ${e.name} слишком далеко от рисунка`);
  return { ...e, from: [pos[0], pos[2]], to };
});
/** Место квеста у такого выхода переезжает вместе с ним */
const NEAR = 4;
export function atEdge(place) {
  const [x, , z] = place.p;
  const e = edges.find((e) => e.map === place.m && Math.hypot(e.from[0] - x, e.from[1] - z) < NEAR);
  if (!e) return false;
  place.p = [e.to[0], place.p[1], e.to[1]];
  place.edge = 1;
  delete place.o;
  return true;
}
