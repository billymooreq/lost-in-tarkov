// «Режим рейда»: включён ли он и какие клавиши заняты. Само окно и клавиши в Rust, здесь его отражение.
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { type RaidStatus, raidHide, raidKeys, raidPress, raidSeen, raidSet, raidStatus } from "../api";
import { flush, raid, setView, settings } from "../app.svelte";
import { codeOf, isPressed, isTyping, type RaidView } from "./hotkeys";

let status = $state.raw<RaidStatus>({ on: false, busy: [], view: null, number: 0 });
/** Режим только что включили: рядом с выключателем напоминание о клавишах */
let fresh = $state(false);
let timer = 0;
export const raidMode = {
  get on() {
    return status.on;
  },
  get busy() {
    return status.busy;
  },
  get fresh() {
    return fresh;
  },
};
const keys = (): [string, string] => [settings.raidMap, settings.raidApp];

export async function toggleRaid() {
  const on = !status.on;
  // Окно начнёт с того, что открыто здесь
  await flush();
  if (on) await raidKeys(keys());
  status = await raidSet(on);
  clearTimeout(timer);
  fresh = status.on;
  timer = window.setTimeout(() => (fresh = false), 7000);
}
/** Клавиши поменяли: заодно узнаём, свободны ли они */
export const sendKeys = async () => void (status = await raidKeys(keys()));

/** Нажатие в своём окне. Закрываем, когда клавишу отпустили: иначе её повтор достался бы игре */
let armed: RaidView | "escape" | null = null;
/** Esc: окно уйдёт, когда его отпустят */
export const hideOnRelease = () => void (armed = "escape");
/** В настройках выбирают новую клавишу */
export const picking = { on: false };
const wanted = (event: KeyboardEvent): RaidView | null => {
  const typing = isTyping(event.target);
  return isPressed(settings.raidMap, event, typing) ? "map" : isPressed(settings.raidApp, event, typing) ? "app" : null;
};
function down(event: KeyboardEvent) {
  if (!status.on || picking.on) return;
  const view = wanted(event);
  if (!view) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat) return;
  if (raid && status.view === view) armed = view;
  else void flush().then(() => raidPress(view));
}
function up(event: KeyboardEvent) {
  const view = armed;
  if (view === "escape") {
    if (event.key !== "Escape") return;
    armed = null;
    return void raidHide();
  }
  if (!view || event.code !== codeOf(view === "map" ? settings.raidMap : settings.raidApp)) return;
  armed = null;
  void raidPress(view);
}

/** Одинаково во всех окнах. Возвращает, как отписаться */
export function watchRaid() {
  const win = getCurrentWebviewWindow();
  const stop = [win.listen<RaidStatus>("raid", ({ payload }) => (status = payload))];
  addEventListener("keydown", down, true);
  addEventListener("keyup", up, true);
  addEventListener("blur", () => (armed = null));
  if (raid) {
    stop.push(
      win.listen<RaidView>("raid-show", ({ payload }) => setView(payload)),
      win.listen<number>("raid-alive", ({ payload }) => void raidSeen(payload)),
    );
  }
  void Promise.all(stop).then(raidStatus).then((now) => {
    status = now;
    if (raid && now.view) setView(now.view);
    if (raid) void raidSeen(now.number);
  });
}
/** Страница сломалась посреди показа: окно не должно остаться поверх игры */
export function guardRaid() {
  let broken = false;
  const fall = () => (broken = true);
  addEventListener("error", fall);
  addEventListener("unhandledrejection", fall);
  addEventListener("keydown", (event) => event.key === "Escape" && broken && void raidHide(), true);
}
