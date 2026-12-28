// Значки предметов и портреты торговцев: лежат в самой программе (src-tauri/data/icons).
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { GIVERS, PAGES, treeData } from "./lib/base3.mjs";
import { DATA, DEV } from "./lib/paths.mjs";

const dir = join(DATA, "icons");
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const jobs = Object.entries(JSON.parse(readFileSync(join(DEV, "icons.json"), "utf8")));
for (const [name, file] of Object.entries(treeData().tr)) jobs.push([`trader-${GIVERS[name]}`, join(PAGES, "иконки", file)]);
const empty = [];
await Promise.all(
  jobs.map(async ([name, file]) => {
    // В базе бывает совсем пустая картинка: тогда у предмета общий значок
    const { channels } = await sharp(file).stats();
    if (channels.every((c) => c.max === 0)) return empty.push(name);
    const side = name.startsWith("trader-") ? 432 : 168;
    writeFileSync(join(dir, `${name}.webp`), await sharp(file).resize({ width: side, height: side, fit: "inside", withoutEnlargement: true }).webp({ quality: 82, effort: 5 }).toBuffer());
  }),
);
if (empty.length) {
  const path = join(DATA, "items.json");
  const items = JSON.parse(readFileSync(path, "utf8"));
  for (const id of empty) delete items[id]?.icon;
  writeFileSync(path, JSON.stringify(items));
  console.log(`Пустая картинка в базе: ${empty.map((id) => items[id]?.ru ?? id).join(", ")}`);
}
const size = jobs.filter(([name]) => !empty.includes(name)).reduce((a, [name]) => a + statSync(join(dir, `${name}.webp`)).size, 0);
console.log(`Значков ${jobs.length}, ${(size / 1048576).toFixed(1)} МБ`);
