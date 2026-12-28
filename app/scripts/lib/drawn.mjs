// Рисунки карт в растре: стоит ли точка на нарисованной земле. То же нужно листам проверки меток.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { APP, DATA } from "./paths.mjs";

export const MAPS = Object.fromEntries(JSON.parse(readFileSync(join(DATA, "mapset.json"), "utf8")).maps.map((m) => [m.id, m]));
const TILES = join(APP, ".cache/tiles");
/** Длинная сторона растра */
const SIDE = 2400;

export function project(m, x, z) {
  const a = (m.rotation * Math.PI) / 180;
  const [sx, mx, sy, my] = m.transform;
  return [sx * (x * Math.cos(a) - z * Math.sin(a)) + mx, -sy * (x * Math.sin(a) + z * Math.cos(a)) + my];
}
export function unproject(m, px, py) {
  const a = (-m.rotation * Math.PI) / 180;
  const [sx, mx, sy, my] = m.transform;
  const [u, v] = [(px - mx) / sx, (py - my) / -sy];
  return [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)];
}
function rectOf(m, bounds) {
  const [a, b] = bounds.map(([x, z]) => project(m, x, z));
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}

/** Оставляет в SVG один этаж: как onlyLayer в src/lib/base.ts */
function onlyLayer(svg, layer) {
  let depth = 0;
  let from = -1;
  let out = "";
  let last = 0;
  for (const m of svg.matchAll(/<(\/?)([\w:-]+)((?:"[^"]*"|'[^']*'|[^"'>])*?)(\/?)>/g)) {
    const [whole, close, name, attrs, empty] = m;
    if (close) {
      depth--;
      if (depth === 1 && from >= 0) { out += svg.slice(last, from); last = m.index + whole.length; from = -1; }
      continue;
    }
    if (depth === 1 && name === "g") {
      const id = /(?:^|\s)id="([^"]*)"/.exec(attrs)?.[1];
      const keep = /data-keep-with-group="([^"]*)"/.exec(attrs)?.[1];
      if (id && id !== layer && keep !== layer) {
        if (empty) { out += svg.slice(last, m.index); last = m.index + whole.length; } else from = m.index;
      }
    }
    if (!empty) depth++;
  }
  return out + svg.slice(last);
}

async function fromSvg(m, layer) {
  let svg = readFileSync(join(DATA, "svg", m.svgFile), "utf8").replace(/^<\?xml[^>]*>/, "").replace(/<!--[\s\S]*?-->/g, "");
  // Силуэт корабля под палубой это фон: ходить там нельзя
  svg = svg.replace(/<path class="hull"[^>]*>/g, "");
  const [, , vw, vh] = /viewBox="([^"]+)"/.exec(svg)[1].split(/[\s,]+/).map(Number);
  const outer = rectOf(m, m.svgBounds ?? m.bounds);
  const k = Math.min(outer.w / vw, outer.h / vh);
  const rect = { x: outer.x + (outer.w - vw * k) / 2, y: outer.y + (outer.h - vh * k) / 2, w: vw * k, h: vh * k };
  svg = onlyLayer(svg, layer);
  const scale = SIDE / Math.max(vw, vh);
  const [w, h] = [Math.round(vw * scale), Math.round(vh * scale)];
  svg = svg.replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(?:width|height)="[^"]*"/g, "").replace("<svg", `<svg width="${w}" height="${h}"`));
  const data = await sharp(Buffer.from(svg), { limitInputPixels: false }).resize(w, h, { fit: "fill" }).ensureAlpha().raw().toBuffer();
  return { data, w, h, rect };
}
async function fromTiles(m, url) {
  const rect = rectOf(m, m.bounds);
  let z = m.minZoom;
  while (z < 5 && Math.max(rect.w, rect.h) * 2 ** (z + 1) <= SIDE * 1.3) z++;
  const s = 2 ** z;
  const step = m.tileSize;
  const [x0, y0] = [Math.floor((rect.x * s) / step), Math.floor((rect.y * s) / step)].map((v) => Math.max(0, v));
  const [x1, y1] = [Math.ceil(((rect.x + rect.w) * s) / step), Math.ceil(((rect.y + rect.h) * s) / step)];
  const list = [];
  for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) {
    const u = new URL(url.replace("{z}", z).replace("{x}", x).replace("{y}", y));
    const path = join(TILES, u.host, u.pathname);
    const body = existsSync(path) ? readFileSync(path) : null;
    if (body?.length && body[0] !== 0x3c) list.push({ input: await sharp(body).resize(step, step).png().toBuffer(), left: (x - x0) * step, top: (y - y0) * step });
  }
  const [w, h] = [(x1 - x0) * step, (y1 - y0) * step];
  const data = await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(list).ensureAlpha().raw().toBuffer();
  return { data, w, h, rect: { x: (x0 * step) / s, y: (y0 * step) / s, w: w / s, h: h / s } };
}

