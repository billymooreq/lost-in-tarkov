// Обводит этажи Резерва: где у источника пол, там пол, где пусто, там стена. Итог в content/reserve-floors.json, рисует его houses-build.mjs.
//   node scripts/floors-trace.mjs      нужны плитки карты в .cache/tiles, запускать только если сменился сам Резерв
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { reserve } from "../content/reserve-plan.mjs";
import { MAPS } from "./lib/drawn.mjs";
import { APP } from "./lib/paths.mjs";
import { clean, grow, outlines, shrink, straight } from "./lib/plan.mjs";
import { cut } from "./lib/raster-floors.mjs";

/** Точек на метр */
const S = 20;
/** Метры: тоньше этого не пол, а забор или край мешка; шире не стена, а пустое место */
const [THIN, WALL] = [0.3, 0.7];
/** Крошки пола и дырки, квадратные метры */
const [CRUMB, HOLE, PIT] = [2, 0.35, 4];
const round = (v) => Math.round(v * 100) / 100;

const rings = (mask, w, h, [x0, y0]) =>
  outlines((x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1, w, h)
    .map((r) => straight(r, 0.12 * S))
    .filter((r) => r?.length > 2)
    .map((r) => r.flatMap(([x, y]) => [round(x0 + x / S), round(y0 + y / S)]));

const out = await Promise.all(reserve.map(async ({ what, deg, box, floors }) => ({
  what, deg,
  floors: Object.fromEntries(await Promise.all(Object.entries(floors).map(async ([name, { stairs = [], skip = [] }]) => {
    const { data, info: { width: w, height: h } } = await cut(MAPS.reserve, name, 6, deg, box, S);
    let mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 127 ? 1 : 0;
    for (const [a, b, c, d] of skip) for (let y = Math.round((b - box[1]) * S); y < Math.min(h, (d - box[1]) * S); y++) for (let x = Math.round((a - box[0]) * S); x < Math.min(w, (c - box[0]) * S); x++) mask[y * w + x] = 0;
    const thin = Math.round((THIN * S) / 2);
    mask = clean(mask, w, h, 0, HOLE * S * S);
    mask = clean(grow(shrink(mask, w, h, thin), w, h, thin), w, h, CRUMB * S * S, HOLE * S * S);
    const wall = Math.round((WALL * S) / 2);
    // Щель внутри дома это тоже стена, насквозь видно только большие провалы
    const body = clean(shrink(grow(mask, w, h, wall), w, h, wall), w, h, 0, PIT * S * S);
    return [name, { floor: rings(mask, w, h, box), body: rings(body, w, h, box), stairs }];
  }))),
})));
const line = (v) => JSON.stringify(v);
writeFileSync(join(APP, "content/reserve-floors.json"), `[\n${out.map((h) => ` {"what":${line(h.what)},"deg":${h.deg},"floors":{\n${Object.entries(h.floors).map(([n, f]) => `  ${line(n)}:${line(f)}`).join(",\n")}\n }}`).join(",\n")}\n]\n`);
console.log(`Домов ${out.length}, этажей ${out.flatMap((h) => Object.values(h.floors)).length}, углов ${out.flatMap((h) => Object.values(h.floors)).flatMap((f) => [...f.floor, ...f.body]).reduce((n, r) => n + r.length / 2, 0)}`);
