// Дома из content/houses.mjs на картах: где стоят, как нарисованы и на какой высоте у них этажи.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { houses } from "../../content/houses.mjs";
import { APP } from "./paths.mjs";
import { turn } from "./plan.mjs";

/** Точка листа → единица плана: лист шириной 1568 точек снят с окна в 1920, в единице плана их 64 */
const SHEET = 1920 / 1568 / 64;
/** Метка у самой стены дома */
const EDGE = 3;
/** Выше последнего этажа только его крыша, ниже нижнего только его подвал */
const [ROOF, CELLAR] = [8, 12];
const points = (o) => (o.length === 4 ? [[o[0], o[1]], [o[2], o[1]], [o[2], o[3]], [o[0], o[3]]] : o.filter((_, i) => i % 2 === 0).map((x, i) => [x, o[i * 2 + 1]]));
const box = (list) => [0, 1].flatMap((i) => [Math.min(...list.map((p) => p[i])), Math.max(...list.map((p) => p[i]))]);

/** Все этажи всех домов: { map, what, floor, y, range, world(точка листа), sheet(место на плане) } */
export const storeys = houses.flatMap((h) => {
  const names = Object.keys(h.y);
  return names.map((floor, i) => {
    const l = h.levels[floor];
    const k = SHEET / l.at[2];
    const turned = ((l.turn ? -1 : 1) * k) / (l.size ?? 1);
    const [dx, dz] = h.shift?.[floor] ?? h.shift?.main ?? [0, 0];
    const world = ([x, y]) => {
      const [u, v] = [(x - l.pin[0]) * turned, (y - l.pin[1]) * turned];
      return [h.at[0] + h.right[0] * u + h.down[0] * v + dx, h.at[1] + h.right[1] * u + h.down[1] * v + dz];
    };
    const [x0, x1, y0, y1] = box(points(l.out));
    return {
      map: h.map, what: h.what, floor, y: h.y[floor], plan: l, world,
      range: [i ? h.steps[i - 1] : h.y[floor] - CELLAR, h.steps[i] ?? h.y[floor] + ROOF],
      /** Место на плане → точка листа, если она на этом этаже */
      sheet: ({ x, y }) => {
        const p = [(x - l.at[0]) / k, (y - l.at[1]) / k];
        return p[0] >= x0 - EDGE && p[0] <= x1 + EDGE && p[1] >= y0 - EDGE && p[1] <= y1 + EDGE ? p : null;
      },
    };
  });
});

/** Метка стоит на плане этажа, нарисованном сбоку от карты: настоящее место и высота. null: метка на самой карте */
export function onPlan(map, scheme) {
  if (!scheme) return null;
  for (const s of storeys) {
    const at = s.map === map && s.sheet(scheme);
    if (at) return { ...s, p: s.world(at) };
  }
  return null;
}

/** Полосы, из которых складывается место дома: дома стоят под углом, один прямоугольник захватил бы и соседей */
const [STRIP, BESIDE] = [3, 1.5];
/** Дом на земле: по этим полосам программа узнаёт, что точка внутри */
function frame(what) {
  const rings = storeys.filter((s) => s.what === what).map((s) => points(s.plan.out).map(s.world));
  const [, , z0, z1] = box(rings.flat());
  const count = Math.ceil((z1 - z0) / STRIP);
  const step = (z1 - z0) / count;
  const strips = Array.from({ length: count }, (_, i) => {
    const [from, to] = [z0 + i * step, z0 + (i + 1) * step];
    // Где контуры пересекают полосу: углы внутри неё и стороны на её краях
    const xs = rings.flatMap((r) => r.flatMap((p, k) => {
      const q = r[(k + 1) % r.length];
      const cut = [from, to].filter((z) => (p[1] - z) * (q[1] - z) < 0).map((z) => p[0] + ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]));
      return p[1] >= from && p[1] <= to ? [p[0], ...cut] : cut;
    }));
    return [[Math.min(...xs) - BESIDE, i ? from : from - BESIDE], [Math.max(...xs) + BESIDE, i < count - 1 ? to : to + BESIDE]].map((p) => p.map((v) => Math.round(v * 10) / 10));
  });
  // Дом стоит ровно: полосы одинаковые, хватит одной
  return strips.reduce((out, s) => {
    const last = out.at(-1);
    if (last && last[0][0] === s[0][0] && last[1][0] === s[1][0]) last[1][1] = s[1][1];
    else out.push(s);
    return out;
  }, []);
}
/** Этажи карты, которые дают её дома: название → границы по высоте */
export function extentsOf(map) {
  const out = {};
  for (const s of storeys) if (s.map === map && s.floor !== "main" && !s.plan.drawn) (out[s.floor] ??= []).push({ height: s.range, areas: frame(s.what) });
  return out;
}

