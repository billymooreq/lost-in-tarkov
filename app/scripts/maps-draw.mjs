// Рисует карты, у которых в источнике только снимки сверху: простые комнаты, проёмы, лестницы и мебель.
//
//   npm run maps:draw            все
//   npm run maps:draw -- the-lab одну
//
// Берёт картинки источника из .cache/tiles и content/drawings.mjs, пишет content/maps/<карта>.svg. Дальше их вшивает data:update.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { drawings } from "../content/drawings.mjs";
import { MAPS, project } from "./lib/drawn.mjs";
import { APP, CONTENT } from "./lib/paths.mjs";
import { clean, outlines, straight } from "./lib/plan.mjs";
import { FILLS, FINE, KINDS, things } from "./lib/things.mjs";

const TILE = 256;
/** Единиц рисунка в метре */
const UNIT = 10;
/** Вид карты: пол, стены, глухие места, лестницы и их полоски */
const LOOKS = {
  light: { floor: "#dcdcdc", wall: "#868686", mass: "#9e9e9e", stair: "#7d6353", step: "#4f3d32", line: 0.22 },
  ship: { floor: "#dcdcdc", wall: "#2a2a2a", mass: "#9e9e9e", stair: "#f2f2f2", step: "#6a6a6a", line: 0.22 },
  dark: { floor: "#858585", wall: "#3a3a3a", mass: "#5c5c5c", stair: "#b9b9b9", step: "#4a4a4a", line: 0.35 },
};
/** Корпус корабля: трюм, жилые палубы, верх */
const hullOf = (y) => (y < 1 ? "#c97272" : y < 7 ? "#6f9b6c" : "#d2c65c");
const [EDGE, FRAME, GLASS] = ["#3c3c3c", "#7d6353", "#2b2f36"];
/** Помещения, цвет которых важен */
const ZONES = { danger: "#a9655f" };

/** Картинка этажа целиком: маска пола и как перейти от точек к метрам карты */
async function mask(map, url, zoom) {
  const dir = join(APP, ".cache/tiles", ...url.split("/{z}")[0].replace("https://", "").split("/"), String(zoom));
  if (!existsSync(dir)) throw new Error(`Нет картинок источника ${dir}`);
  const files = readdirSync(dir).flatMap((x) => readdirSync(join(dir, x)).map((y) => [Number(x), parseInt(y), join(dir, x, y)]));
  const list = [];
  for (const [x, y, path] of files) if ((await sharp(path).metadata().catch(() => null))?.width === TILE) list.push([x, y, path]);
  const [x0, y0] = [0, 1].map((i) => Math.min(...list.map((f) => f[i])));
  const [x1, y1] = [0, 1].map((i) => Math.max(...list.map((f) => f[i])) + 1);
  // Рамка в одну точку: у пола на краю картинки тоже есть граница
  const [w, h] = [(x1 - x0) * TILE + 2, (y1 - y0) * TILE + 2];
  const color = await sharp({ create: { width: w, height: h, channels: 4, background: "#0000" } })
    .composite(list.map(([x, y, input]) => ({ input, left: (x - x0) * TILE + 1, top: (y - y0) * TILE + 1 })))
    .raw().toBuffer();
  const k = (2 ** zoom * TILE) / map.tileSize;
  return {
    w, h, k,
    color,
    on: new Uint8Array(w * h).map((_, i) => (color[i * 4 + 3] > 128 ? 1 : 0)),
    /** точка картинки по плоскости карты и обратно */
    to: ([u, v]) => [u * k - x0 * TILE + 1, v * k - y0 * TILE + 1],
    from: ([x, y]) => [(x + x0 * TILE - 1) / k, (y + y0 * TILE - 1) / k],
  };
}

