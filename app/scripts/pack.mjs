// Собирает рисунки больших карт в один файл `tarkov-info-maps.pack` (рядом с папкой app):
//
//   npm run maps:pack
//
// Только для себя: лицензия рисунков не выяснена, поэтому пакет не идёт ни в git, ни в установщик.
// Тайлы кладутся в WebP, одинаковые хранятся один раз, пустых нет. Скачанное остаётся в app/.cache/tiles,
// поэтому повторный запуск берёт из сети только новое.
//
// Формат: "TIPACK1\n", u32 длина заголовка, заголовок JSON { built, layers: [{ map, floor, max }], count },
// count записей по 24 байта (слой u16, z u16, x u32, y u32, начало u64, длина u32), дальше сами WebP.
// Начало считается от начала файла. Записи отсортированы по слою, z, x, y.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const app = fileURLToPath(new URL("..", import.meta.url));
const cache = join(app, ".cache/tiles");
const target = join(app, "../tarkov-info-maps.pack");
/** Тайлы, скачанные версией 0.2.0 */
const old = join(process.env.LOCALAPPDATA ?? "", "com.tarkovinfo.desktop/cache/tiles");
/** Самый крупный масштаб. 6-й от 5-го на глаз не отличается, а весит вчетверо больше */
const MAX = 5;
/** У этажей поверх векторной карты рисунок мелкий, им нужен и 6-й */
const MAX_FLOOR = 6;
const QUALITY = 62;
const PARALLEL = 24;

const { maps } = JSON.parse(await readFile(join(app, "src-tauri/data/mapset.json"), "utf8"));
const project = (m, [x, z]) => {
  const a = (m.rotation * Math.PI) / 180;
  const [sx, mx, sy, my] = m.transform;
  return [sx * (x * Math.cos(a) - z * Math.sin(a)) + mx, -sy * (x * Math.sin(a) + z * Math.cos(a)) + my];
};
function* range(m, z) {
  const [a, b] = m.bounds.map((p) => project(m, p));
  const step = m.tileSize / 2 ** z;
  const edge = (i) => [Math.max(0, Math.floor(Math.min(a[i], b[i]) / step)), Math.max(0, Math.ceil(Math.max(a[i], b[i]) / step) - 1)];
  const [[x0, x1], [y0, y1]] = [edge(0), edge(1)];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) yield [x, y];
}

const layers = [];
const jobs = [];
for (const m of maps) {
  const add = (floor, url, max) => {
    for (let z = m.minZoom; z <= max; z++) for (const [x, y] of range(m, z)) jobs.push({ layer: layers.length, z, x, y, url: url.replace("{z}", z).replace("{x}", x).replace("{y}", y) });
    layers.push({ map: m.id, floor, max });
  };
  if (m.tiles) add(null, m.tiles, Math.min(MAX, m.maxZoom));
  for (const f of m.floors) if (f.tiles) add(f.name, f.tiles, Math.min(m.svgFile ? MAX_FLOOR : MAX, m.maxZoom));
}
console.log(`Слоёв ${layers.length}, тайлов до проверки ${jobs.length}`);

let done = 0;
let fetched = 0;
/** Тайл с диска или из сети. Пустой Buffer: у источника его нет */
async function tile(url) {
  const path = join(cache, new URL(url).host, new URL(url).pathname);
  if (existsSync(path)) return readFile(path);
  const saved = join(old, new URL(url).pathname);
  let body = existsSync(saved) ? await readFile(saved) : null;
  for (let attempt = 0; !body?.length && attempt < 5; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (res.status === 404 || res.status === 403) body = Buffer.alloc(0);
      else if (res.ok) body = Buffer.from(await res.arrayBuffer());
      else throw new Error(`код ${res.status}`);
      fetched++;
      break;
    } catch (error) {
      if (attempt === 4) throw new Error(`${url}: ${error.message}`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
  return body;
}
async function compress(job) {
  const body = await tile(job.url);
  if (!body.length || body[0] === 0x3c) return null;
  const image = sharp(body);
  const { channels } = await image.stats();
  // Совсем прозрачный тайл рисовать незачем
  if (channels.length === 4 && channels[3].max === 0) return null;
  return image.webp({ quality: QUALITY, effort: 4 }).toBuffer();
}
const results = new Array(jobs.length);
let next = 0;
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await compress(jobs[i]);
      if (++done % 2000 === 0) console.log(`  ${done} из ${jobs.length}, скачано ${fetched}`);
    }
  }),
);

const blobs = [];
const seen = new Map();
let size = 0;
const records = [];
jobs.forEach((job, i) => {
  const body = results[i];
  if (!body) return;
  const hash = createHash("sha1").update(body).digest("hex");
  if (!seen.has(hash)) {
    seen.set(hash, [size, body.length]);
    blobs.push(body);
    size += body.length;
  }
  records.push([job.layer, job.z, job.x, job.y, ...seen.get(hash)]);
});
for (const [i, l] of layers.entries()) if (!records.some((r) => r[0] === i)) throw new Error(`пустой слой: ${l.map} ${l.floor ?? "основной"}`);
records.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
const header = Buffer.from(JSON.stringify({ built: new Date().toISOString().slice(0, 10), layers, count: records.length }));
const start = 12 + header.length + records.length * 24;
const head = Buffer.alloc(start);
head.write("TIPACK1\n", 0, "latin1");
head.writeUInt32LE(header.length, 8);
header.copy(head, 12);
records.forEach(([layer, z, x, y, offset, length], i) => {
  const at = 12 + header.length + i * 24;
  head.writeUInt16LE(layer, at);
  head.writeUInt16LE(z, at + 2);
  head.writeUInt32LE(x, at + 4);
  head.writeUInt32LE(y, at + 8);
  head.writeBigUInt64LE(BigInt(start + offset), at + 12);
  head.writeUInt32LE(length, at + 20);
});
await writeFile(target, Buffer.concat([head, ...blobs]));
console.log(`Готово: ${target}\n${((start + size) / 1048576).toFixed(1)} МБ, тайлов ${records.length}, разных ${blobs.length}, пустых ${jobs.length - records.length}`);
