// Этажи, которые источник отдаёт рисунком: тёмные стены и ступени, как на наших чертежах домов.
import sharp from "sharp";
import { LOOK, OUTER, STEP } from "./houses.mjs";
import { clean, grow, outlines, parts, shrink, straight } from "./plan.mjs";

/** Точек на метр */
const S = 8;
/** Метры: щель между комнатами это стена, шире уже пустое место. Дырка до HOLE кв. м тоже стена */
const [WALL, HOLE] = [0.8, 1];
const n = (v) => Math.round(v * 100) / 100;

/** Одна группа рисунка со своими определениями: от <g id=…> до её конца */
function groupOf(svg, id) {
  const from = svg.search(new RegExp(`<g [^>]*id="${id}"`));
  if (from < 0) throw new Error(`нет слоя ${id}`);
  let depth = 0;
  for (const t of svg.slice(from).matchAll(/<(\/?)g\b[^>]*?(\/?)>/g)) {
    if (!t[2]) depth += t[1] ? -1 : 1;
    if (!depth) return [from, from + t.index + t[0].length];
  }
  throw new Error(`слой ${id} не закрыт`);
}

async function maskOf(svg, view, metre) {
  const k = S / metre;
  const [w, h] = [Math.round(view[2] * k), Math.round(view[3] * k)];
  const doc = svg.replace(/<svg([^>]*?)viewBox="[^"]+"/, (_, rest) => `<svg${rest.replace(/\s(width|height)="[^"]*"/g, "")}width="${w}" height="${h}" viewBox="${view.join(" ")}"`);
  const { data } = await sharp(Buffer.from(doc), { unlimited: true, limitInputPixels: false }).resize(w, h, { fit: "fill" }).extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i] > 127 ? 1 : 0;
  /** Контуры внутри куска: по всей карте искать каждую лестницу долго */
  const rings = (on, eps, [x0, y0, x1, y1] = [0, 0, w, h]) => outlines((x, y) => x >= 0 && y >= 0 && x < x1 - x0 && y < y1 - y0 && on((y + y0) * w + x + x0), x1 - x0, y1 - y0).map((r) => straight(r, eps * S)).filter((r) => r?.length > 2).map((r) => r.map(([x, y]) => [view[0] + (x + x0) / k, view[1] + (y + y0) / k]));
  return { mask, w, h, rings };
}

/** Рисунок карты, где у слоя id стены тёмные, а у лестниц есть ступени. metre: единиц рисунка в метре */
export async function restyle(svg, id, view, metre) {
  const [from, to] = groupOf(svg, id);
  // Сам рисунок остаётся: внутри него лежат и ссылки на фигуры из других слоёв
  const group = svg.slice(from, to).replace(/^(<g [^>]*?) class="shadow"/, "$1");
  const only = (inner, more = "") => {
    const defs = svg.replace(/filter:[^;}]*/g, "");
    return defs.slice(0, defs.indexOf(">", defs.indexOf("<svg")) + 1) + `<style>${more}</style><g style="display:none">${svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1).replace(/<\/svg>\s*$/, "").replace(/<style[\s\S]*?<\/style>/g, "")}</g>${inner}</svg>`;
  };
  const strip = (g) => g.replace(/ id="[^"]*"/g, "");
  const { mask, w, h, rings } = await maskOf(only(strip(group)), view, metre);
  const wall = Math.round((WALL * S) / 2);
  const body = clean(shrink(grow(mask, w, h, wall), w, h, wall), w, h, 0, HOLE * S * S);
  const d = (list) => list.map((r) => `M${r.map((p) => p.map(n).join(" ")).join("L")}Z`).join("");
  const under = `<g id="Walls_${id}" data-keep-with-group="${id}"><path d="${d(rings((i) => body[i] === 1, 0.15))}" fill="${LOOK.wall}" fill-rule="evenodd" stroke="${LOOK.wall}" stroke-width="${n(OUTER * metre)}"/></g>`;

  const ladders = /<g [^>]*class="stairs"[^>]*>[\s\S]*?<\/g>/.exec(group)?.[0];
  let steps = "";
  if (ladders) {
    const s = await maskOf(only(strip(ladders)), view, metre);
    const { ids, list } = parts(s.mask, s.w, s.h);
    for (const p of list.filter((x) => x.area > S * S * 0.5)) {
      const [ring] = s.rings((i) => ids[i] === p.id, 0.35, p.box);
      // Ступени поперёк длинной стороны. Лестница углом остаётся просто жёлтой
      if (ring?.length !== 4) continue;
      const size = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const c = size(ring[0], ring[1]) >= size(ring[1], ring[2]) ? ring : [...ring.slice(1), ring[0]];
      const count = Math.max(2, Math.round(size(c[0], c[1]) / metre / 0.5));
      const on = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t].map(n).join(" ");
      for (let i = 1; i < count; i++) steps += `M${on(c[0], c[1], i / count)}L${on(c[3], c[2], i / count)}`;
    }
  }
  // Ступени лежат вместе с лестницей, под полом: где пол её закрывает, их не видно
  const done = steps ? group.replace(ladders, () => ladders.replace(/<\/g>$/, `<path d="${steps}" fill="none" stroke="${LOOK.step}" stroke-width="${n(STEP * metre)}"/></g>`)) : group;
  return svg.slice(0, from) + under + done + svg.slice(to);
}
