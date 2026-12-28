// Этажи, которые источник отдаёт картинкой: ровный кусок этажа в метрах дома. Нужно только скрипту floors-trace.mjs
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { APP } from "./paths.mjs";
import { turn } from "./plan.mjs";

sharp.cache(false);
const TILE = 256;
const DIR = (map, floor, zoom) => join(APP, ".cache/tiles/assets.tarkov.dev/maps", map, floor, String(zoom));

/** Кусок [x0, y0, x1, y1] в осях дома, scale точек на метр. Прозрачно там, где пола нет */
export async function cut(m, floor, zoom, deg, [x0, y0, x1, y1], scale) {
  const px = (2 ** zoom * TILE) / m.tileSize / (1 / Math.abs(m.transform[0]));
  const mid = turn([(x0 + x1) / 2, (y0 + y1) / 2], deg);
  const [W, H] = [x1 - x0, y1 - y0];
  const half = Math.ceil((Math.hypot(W, H) / 2) * px) + 4;
  const [L, T, Q] = [Math.round(mid[0] * px) - half, Math.round(mid[1] * px) - half, half * 2];
  const dir = DIR(m.id, floor, zoom);
  const tiles = [];
  for (let x = Math.floor(L / TILE); x * TILE < L + Q; x++) for (let y = Math.floor(T / TILE); y * TILE < T + Q; y++) {
    if (!existsSync(join(dir, String(x)))) continue;
    const file = readdirSync(join(dir, String(x))).find((f) => parseInt(f) === y);
    if (!file) continue;
    const input = join(dir, String(x), file);
    // Пустые плитки источник отдаёт крошечными картинками или текстом
    if ((await sharp(input).metadata().catch(() => null))?.width === TILE) tiles.push({ input, left: x * TILE - L + TILE, top: y * TILE - T + TILE });
  }
  const size = Q + TILE * 2;
  const all = await sharp({ create: { width: size, height: size, channels: 4, background: "#0000" } }).composite(tiles).raw().toBuffer();
  const square = await sharp(all, { raw: { width: size, height: size, channels: 4 } }).extract({ left: TILE, top: TILE, width: Q, height: Q }).raw().toBuffer();
  const flat = await sharp(square, { raw: { width: Q, height: Q, channels: 4 } }).rotate(-deg, { background: "#0000" }).raw().toBuffer({ resolveWithObject: true });
  const [w, h] = [Math.round(W * px), Math.round(H * px)];
  const out = sharp(flat.data, { raw: { width: flat.info.width, height: flat.info.height, channels: 4 } }).extract({ left: Math.round((flat.info.width - w) / 2), top: Math.round((flat.info.height - h) / 2), width: w, height: h });
  return (await out.resize(Math.round(W * scale), Math.round(H * scale), { fit: "fill" }).raw().toBuffer({ resolveWithObject: true }));
}
