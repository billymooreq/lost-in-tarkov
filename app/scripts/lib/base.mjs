// Чтение базы пользователя (tarkov-database): файлы квестов и глав
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BASE } from "./paths.mjs";

const DIR = join(BASE, "quests");
export const hasBase = () => existsSync(DIR);
/** Поле может повторяться (лояльность к нескольким торговцам): значения через «; » */
const gather = (matches) => {
  const fields = {};
  for (const [, name, value] of matches) fields[name] = fields[name] ? `${fields[name]}; ${value.trim()}` : value.trim();
  return fields;
};
const SKIP = new Set(["Полезное"]);

/** { trader, name, text, slug, sections, fields, footer } по каждому файлу */
export function readBase() {
  const files = [];
  for (const trader of readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory() && !SKIP.has(d.name)).map((d) => d.name)) {
    for (const file of readdirSync(join(DIR, trader)).filter((f) => f.endsWith(".md"))) {
      const text = readFileSync(join(DIR, trader, file), "utf8").replace(/\r/g, "");
      const cut = text.lastIndexOf("\n---\n");
      const body = cut < 0 ? text : text.slice(0, cut);
      const footer = cut < 0 ? "" : text.slice(cut + 5);
      const sections = {};
      const [head, ...rest] = body.split(/\n(?=## )/);
      for (const part of rest) {
        const [, title, content] = /^## (.*)\n?([\s\S]*)$/.exec(part);
        sections[title.trim()] = content.trim();
      }
      const source = footer.split("\n").find((l) => /^(Прохождение|Текст):/.test(l)) ?? "";
      files.push({
        trader,
        file: file.replace(/\.md$/, ""),
        title: /^# (.*)$/m.exec(head)?.[1].trim() ?? file,
        slug: /tarkov\.dev\/task\/([^)\s]+)/.exec(footer)?.[1] ?? null,
        fields: gather([...head.matchAll(/^- \*\*(.+?):\*\* (.*)$/gm)]),
        order: rest.map((p) => /^## (.*)/.exec(p)[1].trim()),
        sections,
        wiki: /\]\((https:\/\/escapefromtarkov\.fandom\.com\/ru\/wiki\/[^)\s]+(?:\([^)]*\)[^)\s]*)?)\)/.exec(source)?.[1] ?? null,
        date: /Правка от (\d{4}-\d\d-\d\d)/.exec(source)?.[1] ?? null,
        license: /CC BY-NC-SA/.test(source),
        rewritten: /написано заново/i.test(footer),
      });
    }
  }
  return files;
}
export const list = (text) => (text ?? "").split("\n").map((l) => /^\s*- (.*)$/.exec(l)?.[1].trim()).filter(Boolean);