// ---------- Рисунок ----------
export const LOOK = { floor: "#70777f", edge: "#0f161d", wall: "#0f161d", stair: "#ffd700", step: "#8a7400", solid: "#37414c", pit: "#1a2632" };
/** Толщина в метрах: наружная стена, внутренняя, полоски лестницы */
export const [OUTER, INNER, STEP] = [0.42, 0.22, 0.1];
/** Чертёж этажа: unit(x, z) переводит место в единицы рисунка, metre сколько их в метре */
export function drawStorey(s, unit, metre) {
  const ground = s.floor === "main";
  const n = (v) => Math.round(v * 100) / 100;
  const at = (p) => unit(s.world(p)).map(n);
  const ring = (o) => `M${points(o).map((p) => at(p).join(" ")).join("L")}Z`;
  const line = ([a, b, c, d]) => `M${at([a, b]).join(" ")}L${at([c, d]).join(" ")}`;
  const { out, walls, doors, stairs, open, solid } = s.plan;
  const stroke = (d, color, width, more = "") => (d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width * metre)}"${more}/>` : "");
  // Ступени поперёк длинной стороны, шаг полметра
  const steps = stairs.map((r) => {
    const c = points(r);
    const size = (a, b) => Math.hypot(...[0, 1].map((i) => s.world(a)[i] - s.world(b)[i]));
    const wide = size(c[0], c[1]) >= size(c[1], c[2]);
    const [from, to, across] = wide ? [c[0], c[1], c[3]] : [c[0], c[3], c[1]];
    const count = Math.max(2, Math.round(size(from, to) / 0.5));
    return Array.from({ length: count - 1 }, (_, i) => {
      const [x, y] = [0, 1].map((j) => from[j] + ((to[j] - from[j]) * (i + 1)) / count);
      return line([x, y, x + across[0] - from[0], y + across[1] - from[1]]);
    }).join("");
  }).join("");
  return [
    // Под основным этажом ничего нет: провал в нём тёмный, а не прозрачный
    `<path d="${[out, ...(ground ? [] : open)].map(ring).join("")}" fill="${LOOK.floor}" fill-rule="evenodd"/>`,
    ground && open.length ? `<path d="${open.map(ring).join("")}" fill="${LOOK.pit}"/>` : "",
    solid.length ? `<path d="${solid.map(ring).join("")}" fill="${LOOK.solid}"/>` : "",
    stairs.length ? `<path d="${stairs.map(ring).join("")}" fill="${LOOK.stair}"/>` : "",
    stroke(steps, LOOK.step, STEP),
    stroke(open.map(ring).join(""), LOOK.edge, INNER),
    stroke(ring(out), LOOK.edge, OUTER, ' stroke-linejoin="miter"'),
    stroke(walls.map(line).join(""), LOOK.wall, INNER, ' stroke-linecap="square"'),
    stroke(doors.map(line).join(""), LOOK.floor, OUTER * 1.05),
  ].join("");
}
/** Этажи, обведённые по картинке источника: карта → дома { what, deg, floors: { 2nd: { floor, body, stairs } } } */
export const traced = { reserve: JSON.parse(readFileSync(join(APP, "content/reserve-floors.json"), "utf8")) };
/** Обведённый этаж дома: place(метры карты) → единицы рисунка */
export function drawTraced({ floor, body, stairs }, deg, place, metre) {
  const n = (v) => Math.round(v * 100) / 100;
  const at = (p) => place(turn(p, deg)).map(n).join(" ");
  const ring = (o) => `M${points(o).map(at).join("L")}Z`;
  const steps = stairs.flatMap(([x0, y0, x1, y1, way]) => {
    const [from, to] = way === "x" ? [x0, x1] : [y0, y1];
    const count = Math.max(2, Math.round((to - from) / 0.4));
    return Array.from({ length: count - 1 }, (_, i) => from + ((to - from) * (i + 1)) / count).map((v) => (way === "x" ? `M${at([v, y0])}L${at([v, y1])}` : `M${at([x0, v])}L${at([x1, v])}`));
  }).join("");
  return [
    // Пол лежит поверх стен, поэтому проёмы в них остаются во всю ширину
    `<path d="${body.map(ring).join("")}" fill="${LOOK.wall}" fill-rule="evenodd" stroke="${LOOK.wall}" stroke-width="${n(OUTER * metre)}"/>`,
    `<path d="${floor.map(ring).join("")}" fill="${LOOK.floor}" fill-rule="evenodd"/>`,
    stairs.length ? `<path d="${stairs.map((s) => ring(s.slice(0, 4))).join("")}" fill="${LOOK.stair}"/><path d="${steps}" fill="none" stroke="${LOOK.step}" stroke-width="${n(STEP * metre)}"/>` : "",
  ].join("");
}
/** Силуэты домов с рисунка, вместо которых стоят наши: [x, z] середина и размер в метрах */
export const replaced = (map) => houses.filter((h) => h.map === map && h.instead).map((h) => {
  const list = storeys.filter((s) => s.what === h.what).flatMap((s) => points(s.plan.out).map(s.world));
  const [x0, x1, z0, z1] = box(list);
  return { what: h.what, at: [(x0 + x1) / 2, (z0 + z1) / 2], size: Math.max(x1 - x0, z1 - z0) };
});
