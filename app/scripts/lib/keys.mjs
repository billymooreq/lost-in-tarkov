// Значки ключей, которых нет в других базах: tarkov-database/keys. Тексты оттуда не берём: что открывает ключ, показывают метки.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { norm } from "./base3.mjs";
import { BASE } from "./paths.mjs";

const DIR = join(BASE, "keys");

/** Номер предмета и название → { icon } */
export function keysOf() {
  const out = new Map();
  if (!existsSync(DIR)) return out;
  for (const file of readdirSync(DIR).filter((f) => f.endsWith(".md") && f !== "Список ключей.md")) {
    for (const part of readFileSync(join(DIR, file), "utf8").replace(/\r/g, "").split(/^## /m).slice(1)) {
      const name = part.slice(0, part.indexOf("\n")).trim();
      const picture = /!\[[^\]]*\]\(<(Картинки\/Иконки\/([0-9a-f]{24})\.\w+)>\)/.exec(part);
      const key = { icon: picture && existsSync(join(DIR, picture[1])) ? join(DIR, picture[1]) : null };
      if (picture) out.set(picture[2], key);
      out.set(norm(name), key);
    }
  }
  return out;
}
