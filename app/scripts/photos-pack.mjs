// Собирает фото квестов в один файл `tarkov-info-photos.pack` (рядом с папкой app):
//
//   npm run photos:pack
//
// Берёт третью базу, снимки труднонаходимых мест из второй и фото меток из четвёртой. Каждое фото лежит дважды: крупное для просмотра
// и уменьшенное для страницы. Сжатое остаётся в app/.cache/photos, повторный запуск трогает только новое.
// Если ничего не изменилось, файл остаётся прежним до байта: тогда и установщик не копирует его заново.
//
// Формат: "TIPHOT1\n", u32 длина заголовка, заголовок JSON { built, digest, count },
// count записей по 20 байт (хеш имени FNV-1a u64, начало u64, длина u32) по возрастанию хеша, дальше сами WebP.
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { mkdir, open, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { photoPath } from "./lib/base4.mjs";
import { fnv, names } from "./lib/packed.mjs";
import { APP, BASE2, DATA, DEV, ROOT } from "./lib/paths.mjs";
import { pictures } from "./lib/pictures.mjs";

const target = join(ROOT, "tarkov-info-photos.pack");
const cache = join(APP, ".cache/photos");
/** Стрелки и подписи на снимках при таком сжатии читаются, а вес втрое меньше */
const LARGE = { side: 1920, quality: 76 };
/** Снимки мест из четвёртой базы: их больше тысячи, поэтому чуть меньше */
const PLACE = { side: 1600, quality: 74 };
const SMALL = { width: 728, quality: 74 };
const PARALLEL = 6;
sharp.concurrency(1);

const quests = JSON.parse(await readFile(join(DATA, "quests.json"), "utf8")).quests;
const spots = new Set(quests.flatMap((q) => [...q.goals, ...(q.more ?? [])]).flatMap((g) => g.places ?? []).flatMap((p) => p.shots ?? []).filter((name) => name.startsWith("2/")));
const jobs = [...[...pictures].map(([name, file]) => [`3/${name}`, file]), ...[...spots].map((name) => [name, join(BASE2, name.slice(2))]), ...JSON.parse(await readFile(join(DEV, "photos4.json"), "utf8")).map(([name, file]) => [name, photoPath(file)])];
await mkdir(cache, { recursive: true });

/** Ночные снимки мест бывают почти чёрными: такие осветляем, иначе на них ничего не видно */
const NIGHT = { mean: 20, aim: 48, most: 3.2 };
async function light(name, file) {
  if (!name.startsWith("4/")) return 1;
  const { channels } = await sharp(file).resize(200).greyscale().stats();
  return channels[0].mean < NIGHT.mean ? Math.round(Math.min(NIGHT.most, NIGHT.aim / channels[0].mean) * 10) / 10 : 1;
}
async function compress(name, file) {
  const { size, mtimeMs } = statSync(file);
  const made = async (kind, make) => {
    const key = createHash("sha1").update(`${name}|${size}|${Math.round(mtimeMs)}|${kind}`).digest("hex");
    const path = join(cache, `${key}.webp`);
    if (existsSync(path)) return readFile(path);
    const body = await make();
    await writeFile(path, body);
    return body;
  };
  // Обложки нужны только маленькими: в списке и в углу карточки
  const cover = name.endsWith("/cover");
  const { side, quality } = name.startsWith("4/") ? PLACE : LARGE;
  const lift = await light(name, file);
  const read = () => (lift > 1 ? sharp(file).rotate().removeAlpha().linear(lift, 0) : sharp(file).rotate());
  const night = lift > 1 ? `x${lift}` : "";
  const large = cover ? null : await made(`l${side}q${quality}${night}`, () => read().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true }).webp({ quality, effort: 5, smartSubsample: true }).toBuffer());
  const small = await made(cover ? "c240" : `s${SMALL.width}q${SMALL.quality}${night}`, () => read().resize({ width: cover ? 240 : SMALL.width, withoutEnlargement: true }).webp({ quality: SMALL.quality, effort: 5 }).toBuffer());
  return [...(large ? [[name, large]] : []), [`${name}?s`, small]];
}

const results = new Array(jobs.length);
let next = 0;
let done = 0;
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await compress(...jobs[i]);
      if (++done % 400 === 0) console.log(`  ${done} из ${jobs.length}`);
    }
  }),
);

const entries = results.flat().map(([name, body]) => ({ hash: fnv(name), body })).sort((a, b) => (a.hash < b.hash ? -1 : 1));
for (let i = 1; i < entries.length; i++) if (entries[i].hash === entries[i - 1].hash) throw new Error("два имени с одним хешем, поменяйте способ именования");
const sum = createHash("sha1");
for (const { hash, body } of entries) sum.update(String(hash)).update(body);
const digest = sum.digest("hex");

/** Прежний пакет годится, если в нём то же самое и он цел */
const good = (path) => {
  try {
    const pack = names(path);
    return pack.digest === digest && !pack.broken;
  } catch {
    return false;
  }
};
const same = existsSync(target) && good(target);
const total = entries.reduce((a, e) => a + e.body.length, 0);
if (same) console.log("Фото не изменились, пакет прежний");
else {
  const header = Buffer.from(JSON.stringify({ built: new Date().toISOString().slice(0, 10), digest, count: entries.length }));
  const head = Buffer.alloc(12 + header.length + entries.length * 20);
  head.write("TIPHOT1\n", 0, "latin1");
  head.writeUInt32LE(header.length, 8);
  header.copy(head, 12);
  let from = head.length;
  entries.forEach(({ hash, body }, i) => {
    const at = 12 + header.length + i * 20;
    head.writeBigUInt64LE(hash, at);
    head.writeBigUInt64LE(BigInt(from), at + 8);
    head.writeUInt32LE(body.length, at + 16);
    from += body.length;
  });
  // Свой временный файл у каждого запуска: два сразу писали бы друг поверх друга
  const draft = `${target}.${process.pid}.tmp`;
  const file = await open(draft, "w");
  for (const body of [head, ...entries.map((e) => e.body)]) for (let at = 0; at < body.length; ) at += (await file.write(body, at)).bytesWritten;
  await file.close();
  if (!good(draft)) throw new Error(`пакет записан с ошибкой: ${draft}`);
  await rename(draft, target);
}
console.log(`${target}\n${(total / 1048576).toFixed(1)} МБ, фото ${jobs.length}`);
