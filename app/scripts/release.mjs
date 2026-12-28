// Выпуск: свежие данные и гайды, проверки, тесты, установщик.
//
//   npm run release              всё по порядку
//   npm run release -- offline   то же из уже скачанного
//
// На первой ошибке останавливается и говорит, что делать. В интернет ничего не выкладывает.
import { createHash } from "node:crypto";
import { closeSync, createReadStream, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { APP, ROOT } from "./lib/paths.mjs";
import { node, run, stop } from "./lib/run.mjs";

const offline = process.argv[2] === "offline";
// Программа и данные без фото, карт и значков. Больше: значит, внутрь попало лишнее
const LIMIT = 15 * 1024 * 1024;
const PACKS = { photos: ["tarkov-info-photos.pack", "TIPHOT1", "npm run photos:pack"], maps: ["tarkov-info-maps.pack", "TIPACK1", "npm run maps:pack"] };
const text = (path) => readFileSync(join(APP, path), "utf8");
const bin = (name) => [process.execPath, [join(APP, "node_modules", name)]];

/** Отпечаток пакета: по нему установщик решает, копировать ли его заново */
const digest = (file) => new Promise((ok, fail) => {
  const hash = createHash("sha1");
  createReadStream(file).on("data", (part) => hash.update(part)).on("end", () => ok(hash.digest("hex"))).on("error", fail);
});

try {
  const version = JSON.parse(text("package.json")).version;
  const others = [JSON.parse(text("src-tauri/tauri.conf.json")).version, /^version = "(.+)"/m.exec(text("src-tauri/Cargo.toml"))[1]];
  if (others.some((v) => v !== version)) stop(`Версии не совпадают: package.json ${version}, tauri.conf.json ${others[0]}, Cargo.toml ${others[1]}`);
  console.log(`Выпуск ${version}`);

  run("Данные", ...node("data-update.mjs", ...(offline ? ["offline"] : [])));
  if (!offline) run("Условия выходов: сверка с вики", ...node("conditions-check.mjs"));
  const [command, args] = bin("svelte-check/bin/svelte-check");
  run("Проверка типов", command, [...args, "--tsconfig", "./tsconfig.json"]);
  const vitest = bin("vitest/vitest.mjs");
  run("Тесты интерфейса и данных", vitest[0], [...vitest[1], "run"]);
  run("Тесты программы", "cargo", ["test", "-q", "--lib"], join(APP, "src-tauri"));

  const lines = [];
  let packed = 0;
  for (const [name, [file, magic, how]] of Object.entries(PACKS)) {
    const path = join(ROOT, file);
    const size = statSync(path, { throwIfNoEntry: false })?.size;
    if (!size) stop(`Нет пакета ${file}. Собрать его: ${how}`);
    const start = Buffer.alloc(magic.length), handle = openSync(path, "r");
    readSync(handle, start);
    closeSync(handle);
    if (start.toString("latin1") !== magic) stop(`Пакет ${file} повреждён. Собрать заново: ${how}`);
    packed += size;
    lines.push(`!define ${name.toUpperCase()}_PACK "${path}"`, `!define ${name.toUpperCase()}_MARK "${await digest(path)}"`);
  }
  // Пути сборочного компьютера, в git не попадает
  writeFileSync(join(APP, "src-tauri/packs.nsh"), `\ufeff${lines.join("\n")}\n`);

  const setup = join(APP, "src-tauri/target/release/bundle/nsis", `Lost in Tarkov_${version}_x64-setup.exe`);
  rmSync(setup, { force: true });
  const tauri = bin("@tauri-apps/cli/tauri.js");
  run("Сборка установщика", tauri[0], [...tauri[1], "build"]);

  run("Запрещённые вызовы Windows", ...node("safety.mjs"));

  const data = join(APP, "src-tauri/data");
  const pictures = ["photos", "icons"].reduce((sum, dir) => sum + readdirSync(join(data, dir)).reduce((n, f) => n + statSync(join(data, dir, f)).size, 0), 0);
  const size = statSync(setup).size;
  const mb = (n) => (n / 1048576).toFixed(1).replace(".", ",");
  if (size - pictures - packed > LIMIT) stop(`Установщик без картинок ${mb(size - pictures - packed)} МБ, а должен быть не больше ${mb(LIMIT)}`);
  if (size < packed * 0.9) stop("В установщик не попали пакеты фото и карт");
  console.log(`\nГотово: ${setup}\n${mb(size)} МБ, из них пакеты фото и карт ${mb(packed)} МБ, фото выходов и значки ${mb(pictures)} МБ`);
} catch (error) {
  stop(error.message);
}
