// Фото третьей базы: где лежат и какого размера. Размеры нужны заранее, чтобы страница не прыгала при загрузке.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { APP, BASE3 } from "./paths.mjs";

const cache = join(APP, ".cache/sizes.json");
const known = existsSync(cache) ? JSON.parse(readFileSync(cache, "utf8")) : {};
const files = new Map();
const sizes = new Map();
for (const dir of readdirSync(join(BASE3, "img"), { withFileTypes: true })) {
  if (!dir.isDirectory() || dir.name === "items") continue;
  for (const file of readdirSync(join(BASE3, "img", dir.name))) files.set(`${dir.name}/${file.replace(/\.\w+$/, "")}`, join(BASE3, "img", dir.name, file));
}
// Вместо обложки у нескольких записей лежит логотип чужого сайта: в программу он не идёт
const LOGO = "2cabf4261a864305956f00e5e9d7f3d5a84298f9";
for (const [name, path] of files) if (name.endsWith("/cover") && createHash("sha1").update(readFileSync(path)).digest("hex") === LOGO) files.delete(name);
let changed = false;
await Promise.all(
  [...files].map(async ([name, path]) => {
    const stamp = statSync(path).size;
    if (known[name]?.[2] !== stamp) {
      const { width, height } = await sharp(path).metadata();
      known[name] = [width, height, stamp];
      changed = true;
    }
    sizes.set(name, known[name].slice(0, 2));
  }),
);
if (changed) {
  mkdirSync(dirname(cache), { recursive: true });
  writeFileSync(cache, JSON.stringify(known));
}

/** «slug/01» или «slug/cover» → путь к файлу */
export const pictures = files;
export const sizeOf = (slug, name) => sizes.get(`${slug}/${name}`) ?? null;
