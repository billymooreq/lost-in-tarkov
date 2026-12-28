// Защита от бана: программа не связана с игрой никак. Ищет запрещённые вызовы Windows в нашем коде, в библиотеках со своими
// правками и в готовом exe (таблица импорта и имена внутри файла: функцию можно взять и по имени).
//
//   npm run safety          код и готовый exe
//   npm run safety -- list  ещё и полный список того, что exe просит у Windows
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { importsOf } from "./lib/imports.mjs";
import { APP } from "./lib/paths.mjs";

/** Имя → почему нельзя */
export const FORBIDDEN = {
  "ставит хуки": ["SetWindowsHookEx", "SetWinEventHook", "CallNextHookEx"],
  "следит за клавиатурой и мышью": ["GetAsyncKeyState", "GetKeyboardState", "RegisterRawInputDevices", "GetRawInputData", "GetRawInputBuffer", "BlockInput", "AttachThreadInput"],
  "нажимает и двигает мышь сама": ["SendInput", "keybd_event", "mouse_event", "SetCursorPos", "ClipCursor", "InjectTouchInput", "InjectSyntheticPointerInput"],
  "перебирает чужие процессы": ["CreateToolhelp32Snapshot", "Process32First", "Process32Next", "Module32First", "Module32Next", "Toolhelp32ReadProcessMemory", "EnumProcesses", "EnumProcessModules", "WTSEnumerateProcesses", "QueryFullProcessImageName", "GetModuleFileNameEx"],
  "лезет в чужую память": ["ReadProcessMemory", "WriteProcessMemory", "VirtualAllocEx", "VirtualProtectEx", "CreateRemoteThread", "NtReadVirtualMemory", "NtWriteVirtualMemory", "QueueUserAPC", "DebugActiveProcess", "SetThreadContext"],
  "ищет чужие окна": ["EnumWindows", "FindWindowA", "FindWindowW", "GetWindowThreadProcessId", "WindowFromPoint", "RealGetWindowClass"],
  "снимает экран": ["BitBlt", "PrintWindow", "CreateDCW", "GetWindowDC", "DwmRegisterThumbnail", "DuplicateOutput"],
  "прячется": ["SetWindowDisplayAffinity", "NtSetInformationThread"],
  "просит лишних прав и драйверы": ["AdjustTokenPrivileges", "LookupPrivilegeValue", "CreateService", "StartService", "OpenSCManager", "NtLoadDriver", "DeviceIoControl"],
};
/** Что из этого есть в готовом exe и почему это не о том: имя → объяснение. Пополнять, только разобравшись, кто и зачем зовёт */
export const EXPLAINED = {
  GetKeyboardState: "tao: раскладка и Shift для букв, набранных в нашем же окне. Чужих нажатий не видит, в отличие от GetAsyncKeyState",
  GetWindowDC: "muda: рисует полосу меню своего окна. Меню у нас нет, код не выполняется",
};

const names = Object.values(FORBIDDEN).flat();
const why = (name) => Object.entries(FORBIDDEN).find(([, list]) => list.includes(name))[0];
/** Суффиксы Windows: W, A, Ex */
const finder = new RegExp(`(?<![A-Za-z0-9_])(${names.join("|")})(Ex)?[AW]?(?![A-Za-z0-9_])`, "g");

export function inText(text) {
  return [...text.matchAll(finder)].map((m) => m[1]);
}
const bare = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
/** Свой код и библиотеки, которые мы правим */
export function inSources() {
  const found = [];
  for (const dir of ["src-tauri/src", "src-tauri/vendor", "src"]) {
    for (const file of readdirSync(join(APP, dir), { recursive: true })) {
      if (!/\.(rs|ts|svelte)$/.test(file)) continue;
      for (const name of new Set(inText(bare(readFileSync(join(APP, dir, file), "utf8")))))
        if (!(dir.endsWith("vendor") && EXPLAINED[name])) found.push(`${dir}/${file.replaceAll("\\", "/")}: ${name} (${why(name)})`);
    }
  }
  if (/ToolHelp|ProcessStatus.*Module|HookProc/.test(readFileSync(join(APP, "src-tauri/Cargo.toml"), "utf8"))) found.push("src-tauri/Cargo.toml: ToolHelp");
  return found;
}
/** Готовая программа: импорты и строки с именами */
export function inExe(file) {
  const imports = importsOf(file);
  const listed = new Set(inText(imports.map((line) => line.split("!")[1]).join("\n")));
  const strings = new Set(inText(readFileSync(file).toString("latin1")));
  const found = [...new Set([...listed, ...strings])].filter((name) => !EXPLAINED[name]);
  return { imports, found: found.map((name) => `${listed.has(name) ? "импорт" : "имя внутри файла"} ${name} (${why(name)})`) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const exe = process.env.TARKOV_EXE ?? join(APP, "src-tauri/target/release/Lost in Tarkov.exe");
  const bad = inSources();
  if (existsSync(exe)) {
    const { imports, found } = inExe(exe);
    bad.push(...found.map((line) => `Lost in Tarkov.exe: ${line}`));
    if (process.argv.includes("list")) console.log(imports.join("\n"));
    console.log(`Программа от ${statSync(exe).mtime.toLocaleString("ru")}: ${imports.length} вызовов Windows`);
  } else console.log("Готовой программы нет, проверен только код");
  if (bad.length) {
    console.error(`Есть запрещённое:\n${bad.join("\n")}`);
    process.exit(1);
  }
  console.log(`Запрещённых вызовов нет. Похожее, но не о том:\n${Object.entries(EXPLAINED).map(([name, text]) => `  ${name}: ${text}`).join("\n")}`);
}
