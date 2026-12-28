// Мебель и предметы на этаже: простые фигуры одного цвета. Берём со снимка то, что заметно отличается от пола вокруг.
import { clean, grow, outlines, parts, shrink, straight } from "./plan.mjs";

/** Точек в метре, на которых ищем */
export const FINE = 10;
const [GREEN, WOOD, BLUE, RED, YELLOW, DARK, MID, LIGHT] = [1, 2, 3, 4, 5, 6, 7, 8];
/** Цвет фигуры, от скольких и до скольки метров она бывает, насколько отличается от пола */
export const KINDS = {
  [GREEN]: { fill: "#2f8a55", min: 0.3, max: 40, differ: 0 },
  [WOOD]: { fill: "#a07a52", min: 0.3, max: 9, differ: 26 },
  [BLUE]: { fill: "#4a78ad", min: 0.25, max: 3, differ: 26 },
  [RED]: { fill: "#a8433a", min: 0.2, max: 9, differ: 26 },
  [YELLOW]: { fill: "#c99a3c", min: 0.2, max: 5, differ: 26 },
  [DARK]: { fill: "#4d4d4d", min: 0.3, max: 12, differ: 30 },
  [MID]: { fill: "#757575", min: 0.45, max: 12, differ: 30 },
  [LIGHT]: { fill: "#f4f4f4", min: 0.45, max: 12, differ: 34 },
};
/** Имена для content/drawings.mjs. pad: помост */
export const FILLS = { green: KINDS[GREEN].fill, wood: KINDS[WOOD].fill, blue: KINDS[BLUE].fill, red: KINDS[RED].fill, yellow: KINDS[YELLOW].fill, dark: KINDS[DARK].fill, mid: KINDS[MID].fill, light: KINDS[LIGHT].fill, pad: "#cfcfcf", deck: "#a08a78" };
function kindOf(r, g, b) {
  const [v, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  const s = v ? (v - low) / v : 0;
  const d = v - low || 1;
  const hue = ((v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360;
  if (s > 0.28 && hue > 57 && hue < 170) return GREEN;
  if (s > 0.52 && hue > 34 && hue < 58 && v > 150) return YELLOW;
  if (s > 0.5 && (hue < 14 || hue > 345) && v > 90) return RED;
  if (s > 0.4 && hue > 180 && hue < 250 && v > 90) return BLUE;
  if (s > 0.2 && hue < 50 && v > 70) return WOOD;
  return v < 85 ? DARK : v < 138 ? MID : LIGHT;
}

/** Самый тесный прямоугольник вокруг точек, под любым углом */
function tight(points) {
  let best = null;
  for (let deg = 0; deg < 90; deg += 3) {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    let [a, b, p, q] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of points) {
      const [u, v] = [x * c + y * s, y * c - x * s];
      a = Math.min(a, u); b = Math.max(b, u); p = Math.min(p, v); q = Math.max(q, v);
    }
    const area = (b - a) * (q - p);
    // Ровный предпочитаем: предмет, повёрнутый на пару градусов, это обычно шум
    if (!best || area < best.area * (deg ? 0.93 : 1)) best = { area, ring: [[a, p], [b, p], [b, q], [a, q]].map(([u, v]) => [u * c - v * s, u * s + v * c]) };
  }
  return best;
}

/**
 * rgb: цвета этажа, floor: маска пола, оба w × h при FINE точках на метр.
 * Возвращает [{ kind, ring }], кольцо в тех же точках
 */
export function things(rgb, floor, w, h, never = [], largest = Infinity) {
  const unit = FINE * FINE;
  const kinds = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (floor[i]) kinds[i] = kindOf(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
  // Клумба это листья, камни и бордюр вперемешку: сливаем в одно пятно без дыр
  const seeds = clean(kinds.map((v) => (v === GREEN ? 1 : 0)), w, h, 12, 0);
  let leaves = shrink(grow(seeds, w, h, 7), w, h, 6);
  leaves = grow(shrink(clean(leaves, w, h, 0, 2 * unit), w, h, 4), w, h, 4);
  for (let i = 0; i < w * h; i++) if (leaves[i] && floor[i]) kinds[i] = GREEN; else if (kinds[i] === GREEN) kinds[i] = MID;

  const found = [];
  for (const [kind, { min, max, differ }] of Object.entries(KINDS)) {
    if (never.some((name) => FILLS[name] === KINDS[kind].fill)) continue;
    const own = grow(shrink(kinds.map((v) => (v === Number(kind) ? 1 : 0)), w, h, 2), w, h, 2);
    const { ids, list } = parts(own, w, h);
    for (const { id, area, box: [x0, y0, x1, y1] } of list) {
      if (area < min * unit || area > Math.min(max, largest) * unit) continue;
      const on = (x, y) => x >= x0 && y >= y0 && x < x1 && y < y1 && ids[y * w + x] === id;
      if (differ) {
        // Цвет самой вещи против цвета полосы в 40 см вокруг неё
        const [mine, around] = [[0, 0, 0, 0], [0, 0, 0, 0]];
        const pad = 4;
        for (let y = Math.max(0, y0 - pad); y < Math.min(h, y1 + pad); y++) for (let x = Math.max(0, x0 - pad); x < Math.min(w, x1 + pad); x++) {
          const i = y * w + x;
          if (!floor[i]) continue;
          const to = ids[i] === id ? mine : [[-pad, 0], [pad, 0], [0, -pad], [0, pad], [-3, -3], [3, 3], [-3, 3], [3, -3]].some(([a, b]) => on(x + a, y + b)) ? around : null;
          if (to) { to[0] += rgb[i * 3]; to[1] += rgb[i * 3 + 1]; to[2] += rgb[i * 3 + 2]; to[3]++; }
        }
        if (around[3] < 10) continue;
        if (Math.hypot(...[0, 1, 2].map((c) => mine[c] / mine[3] - around[c] / around[3])) / 1.73 < differ) continue;
      }
      const rings = outlines((x, y) => on(x + x0, y + y0), x1 - x0, y1 - y0).map((r) => r.map(([x, y]) => [x + x0, y + y0]));
      const outer = rings.reduce((a, b) => (b.length > a.length ? b : a));
      const box = tight(outer);
      if (area > box.area * (Number(kind) === GREEN ? 0.84 : 0.7)) found.push({ kind: Number(kind), area, ring: box.ring });
      else {
        const ring = straight(outer, Number(kind) === GREEN ? 3 : 2);
        // Рваные кляксы без прямых сторон это грязь, а не предмет
        if (ring && (Number(kind) === GREEN || (area > box.area * 0.38 && ring.length < 14))) found.push({ kind: Number(kind), area, ring });
      }
    }
  }
  return found.sort((a, b) => b.area - a.area);
}