const corners = (f) => (Array.isArray(f[0]) ? f : [[f[0], f[2]], [f[1], f[2]], [f[1], f[3]], [f[0], f[3]]]);
async function fill(shapes, w, h, place) {
  const paths = shapes.map((f) => `M${corners(f).map((p) => place(p).join(" ")).join("L")}Z`).join("");
  const raw = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path d="${paths}" fill="#fff"/></svg>`), { unlimited: true }).ensureAlpha().extractChannel(3).raw().toBuffer();
  return Uint8Array.from(raw, (v) => (v > 127 ? 1 : 0));
}

async function draw(id, { source, floors, look: style, hull, never, largest }) {
  const look = LOOKS[style];
  const map = MAPS[id];
  const metre = map.transform[0];
  const [a, b] = map.bounds.map(([x, z]) => project(map, x, z));
  const [left, top] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
  const [wide, tall] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])].map((v) => (v / metre) * UNIT);
  const n = (v) => Math.round(v * 10) / 10;
  /** плоскость карты → рисунок */
  const unit = ([u, v]) => [n(((u - left) / metre) * UNIT), n(((v - top) / metre) * UNIT)];
  const spot = ([z, x]) => unit(project(map, x, z));
  const poly = (f) => `M${corners(f).map((p) => spot(p).join(" ")).join("L")}Z`;
  const groups = await Promise.all(Object.entries(floors).map(async ([name, f]) => {
    const layer = name === "main" ? map : map.floors.find((x) => x.name === name);
    if (!layer) throw new Error(`${id}: нет этажа ${name}`);
    const url = SOURCES[id][name];
    const img = await mask(map, url, source.z);
    const { w, h } = img;
    const px = img.k * metre;
    const at = (p) => img.to(project(map, p[1], p[0]));
    let on = img.on;
    if (f.own) { const own = await fill(f.own, w, h, at); on = on.map((v, i) => v & own[i]); }
    if (f.cut) { const cut = await fill(f.cut, w, h, at); on = on.map((v, i) => v & (cut[i] ^ 1)); }
    if (f.extra) { const more = await fill(f.extra, w, h, at); on = on.map((v, i) => v | more[i]); }
    on = clean(on, w, h, 0.8 * px * px, 0.15 * px * px);

    const eps = 0.12 * px;
    const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && on[y * w + x] === 1;
    const ring = (r) => `M${r.map((p) => unit(img.from(p)).join(" ")).join("L")}Z`;
    const floor = outlines(inside, w, h).map((r) => straight(r, eps)).filter(Boolean).map(ring).join("");

    // Мебель ищем на уменьшенной картинке, лестницы и расставленное вручную пропускаем
    const [sw, sh] = [w, h].map((v) => Math.round((v * FINE) / px));
    const small = await sharp(img.color, { raw: { width: w, height: h, channels: 4 }, limitInputPixels: false }).resize(sw, sh, { fit: "fill" }).removeAlpha().median(5).raw().toBuffer();
    const ground = await sharp(Buffer.from(on.map((v) => v * 255)), { raw: { width: w, height: h, channels: 1 }, limitInputPixels: false }).resize(sw, sh, { fit: "fill" }).extractChannel(0).raw().toBuffer();
    const taken = [...(f.stairs ?? []), ...(f.bare ?? []), ...(f.extra ?? [])];
    const skip = taken.length ? await fill(taken, sw, sh, (p) => at(p).map((v) => (v * FINE) / px)) : null;
    const stuff = things(small, new Uint8Array(sw * sh).map((_, i) => (ground[i] > 200 && !skip?.[i] ? 1 : 0)), sw, sh, never, largest)
      .map((t) => `<path d="${ring(t.ring.map((p) => p.map((v) => (v * px) / FINE)))}" fill="${KINDS[t.kind].fill}"${KINDS[t.kind].fill === FILLS.green ? ` stroke="${FRAME}" stroke-width="2.4"` : ""}/>`).join("")
      + Object.entries(f.things ?? {}).map(([kind, list]) => `<path d="${list.map(poly).join("")}" fill="${FILLS[kind]}"/>`).join("");

    const cars = Object.entries(f.cars ?? {}).flatMap(([kind, list]) => list.map((shape) => {
      let c = corners(shape).map(spot);
      const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (far(c[0], c[1]) < far(c[1], c[2])) c = [c[1], c[2], c[3], c[0]];
      // Точка кузова: u вдоль, v поперёк
      const on = (u, v) => [0, 1].map((i) => n(c[0][i] + (c[1][i] - c[0][i]) * u + (c[3][i] - c[0][i]) * v)).join(" ");
      const glass = (p, q, in1, in2) => `M${on(p, in1)}L${on(q, in2)}L${on(q, 1 - in2)}L${on(p, 1 - in1)}Z`;
      return `<path d="M${on(0.06, 0)}L${on(0.94, 0)}L${on(1, 0.2)}L${on(1, 0.8)}L${on(0.94, 1)}L${on(0.06, 1)}L${on(0, 0.8)}L${on(0, 0.2)}Z" fill="${kind === "light" ? "#c8d2d6" : FILLS[kind]}"/><path d="${glass(0.27, 0.37, 0.1, 0.18)}${glass(0.84, 0.76, 0.14, 0.2)}" fill="${GLASS}"/>`;
    })).join("");
    const zones = Object.entries(f.zones ?? {}).filter(([kind]) => ZONES[kind] || look[kind]).map(([kind, list]) => `<path d="${list.map(poly).join("")}" fill="${ZONES[kind] ?? look[kind]}"/>`).join("");
    const steps = (f.stairs ?? []).map((s) => {
      const c = corners(s).map(spot);
      const [x0, x1, y0, y1] = [Math.min(...c.map((p) => p[0])), Math.max(...c.map((p) => p[0])), Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[1]))];
      let lines = "";
      if (Array.isArray(s[0])) return `<path d="${poly(s)}" fill="${look.stair}" stroke="${look.step}" stroke-width="1.2"/>`;
      const long = x1 - x0 > y1 - y0;
      for (let v = 5; v < (long ? x1 - x0 : y1 - y0) - 2; v += 5) lines += long ? `M${n(x0 + v)} ${y0}V${y1}` : `M${x0} ${n(y0 + v)}H${x1}`;
      return `<path d="${poly(s)}" fill="${look.stair}" stroke="${look.step}" stroke-width="1.2"/><path d="${lines}" stroke="${look.step}" stroke-width="1.2"/>`;
    }).join("");
    const lines = (f.walls ?? []).map((l) => `M${l.map((p) => spot(p).join(" ")).join("L")}`).join("");
    const pad = f.helipad && (() => {
      const [x, y] = spot(f.helipad);
      const r = f.helipad[2] * UNIT;
      return `<g fill="none" stroke="#5a5a5a" stroke-width="7"><circle cx="${x}" cy="${y}" r="${r}"/><path d="M${x - 14} ${y - 20}v40M${x + 14} ${y - 20}v40M${x - 14} ${y}h28"/></g>`;
    })();
    const traps = (f.traps ?? []).map((p) => {
      const [x, y] = spot(p);
      const spikes = Array.from({ length: 5 }, (_, i) => `M${n(x - 12 + i * 5)} ${y + 11}l2 -7l2 7Z`).join("");
      return `<rect x="${n(x - 17)}" y="${n(y - 17)}" width="34" height="34" fill="#6d6d6d" stroke="#262626" stroke-width="1.5"/><path d="M${n(x - 17)} ${y - 8.5}h34M${n(x - 17)} ${y}h34M${n(x - 8.5)} ${n(y - 17)}v34M${x} ${n(y - 17)}v34M${n(x + 8.5)} ${n(y - 17)}v34" stroke="#565656"/><path d="M${x} ${n(y - 13)}l10 17h-20Z" fill="#f4f4f4"/><path d="M${x} ${n(y - 7)}v6M${x} ${n(y + 1)}v1.6" stroke="#262626" stroke-width="2"/><path d="${spikes}" fill="#f4f4f4"/>`;
    }).join("");
    const hatch = (f.hatch ?? []).map((s) => `<path d="${poly(s)}" fill="#b9b9b9" stroke="#1d1d1d"/>`).join("");
    const key = `${id}-${name}`.replace(/[^\w-]+/g, "_");
    const thin = f.extra ? `<path d="${f.extra.map(poly).join("")}" fill="none" stroke="${EDGE}" stroke-width="2" stroke-dasharray="8 6"/>` : "";
    const level = Number(/\((-?\d+)\)/.exec(name)?.[1] ?? 0);
    return `<g id="${LAYER(name)}">${hull ? `<path class="hull" d="${poly(hull)}" fill="${hullOf(level)}" stroke="#3a3a3a" stroke-width="2"/>` : ""}<clipPath id="${key}"><path d="${floor}" clip-rule="evenodd"/></clipPath><path d="${floor}" fill="${look.floor}" fill-rule="evenodd"/>`
      + `<g clip-path="url(#${key})">${zones}${pad ?? ""}<g stroke="${EDGE}" stroke-width=".7">${stuff}${cars}</g>${steps}${traps}${hatch}</g>`
      + `<path d="${floor}${lines}" fill="none" stroke="${look.wall}" stroke-width="${n(look.line * UNIT)}" stroke-linejoin="round"/>${thin}</g>`;
  }));
  writeFileSync(join(CONTENT, "maps", `${id}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(wide)} ${n(tall)}">\n${groups.join("\n")}\n</svg>\n`);
  console.log(`${id}: этажей ${groups.length}, ${Math.round(groups.join("").length / 1024)} КБ`);
}
/** Имя слоя в SVG */
const LAYER = (name) => (name === "main" ? "Main" : name.replace(/[^\w-]+/g, "_"));

/** Адреса исходных картинок: сам набор карт после сборки на них уже не ссылается */
const SOURCES = (() => {
  const raw = JSON.parse(readFileSync(join(APP, ".cache/raw/mapconfig.json"), "utf8"));
  return Object.fromEntries(raw.flatMap((g) => g.maps.filter((m) => m.projection === "interactive").map((m) => [g.normalizedName, { main: m.tilePath, ...Object.fromEntries((m.layers ?? []).map((l) => [l.name, l.tilePath])) }])));
})();

const only = process.argv.slice(2);
await Promise.all(Object.entries(drawings).filter(([id]) => !only.length || only.includes(id)).map(([id, d]) => draw(id, d)));
