// Дорисовывает на карты этажи домов из content/houses.mjs и добавляет их в список этажей. Идёт сразу после сборки карт.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MAPS, project } from "./lib/drawn.mjs";
import { drawStorey, drawTraced, extentsOf, replaced, storeys, traced } from "./lib/houses.mjs";
import { DATA } from "./lib/paths.mjs";
import { restyle } from "./lib/restyle.mjs";
import { stop } from "./lib/run.mjs";

const LAYERS = { "2nd Floor": "House_2", "3rd Floor": "House_3", "4th Floor": "House_4", "5th Floor": "House_5", Underground: "House_U", "Underground 2": "House_U2" };
/** Этажи, у которых был только рисунок из пакета карт: теперь их рисует чертёж дома */
const REDRAWN = { customs: ["4th Floor"] };
/** Этажи, которые источник нарисовал сам: доводим до вида наших чертежей */
const RESTYLED = { customs: ["Second_Floor", "Third_Floor"] };
const MARK = "<!--houses-->";
const path = join(DATA, "mapset.json");
const set = JSON.parse(readFileSync(path, "utf8"));

/** Рамка фигуры рисунка: хватает опорных точек, дома нарисованы прямыми */
function frameOf(d) {
  const t = d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi);
  let [x, y, sx, sy, cmd, i] = [0, 0, 0, 0, "", 0];
  const seen = [];
  const num = () => Number(t[i++]);
  while (i < t.length) {
    if (/[a-z]/i.test(t[i])) cmd = t[i++];
    const [low, rel] = [cmd.toLowerCase(), cmd === cmd.toLowerCase()];
    const to = (a, b) => { [x, y] = rel ? [x + a, y + b] : [a, b]; seen.push([x, y]); };
    if (low === "z") [x, y] = [sx, sy];
    else if (low === "h") to(num(), rel ? 0 : y);
    else if (low === "v") { const v = num(); to(rel ? 0 : x, v); }
    else if (low === "c" || low === "s" || low === "q") { i += { c: 4, s: 2, q: 2 }[low]; const a = num(); to(a, num()); }
    else if (low === "a") { i += 5; const a = num(); to(a, num()); }
    else { const a = num(); to(a, num()); if (low === "m") { [sx, sy] = [x, y]; cmd = rel ? "l" : "L"; } }
  }
  const side = (k) => [Math.min(...seen.map((p) => p[k])), Math.max(...seen.map((p) => p[k]))];
  return [side(0), side(1)];
}

const problems = [];
let drawn = 0;
for (const m of set.maps) {
  const mine = storeys.filter((s) => s.map === m.id);
  const flat = traced[m.id] ?? [];
  if (!mine.length && !flat.length) continue;
  const file = join(DATA, "svg", m.svgFile);
  let svg = readFileSync(file, "utf8");
  if (svg.includes(MARK)) stop(`${m.id}: дома уже нарисованы, сперва собрать карты заново`);
  // место в игре → единицы рисунка: так же, как в src/lib/base.ts
  const view = /viewBox="([^"]+)"/.exec(svg)[1].split(/[\s,]+/).map(Number);
  const [a, b] = (m.svgBounds ?? m.bounds).map(([x, z]) => project(MAPS[m.id], x, z));
  const [left, top, wide, tall] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
  const k = Math.min(wide / view[2], tall / view[3]);
  const [ox, oy] = [left + (wide - view[2] * k) / 2, top + (tall - view[3] * k) / 2];
  const paper = ([u, v]) => [view[0] + (u - ox) / k, view[1] + (v - oy) / k];
  const unit = ([x, z]) => paper(project(MAPS[m.id], x, z));
  const per = Math.abs(m.transform[0]);
  const metre = per / k;

  for (const id of RESTYLED[m.id] ?? []) svg = await restyle(svg, id, view, metre);
  // Закрытые комнаты источник закрашивает тёмным. Замки у нас отдельными метками, в рисунке их нет
  if (RESTYLED[m.id]) svg = svg.replace(/\.locked \{[^}]*\}/, ".locked { fill:#70777f }");

  for (const h of replaced(m.id)) {
    const [cx, cy] = unit(h.at);
    const found = [...svg.matchAll(/<path d="([^"]+)"(?:\/>|><\/path>)/g)].map((x) => ({ x, f: frameOf(x[1]) }))
      .filter(({ f: [[x0, x1], [y0, y1]] }) => cx > x0 && cx < x1 && cy > y0 && cy < y1 && Math.max(x1 - x0, y1 - y0) < h.size * 1.6 * metre && Math.max(x1 - x0, y1 - y0) > h.size * 0.4 * metre);
    if (!found.length) problems.push(`${m.id}: «${h.what}», силуэта на рисунке нет`);
    for (const { x } of found) svg = svg.replace(x[0], "");
  }

  for (const f of m.floors) if (REDRAWN[m.id]?.includes(f.name)) Object.assign(f, { svgLayer: LAYERS[f.name], tiles: null, extents: [] });
  const layers = {};
  // Высоты этажей здесь от источника, наш только рисунок
  for (const h of flat) for (const [name, plan] of Object.entries(h.floors)) {
    const f = m.floors.find((x) => x.name === `${name} Floor`);
    Object.assign(f, { svgLayer: LAYERS[f.name], tiles: null });
    (layers[f.name] ??= []).push(drawTraced(plan, h.deg, ([x, y]) => paper([x * per, y * per]), metre));
    drawn++;
  }
  for (const s of mine) { if (s.plan.drawn) continue; (layers[s.floor] ??= []).push(drawStorey(s, unit, metre)); drawn++; }
  const extents = extentsOf(m.id);
  for (const [floor, list] of Object.entries(extents)) {
    const known = m.floors.find((f) => f.name === floor);
    // Дома главнее общих срезов по высоте
    if (known) known.extents.unshift(...list);
    else m.floors.push({ name: floor, svgLayer: LAYERS[floor], tiles: null, extents: list });
  }
  for (const [floor, shapes] of Object.entries(layers)) {
    const name = floor === "main" ? m.svgLayer : m.floors.find((f) => f.name === floor).svgLayer;
    // Наш слой: отдельная группа. Есть готовый: ложимся в неё вместе с ним
    const keep = name === LAYERS[floor] ? `id="${name}"` : `id="Houses_${name}" data-keep-with-group="${name}"`;
    svg = svg.replace(/<\/svg>\s*$/, `<g ${keep}>${shapes.join("")}</g>\n</svg>`);
  }
  writeFileSync(file, svg.replace(/<\/svg>\s*$/, `${MARK}</svg>`));
}
if (problems.length) stop(problems.join("\n"));
writeFileSync(path, JSON.stringify(set));
console.log(`Дома: ${new Set([...storeys, ...Object.values(traced).flat()].map((s) => s.what)).size}, нарисовано этажей ${drawn}`);
