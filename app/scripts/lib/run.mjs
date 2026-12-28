import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { APP } from "./paths.mjs";

const env = { ...process.env, PATH: `${process.env.PATH}${delimiter}${join(homedir(), ".cargo", "bin")}` };
export function run(title, command, args, cwd = APP) {
  console.log(`\n— ${title}`);
  try {
    execFileSync(command, args, { cwd, env, stdio: "inherit" });
  } catch {
    throw new Error(`Остановился на шаге «${title}», причина написана выше.`);
  }
}
export const node = (script, ...args) => [process.execPath, [join(APP, "scripts", script), ...args]];
export function stop(message) {
  console.error(`\nНе получилось. ${message}`);
  process.exit(1);
}