const ready = new Map();
/** Растр этажа. null: основной этаж */
export function layer(map, floor = null) {
  const key = `${map}/${floor}`;
  if (!ready.has(key)) {
    const m = MAPS[map];
    const f = floor === null ? m : m.floors[floor];
    ready.set(key, f.tiles ? fromTiles(m, f.tiles) : f.svgLayer && m.svgFile ? fromSvg(m, f.svgLayer) : Promise.resolve(null));
  }
  return ready.get(key);
}
export const pixel = (img, map, x, z) => {
  const [px, py] = project(MAPS[map], x, z);
  return [Math.floor(((px - img.rect.x) / img.rect.w) * img.w), Math.floor(((py - img.rect.y) / img.rect.h) * img.h)];
};
/** Точка ближе этого к краю рисунка стоит на рисунке: округления и толщина линий */
const LINE = 1;
const CACHE = join(APP, ".cache/drawn");
/** Сетка карты в метрах: где на рисунке хоть что-нибудь есть, на любом этаже. Считается долго, поэтому лежит в кэше */
async function gridOf(map) {
  const m = MAPS[map];
  const files = [...(m.svgFile ? [join(DATA, "svg", m.svgFile)] : [])];
  const key = createHash("sha1").update(JSON.stringify(m)).update(files.map((f) => readFileSync(f)).join("")).digest("hex").slice(0, 12);
  const file = join(CACHE, `${map}-${key}.bin`);
  const [[x1, z1], [x2, z2]] = m.bounds;
  const [x0, z0] = [Math.min(x1, x2) - 30, Math.min(z1, z2) - 30];
  const [wide, tall] = [Math.abs(x1 - x2) + 60, Math.abs(z1 - z2) + 60];
  const cell = Math.max(wide, tall) / 2000;
  const [w, h] = [Math.ceil(wide / cell), Math.ceil(tall / cell)];
  let bits = existsSync(file) ? readFileSync(file) : null;
  if (bits?.length !== w * h) {
    bits = Buffer.alloc(w * h);
    const layers = (await Promise.all([null, ...m.floors.keys()].map((f) => layer(map, f)))).filter(Boolean);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [x, z] = [x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell];
      if (layers.some((img) => {
        const [px, py] = pixel(img, map, x, z);
        return px >= 0 && py >= 0 && px < img.w && py < img.h && img.data[(py * img.w + px) * 4 + 3] > 40;
      })) bits[j * w + i] = 1;
    }
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(file, bits);
  }
  return (x, z) => {
    const [i, j] = [Math.floor((x - x0) / cell), Math.floor((z - z0) / cell)];
    return i >= 0 && j >= 0 && i < w && j < h && bits[j * w + i] === 1;
  };
}
/** Рисунок карты: at нарисовано ли здесь, nearest ближайшее нарисованное место не дальше reach метров */
export async function drawnOn(map) {
  const grid = await gridOf(map);
  const nearest = (x, z, reach = 400) => {
    if (grid(x, z)) return [x, z, 0];
    for (let r = 0.5; r <= reach; r += r < 20 ? 0.5 : 3) {
      const n = Math.max(16, Math.round(r * 2));
      for (let i = 0; i < n; i++) {
        const [a, b] = [x + r * Math.cos((i / n) * 2 * Math.PI), z + r * Math.sin((i / n) * 2 * Math.PI)];
        if (grid(a, b)) return [a, b, r];
      }
    }
    return null;
  };
  return { at: (x, z) => nearest(x, z, LINE) !== null, nearest };
}
