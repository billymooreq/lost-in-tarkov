// Раскладка узла дерева: чистые функции, без canvas.
import type { Need } from "./book";

export interface TreeNode {
  id: string;
  x: number;
  y: number;
  /** номер цвета */
  c: number;
  /** высота горизонтального участка связи */
  r: number;
  /** узел выше или торговец, если это верх ветки */
  p: string;
  /** коротко, что сделать */
  ru: string;
  need?: string;
  grp?: string;
  k?: 1;
  l?: number;
}
export interface TreeData {
  roots: [trader: string, x: number][];
  nodes: TreeNode[];
}
/** Слова узла на языке интерфейса */
export interface Words {
  name: string;
  about: string;
  /** столько строк описания помещается, остальное под многоточие */
  lines: number;
  need: Need[];
}
export interface Labels {
  how: string;
  level: (n: number) => string;
  active: string;
  done: string;
}

/** Числа образца */
export const W = 350;
export const OX = 2400;
export const OY = 620;
export const FONT = '"Inter Variable", "Segoe UI", sans-serif';
export const PAD = 16;
const INNER = W - 2 * PAD;
export const PIC = 86;

export type Part = "how" | "tab" | "active" | "done" | "plus" | "minus" | "item" | "tip";
export interface Zone {
  part: Part;
  x: number;
  y: number;
  w: number;
  h: number;
  /** номер предмета */
  i?: number;
  tip?: string;
}
export interface Item {
  need: Need;
  x: number;
  y: number;
  /** ширина ячейки вместе со счётчиком */
  w: number;
}
export interface Layout {
  h: number;
  name: string[];
  about: string[];
  items: Item[];
  zones: Zone[];
  badges: { x: number; w: number; kind: "need" | "group" | "level" | "noKappa"; text?: string }[];
  /** верх описания, верх кнопок */
  aboutY: number;
  buttonY: number;
}

type Measure = (text: string, font: string) => number;
export const NAME_FONT = `700 20px ${FONT}`;
export const ABOUT_FONT = `500 16px ${FONT}`;
export const HOW_FONT = `400 17px ${FONT}`;
export const BADGE_FONT = `600 16px ${FONT}`;

export function wrap(text: string, font: string, width: number, measure: Measure, most = Infinity): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(/\s+/).filter(Boolean)) {
    // Длинное слово без пробелов режем по буквам
    while (measure(word, font) > width) {
      let n = word.length - 1;
      while (n > 1 && measure(word.slice(0, n), font) > width) n--;
      if (line) lines.push(line);
      line = "";
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    const next = line ? `${line} ${word}` : word;
    if (measure(next, font) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length <= most) return lines;
  let last = lines[most - 1];
  while (last && measure(`${last}…`, font) > width) last = last.slice(0, -1);
  return [...lines.slice(0, most - 1), `${last.trimEnd()}…`];
}

/** Раскладка узла повторяет образец: шапка, название, описание, предметы, кнопки */
export function layoutNode(node: TreeNode, words: Words, section: boolean, labels: Labels, measure: Measure): Layout {
  const zones: Zone[] = [];
  const badges: Layout["badges"] = [];
  let right = W - PAD;
  const badge = (kind: Layout["badges"][number]["kind"], w: number, text?: string, tip?: string) => {
    right -= w;
    badges.push({ x: right, w, kind, text });
    if (tip) zones.push({ part: "tip", x: right, y: PAD, w, h: 30, tip });
    right -= 6;
  };
  if (!node.k && !section) badge("noKappa", 30, undefined, "noKappa");
  if (node.l) {
    const text = labels.level(node.l);
    badge("level", Math.max(30, measure(text, BADGE_FONT) + 18), text);
  }
  if (node.grp) badge("group", 30, undefined, node.grp);
  if (node.need) badge("need", 30, undefined, `need:${node.need}`);
  if (!section) {
    const w = measure(labels.how, HOW_FONT);
    zones.push({ part: "how", x: PAD, y: PAD - 3, w, h: 28 }, { part: "tab", x: PAD + w + 6, y: PAD - 1, w: 26, h: 26 });
  }

  let y = PAD + 30 + 5;
  const name = wrap(words.name, NAME_FONT, INNER, measure);
  y += name.length * 24 + 2;
  const aboutY = y;
  const about = wrap(words.about, ABOUT_FONT, INNER, measure, words.lines);
  y += about.length * 18 + 6;

  const items: Item[] = [];
  if (words.need.length) {
    let row: Item[] = [];
    const flush = () => {
      const width = row.reduce((a, i) => a + i.w + 6, -6);
      let x = (W - width) / 2;
      const high = Math.max(...row.map((i) => (i.need[2] > 1 ? PIC + 30 : PIC)));
      for (const item of row) {
        item.x = x;
        item.y = y;
        const n = items.push(item) - 1;
        const px = x + (item.w - PIC) / 2;
        zones.push({ part: "item", x: px, y, w: PIC, h: PIC, i: n });
        if (item.need[2] > 1) {
          zones.push({ part: "plus", x: x + item.w - 52, y: y + PIC + 4, w: 24, h: 26, i: n }, { part: "minus", x: x + item.w - 24, y: y + PIC + 4, w: 24, h: 26, i: n });
        }
        x += item.w + 6;
      }
      y += high + 6;
      row = [];
    };
    for (const need of words.need) {
      const w = need[2] > 99 ? 130 : need[2] > 1 ? 102 : PIC;
      if (row.length && row.reduce((a, i) => a + i.w + 6, 0) + w > INNER) flush();
      row.push({ need, w, x: 0, y: 0 });
    }
    flush();
    y += 3;
  }
  const buttonY = y;
  if (section) zones.push({ part: "done", x: PAD, y, w: INNER, h: 36 });
  else zones.push({ part: "active", x: PAD, y, w: 120, h: 36 }, { part: "done", x: PAD + 126, y, w: INNER - 126, h: 36 });
  return { h: y + 36 + PAD, name, about, items, zones, badges, aboutY, buttonY };
}
