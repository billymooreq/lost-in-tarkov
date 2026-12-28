// Язык интерфейса и данных игры. Тексты лежат в src/locales, в коде их быть не должно.
import en from "../locales/en.json";
import ru from "../locales/ru.json";

export type Lang = "ru" | "en";
export type Key = keyof typeof ru;
/** Название из данных игры сразу на двух языках */
export type Text = Record<Lang, string>;

const LOCALES: Record<Lang, Record<Key, string>> = { ru, en };
export const LANGS: { id: Lang; label: string }[] = [
  { id: "ru", label: "Русский" },
  { id: "en", label: "English" },
];

export const systemLang = (locale = navigator.language): Lang =>
  /^ru\b/i.test(locale) ? "ru" : "en";

let current = $state<Lang>("en");

export const lang = () => current;
export function setLang(value: Lang) {
  current = value;
  document.documentElement.lang = value;
}

export function t(key: Key, params: Record<string, string | number> = {}): string {
  return LOCALES[current][key].replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ""));
}

export const pick = (text: Text) => text[current];

/** Чего нет по-английски, показываем по-русски и честно помечаем язык */
export const tongue = (text: string) => (current === "en" && /[\u0400-\u04ff]/.test(text) ? "ru" : undefined);
export const formatNumber = (value: number) => value.toLocaleString(current);

export const formatSize = (bytes: number) => t("size.mb", { value: formatNumber(Math.round(bytes / 1048576)) });

/** День из даты источника */
export const formatDay = (date: string) =>
  new Date(date).toLocaleDateString(current, { day: "numeric", month: "long", year: "numeric" });
