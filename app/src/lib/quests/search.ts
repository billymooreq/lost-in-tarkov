// Поиск: на двух языках сразу, с опечатками и забытой раскладкой.
import type { Text } from "../i18n.svelte";
import type { Quest } from "./book";

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU = "йцукенгшщзхъфывапролджэячсмитьбюё"; // клавиши, а не текст
const swap = (s: string, from: string, to: string) => [...s].map((c) => to[from.indexOf(c)] ?? c).join("");

/** Сколько правок превращают word в начало text. Больше limit не считаем */
function distance(word: string, text: string, limit: number): number {
  const width = Math.min(text.length, word.length + limit);
  let before: number[] = [];
  let row = Array.from({ length: width + 1 }, (_, i) => i);
  for (let i = 1; i <= word.length; i++) {
    const next = [i];
    for (let j = 1; j <= width; j++) {
      const same = word[i - 1] === text[j - 1] ? 0 : 1;
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + same);
      if (i > 1 && j > 1 && word[i - 1] === text[j - 2] && word[i - 2] === text[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    if (Math.min(...next) > limit) return Infinity;
    [before, row] = [row, next];
  }
  return Math.min(...row);
}

function scoreWords(query: string[], words: string[]): number {
  let total = 0;
  for (const q of query) {
    const limit = q.length < 4 || /^\d+$/.test(q) ? 0 : q.length < 8 ? 1 : 2;
    let best = Infinity;
    for (const w of words) {
      if (w === q) best = 0;
      else if (w.startsWith(q)) best = Math.min(best, 0.2);
      else if (q.length >= 3 && w.includes(q)) best = Math.min(best, 0.6);
      else if (limit) best = Math.min(best, distance(q, w, limit) + 0.5);
    }
    if (best > limit + 0.6) return Infinity;
    total += best;
  }
  return total;
}

export type Index<T extends Text = Quest> = { item: T; words: string[][] }[];
export const buildIndex = <T extends Text>(items: T[]): Index<T> => items.map((item) => ({ item, words: [item.ru, item.en].map((s) => norm(s).split(" ")) }));

/** Лучшие совпадения сверху, чем меньше число, тем точнее */
export function rank<T extends Text>(index: Index<T>, text: string): { item: T; score: number }[] {
  const typed = text.toLowerCase();
  const queries = [typed, swap(typed, EN, RU), swap(typed, RU, EN)].map((s) => norm(s).split(" ").filter(Boolean)).filter((q) => q.length);
  const found: { item: T; score: number }[] = [];
  for (const { item, words } of index) {
    const score = Math.min(...queries.flatMap((q, i) => words.map((w) => scoreWords(q, w) + (i ? 0.3 : 0))));
    if (score < Infinity) found.push({ item, score });
  }
  // Точное совпадение есть: похожие по опечатке только мешают
  const best = Math.min(...found.map((f) => f.score));
  return found
    .filter((f) => best >= 0.5 || f.score < 0.7 * Math.max(1, queries[0].length))
    .sort((a, b) => a.score - b.score);
}
export const search = (index: Index, text: string): Quest[] =>
  rank(index, text)
    .sort((a, b) => a.score - b.score || (a.item.level ?? 0) - (b.item.level ?? 0))
    .map((f) => f.item);
