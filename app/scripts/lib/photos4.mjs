// Фото четвёртой базы: каждое один раз. Если такое же уже есть в третьей, берём его.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { photoPath } from "./base4.mjs";
import { APP } from "./paths.mjs";
import { pictures, sizeOf } from "./pictures.mjs";

const cache = join(APP, ".cache/looks.json");
const known = existsSync(cache) ? JSON.parse(readFileSync(cache, "utf8")) : {};
const SIDE = 16;
/** Меньше такой разницы из 256 бывает только у одного и того же снимка в другом размере */
const SAME = 6;

async function look(path) {
  const { size, mtimeMs } = statSync(path);
  const key = `${path}|${size}|${Math.round(mtimeMs)}`;
  if (known[key]) return known[key];
  const { width, height } = await sharp(path).metadata();
  const px = await sharp(path).greyscale().resize({ width: SIDE + 1, height: SIDE, fit: "fill" }).raw().toBuffer();
  let bits = "";
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) bits += px[y * (SIDE + 1) + x] > px[y * (SIDE + 1) + x + 1] ? "1" : "0";
  return (known[key] = { w: width, h: height, bits, sha: createHash("sha1").update(readFileSync(path)).digest("hex") });
}
const differ = (a, b, limit) => {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++n > limit) return n;
  return n;
};
const alike = (a, b) => a.sha === b.sha || (Math.abs(a.w / a.h - b.w / b.h) < 0.02 && differ(a.bits, b.bits, SAME) <= SAME);

/** Имена файлов → { of(имя): [имя в пакете, ширина, высота], pack: имя → файл, report } */
export async function places(names) {
  const ours = [];
  const all = [];
  const queue = [...[...pictures].filter(([n]) => !n.endsWith("/cover")).map(([n, path]) => async () => ours.push({ n: `3/${n}`, size: sizeOf(...n.split("/")), ...(await look(path)) }))];
  const missing = names.filter((n) => !existsSync(photoPath(n)));
  queue.push(...names.filter((n) => !missing.includes(n)).map((n) => async () => all.push({ file: n, ...(await look(photoPath(n))) })));
  await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) await queue.pop()(); }));
  mkdirSync(dirname(cache), { recursive: true });
  writeFileSync(cache, JSON.stringify(known));

  ours.sort((a, b) => (a.n < b.n ? -1 : 1));
  // Из одинаковых оставляем самое крупное
  all.sort((a, b) => b.w - a.w || (a.file < b.file ? -1 : 1));
  const found = new Map();
  const pack = new Map();
  const kept = [];
  const report = { all: names.length, missing, inBase3: 0, twice: 0 };
  for (const x of all) {
    const old = ours.find((o) => alike(o, x));
    const twin = !old && kept.find((o) => alike(o, x));
    if (old) report.inBase3++;
    if (twin) report.twice++;
    if (old) found.set(x.file, [old.n, ...old.size]);
    else if (twin) found.set(x.file, found.get(twin.file));
    else {
      const name = `4/${createHash("sha1").update(x.file).digest("hex").slice(0, 12)}`;
      found.set(x.file, [name, x.w, x.h]);
      pack.set(name, x.file);
      kept.push(x);
    }
  }
  report.kept = kept.length;
  return { of: (name) => (name ? (found.get(name) ?? null) : null), pack, report };
}
