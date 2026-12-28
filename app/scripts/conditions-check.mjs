// Сверяет условия выходов с вики: какие страницы изменились и что именно поменялось в таблицах.
//
//   npm run conditions:check            показать изменения, ничего не менять
//   npm run conditions:check -- accept  отметить как проверенные страницы, в таблицах которых ничего не поменялось
//   npm run conditions:check -- accept "The Lab"  отметить страницу, изменения которой уже внесены руками
import { readFileSync, writeFileSync } from "node:fs";
import { clean, fetchPage, parseTables } from "./wiki.mjs";

const FILE = new URL("../src-tauri/data/conditions.json", import.meta.url);
const [mode, ...accepted] = process.argv.slice(2);
const records = JSON.parse(readFileSync(FILE, "utf8"));
const titleOf = (record) => decodeURIComponent(record.wiki.split("/wiki/")[1]).replace(/_/g, " ");

/** Содержимое страницы по строкам: таблицы выходов и переходов, а если их нет, весь текст */
function rows(text) {
  const tables = parseTables(text);
  if (tables.length) return new Map(tables.map((r) => [`${r.kind}: ${r.name}`, JSON.stringify(r.cells, null, 1)]));
  return new Map(text.split("\n").map(clean).filter(Boolean).map((line) => [line, line]));
}

const pages = Map.groupBy(records, titleOf);
let changed = 0;
let touched = false;
const results = await Promise.all(
  [...pages].map(async ([page, list]) => {
    const revid = Math.min(...list.map((r) => r.revid));
    const now = await fetchPage({ page });
    return { page, list, revid, now, old: now.revid === revid ? null : await fetchPage({ revid }) };
  }),
);
for (const { page, list, revid, now, old } of results) {
  if (!old) {
    console.log(`${page}: без изменений (правка ${revid})`);
    continue;
  }
  const [before, after] = [rows(old.text), rows(now.text)];
  const diff = [...new Set([...before.keys(), ...after.keys()])].filter((k) => before.get(k) !== after.get(k));
  console.log(`${page}: правка ${revid} → ${now.revid}, ${diff.length ? "ТАБЛИЦЫ ИЗМЕНИЛИСЬ" : "в таблицах ничего не поменялось"}`);
  for (const key of diff) {
    if (!before.has(key)) console.log(`  + ${key}\n    ${after.get(key)}`);
    else if (!after.has(key)) console.log(`  - ${key}`);
    else console.log(`  ~ ${key}\n    было:  ${before.get(key)}\n    стало: ${after.get(key)}`);
  }
  if (mode === "accept" && (!diff.length || accepted.includes(page))) {
    for (const record of list) Object.assign(record, { revid: now.revid, checked: new Date().toISOString().slice(0, 10) });
    touched = true;
    console.log("  отмечено как проверенное");
  } else if (diff.length) changed++;
}
if (touched) {
  const json = JSON.stringify(records, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, "[$1, $2, $3]");
  writeFileSync(FILE, json + "\n");
}
console.log(changed ? `Нужно посмотреть страниц: ${changed}` : "Условия соответствуют вики");
process.exitCode = changed ? 1 : 0;
