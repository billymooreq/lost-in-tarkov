import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { formatDay, type Key, pick, setLang, systemLang, t } from "../src/lib/i18n.svelte";
import en from "../src/locales/en.json";
import ru from "../src/locales/ru.json";

beforeAll(() => vi.stubGlobal("document", { documentElement: {} }));

describe("языки", () => {
  it("в обоих файлах одни и те же тексты и подстановки", () => {
    expect(Object.keys(en)).toEqual(Object.keys(ru));
    const params = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(ru) as Key[]) {
      expect(params(en[key]), key).toEqual(params(ru[key]));
      expect(en[key], key).not.toMatch(/[а-яё]/i);
      expect(ru[key].trim() && en[key].trim(), key).toBeTruthy();
    }
  });

  it("каждый текст используется, а в коде интерфейса нет текстов на русском", () => {
    const files = (readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.(ts|svelte)$/.test(f)).map((f) => `src/${f}`);
    const code = files.map((f) => readFileSync(f, "utf8")).join("\n");
    for (const key of Object.keys(ru)) {
      const [group, name] = key.split(".");
      const direct = code.includes(`"${key}"`);
      const computed = code.includes(`t(\`${group}.\${`) && code.includes(name);
      expect(direct || computed, key).toBe(true);
    }
    const strings = code
      .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, "")
      .split("\n")
      .filter((line) => !/^\s*\/\/|report\(|"Русский"|toLowerCase|клавиши, а не текст/.test(line))
      .map((line) => line.replace(/\s\/\/ .*$/, ""));
    expect(strings.filter((line) => /[а-яё]/i.test(line))).toEqual([]);
  });

  it("при первом запуске берёт язык системы", () => {
    expect(systemLang("ru-RU")).toBe("ru");
    expect(systemLang("ru")).toBe("ru");
    expect(systemLang("en-US")).toBe("en");
    expect(systemLang("uk-UA")).toBe("en");
    expect(systemLang("run")).toBe("en");
  });

  it("переключается на ходу", () => {
    setLang("ru");
    expect(t("card.openMap", { name: "Лес" })).toBe("Открыть карту «Лес»");
    expect(pick({ ru: "Лес", en: "Woods" })).toBe("Лес");
    setLang("en");
    expect(t("card.openMap", { name: "Woods" })).toBe("Open Woods");
    expect(pick({ ru: "Лес", en: "Woods" })).toBe("Woods");
  });

  it("дата данных понятна на обоих языках", () => {
    setLang("en");
    expect(formatDay("2026-12-24T10:00:00Z")).toMatch(/December 24, 2026|24 December 2026/);
    setLang("ru");
    expect(formatDay("2026-12-24T10:00:00Z")).toMatch(/24 декабря 2026/);
  });
});
