// Настройки игрока. Лежат в localStorage: у обоих окон он общий.
import { type Lang, systemLang } from "./i18n.svelte";
import type { Kind } from "./kinds";
import { DEFAULTS } from "./raid/hotkeys";
import { HOME, NO_FILTER, QUEST_TABS, type View } from "./tabs";

export interface Settings {
  lang: Lang;
  /** выбранный вариант для карт, где их несколько */
  variants: Record<string, string>;
  hidden: Kind[];
  panelOpen: boolean;
  /** то же в отдельном окне карты */
  panelApart: boolean;
  /** какие квесты, кроме «Делаю сейчас», видны на карте */
  spots: { open: boolean; other: boolean };
  /** свёрнутые разделы списка */
  folded: string[];
  /** отдельная карта показывает места открытого квеста */
  follow: boolean;
  /** квесты, у которых на карте видны все этапы сразу */
  allStages: string[];
  /** что включено на карте: виды лута, ящиков, дверей. Общее для всех карт */
  kinds: string[];
  /** всё это спрятано одной кнопкой, выбор остался */
  kindsOff: boolean;
  /** развёрнутые разделы этого списка, all: сам список */
  kindsOpen: string[];
  /** клавиши «режима рейда»: только карта и вся программа */
  raidMap: string;
  raidApp: string;
  /** насколько плотные поверх игры рисунок карты и панели, проценты */
  seeMap: number;
  seeApp: number;
  /** номер вида настроек: 1 с 0.10.1, до неё карта по умолчанию была бледной */
  form: number;
}

/** Совсем невидимым окно сделать нельзя */
export const SEE = { from: 25, to: 100, map: 100, app: 80 } as const;

const KEY = "settings";
const defaults = (): Settings => ({ lang: systemLang(), variants: {}, hidden: [], panelOpen: true, panelApart: true, spots: { open: false, other: false }, folded: [], follow: true, allStages: [], kinds: [], kindsOff: false, kindsOpen: ["all"], raidMap: DEFAULTS.map, raidApp: DEFAULTS.app, seeMap: SEE.map, seeApp: SEE.app, form: 1 });

export function readSettings(text: string | null): Settings {
  const all = defaults();
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse(text ?? "{}") ?? {};
  } catch {
    // повреждённые настройки просто сбрасываем
  }
  // В 0.10.0 сами собой стояли 55%: это не выбор игрока
  if (!saved.form && saved.seeMap === 55) delete saved.seeMap;
  // Только свои поля и всегда в одном порядке: по тексту видно, изменилось ли что-то
  return Object.fromEntries(Object.entries(all).map(([key, value]) => [key, saved[key as keyof Settings] ?? value])) as unknown as Settings;
}
export const settingsText = () => localStorage.getItem(KEY);
export function saveSettings(settings: Settings) {
  const text = JSON.stringify(settings);
  if (text !== settingsText()) localStorage.setItem(KEY, text);
}
/** Другое окно что-то изменило */
export const onSettings = (changed: (text: string | null) => void) => addEventListener("storage", (event) => event.key === KEY && changed(event.newValue));

/** Версии до 0.5.0 вкладок не знали и держали открытую страницу в настройках */
export function viewBefore(text: string | null): View {
  try {
    const old = JSON.parse(text ?? "{}") ?? {};
    return {
      ...HOME, screen: old.screen === "quests" ? "quests" : "maps", map: typeof old.map === "string" ? old.map : null, tab: QUEST_TABS.find((tab) => tab === old.questTab) ?? "tree",
      filter: { ...NO_FILTER, ...old.list },
    };
  } catch {
    return HOME;
  }
}
