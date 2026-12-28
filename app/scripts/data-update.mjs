// Обновляет всё, что вшивается в программу, и проверяет, что набор цел:
//
//   npm run data:update              скачать источники и собрать
//   npm run data:update -- offline   собрать из уже скачанного
//
// Если что-то скачалось не полностью или не прошло проверку, прежний набор остаётся на месте.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { APP, BASE, BASE3, BASE4, CONTENT, DATA, RAW } from "./lib/paths.mjs";
import { node, run, stop } from "./lib/run.mjs";

try {
  if (!existsSync(BASE)) stop("Нет папки tarkov-database: тексты квестов и фото выходов берутся из неё");
  if (!existsSync(BASE3)) stop("Нет папки tarkov-database 3: карточки, дерево и фото квестов берутся из неё");
  if (!existsSync(BASE4)) stop("Нет папки tarkov-database 4: места предметов и метки карт берутся из неё");
  if (process.argv[2] !== "offline") run("Скачиваю источники", ...node("download.mjs"));
  run("Карты и выходы", "cargo", ["run", "-q", "--example", "bundle", "--", RAW, join(CONTENT, "maps"), DATA], join(APP, "src-tauri"));
  run("Этажи домов", ...node("houses-build.mjs"));
  run("Фото выходов", ...node("photos-update.mjs"));
  run("Точки и связи квестов", ...node("quests-build.mjs"));
  run("Карточки, дерево и предметы", ...node("cards-build.mjs"));
  run("Где найти предметы", ...node("finds-build.mjs"));
  run("Значки", ...node("icons.mjs"));
  run("Пакет фото", ...node("photos-pack.mjs"));
} catch (error) {
  stop(error.message);
}
console.log("\nДанные собраны. Условия выходов сверяются с вики отдельно: npm run conditions:check");
