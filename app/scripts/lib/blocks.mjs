// Текст гайдов в чистом виде. Блоки:
//   ["h", "заголовок"], ["p", "абзац"], ["l", [[вложенность, "пункт"], ...]], ["t", [["шапка", ...], ["ячейка", ...], ...]]
// Внутри текста бывает только **жирный**.

const TRADERS = "Прапор|Терапевт|Скупщик|Лыжник|Миротворец|Механик|Барахольщик|Егерь|Смотритель|Реф|Барахолка";

/** Убирает заголовки, под которыми ничего нет, пустое и повторы */
export function tidy(blocks) {
  const level = (b) => (b[0] === "h" ? b[2] : 99);
  const out = [];
  for (const [i, block] of blocks.entries()) {
    if (block[0] === "h") {
      const next = blocks.slice(i + 1).find((b) => b[0] !== "h" || b[2] <= block[2]);
      if (!next || level(next) <= block[2]) continue;
      out.push(["h", block[1], block[2]]);
    } else if (block[1].length) out.push(block);
  }
  // Заголовок из одних подзаголовков без текста тоже не нужен: проходим, пока что-то убирается
  const clean = out.filter((b, i) => b[0] !== "h" || (out[i + 1] && !(out[i + 1][0] === "h" && out[i + 1][2] <= b[2])));
  return clean.length === blocks.length ? clean.map((b) => (b[0] === "h" ? ["h", b[1]] : b)) : tidy(clean);
}

/** Одна строка: ссылки в текст, разметка вики и лишние знаки долой */
function inlineMd(text) {
  return text
    .replace(/!\[[^\]]*\]\((?:<[^>]*>|[^)]*)\)/g, "")
    .replace(/\[([^\]]*)\]\((?:<[^>]*>|[^)]*)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2")
    .replace(/\\([|*_[\]])/g, "$1")
    .replace(/`/g, "")
    .replace(new RegExp(`([а-яё)])(?=(?:${TRADERS})(?![а-яё]))`, "g"), "$1, ")
    .replace(/(LL\d(?: \([^)]*\))?)(?=LL\d)/g, "$1, ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Разметка файлов базы */
export function fromMarkdown(text) {
  const blocks = [];
  let table = null;
  const last = () => blocks.at(-1);
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.replace(/^>\s?/, "");
    if (line.startsWith("|") && !/^\|-\|/.test(line)) {
      if (/^\|[\s|:-]+\|$/.test(line)) continue;
      const cells = line.replace(/^\||\|\s*$/g, "").split(/(?<!\\)\|/).map(inlineMd);
      if (!table) blocks.push((table = ["t", []]));
      table[1].push(cells);
      continue;
    }
    table = null;
    let m;
    if (!line.trim() || /^\s*!\[/.test(line)) continue;
    // Остатки вкладок вики: «Список покупок=», «|-|Окно осмотра=»
    if ((m = /^(?:\|-\|)?([^|=]+)=\s*$/.exec(line))) blocks.push(["h", inlineMd(m[1]), 7]);
    else if ((m = /^(#{2,6})\s+(.*)$/.exec(line))) blocks.push(["h", inlineMd(m[2]).replace(/\*\*/g, "").replace(/:$/, ""), m[1].length]);
    else if ((m = /^(\s*)(?:-|\d+[.)])\s+(?:\[[ x]\]\s+)?(.*)$/.exec(line))) {
      const item = [Math.min(2, Math.floor(m[1].length / 2)), inlineMd(m[2])];
      if (!item[1]) continue;
      if (last()?.[0] === "l" && !last().closed) last()[1].push(item);
      else blocks.push(["l", [item]]);
    } else {
      const body = inlineMd(line);
      if (body && /[\p{L}\d]/u.test(body)) blocks.push(["p", body]);
    }
  }
  return tidy(cutTables(blocks));
}

/** Из таблиц убираем пустые столбцы */
function cutTables(blocks) {
  return blocks.flatMap((b) => {
    if (b[0] !== "t") return [b];
    const [head, ...rows] = b[1];
    const keep = head.map((_, i) => rows.some((r) => r[i]?.trim()));
    if (!keep.some(Boolean) || !rows.length) return [];
    return [["t", [head, ...rows].map((r) => head.map((_, i) => r[i] ?? "").filter((_, i) => keep[i]))]];
  });
}

function inlineWiki(text) {
  let t = text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[\s\S]*?(?:<\/ref>|\/>)/g, "")
    .replace(/<nowiki>\s*\*\s*<\/nowiki>/g, "*")
    .replace(/\[\[(?:File|Image|Category|Файл|Изображение|Категория):[^\]]*\]\]/gi, "");
  for (let i = 0; i < 4 && t.includes("{{"); i++) t = t.replace(/\{\{[^{}]*\}\}/g, "");
  return t
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/<\/?(?:br|hr)\s*\/?>/gi, " / ")
    .replace(/<[^>]+>/g, "")
    .replace(/'''''|'''/g, "**")
    .replace(/''/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&minus;/g, "−").replace(/&#\d+;|&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\*\*\s*\*\*/g, "")
    .replace(/^[\s/|]+|[\s/|]+$/g, "")
    .replace(/(?: \/ ){2,}/g, " / ")
    .trim();
}
const plain = (s) => s.replace(/\*\*/g, "").trim();
/** Незакрытое ** показалось бы звёздочками */
const balanced = (s) => ((s.match(/\*\*/g) ?? []).length % 2 ? s.replace(/\*\*/g, "") : s);

/** Разметка вики (раздел Guide и страницы глав) */
export function fromWikitext(source) {
  const text = source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<gallery[\s\S]*?(?:<\/gallery>|$)/gi, "")
    .replace(/<div class="mobileonly">[\s\S]*?<\/div>/gi, "")
    .replace(/<\/?(?:tabber|div|li|center|small|span|table-progress-tracking)[^>]*>/gi, "")
    .replace(/\|-\|\s*([^=\n]+)=/g, "\n======$1======\n")
    .replace(/^\s*([\w.\- ]*(?:Shopping|Shop\.) List)=\s*$/gim, "======$1======\n")
    .replace(/^\[\[[a-z]{2,3}(?:-[a-z]+)?:[^\]]*\]\]$/gm, "")
    .replace(/^\{\{(?:quote|Navbox|Infobox|TOC)[\s\S]*?\}\}\s*$/gim, "");
  const blocks = [];
  let table = null;
  let row = null;
  const last = () => blocks.at(-1);
  const flushRow = () => {
    if (row?.length) table.rows.push(row);
    row = null;
  };
  for (const line of text.split("\n")) {
    if (/^\s*:*\{\|/.test(line)) {
      table = { rows: [] };
      row = [];
      continue;
    }
    if (table) {
      if (/^\s*\|\}/.test(line)) {
        flushRow();
        blocks.push(["t", wikiTable(table.rows)]);
        table = null;
      } else if (/^\s*\|-/.test(line)) {
        flushRow();
        row = [];
      } else if (/^\s*\|\+/.test(line)) continue;
      else if (/^\s*[|!]/.test(line)) {
        row ??= [];
        const head = /^\s*!/.test(line);
        for (const part of line.trim().slice(1).split(head ? /!!|\|\|/ : /\|\|/)) {
          const attrs = /^((?:\s*[\w-]+\s*=\s*(?:"[^"]*"|\S+))+)\s*\|(?!\|)/.exec(part);
          const span = Number(/colspan\s*=\s*"?(\d+)/.exec(attrs?.[1] ?? "")?.[1] ?? 1);
          const rows = Number(/rowspan\s*=\s*"?(\d+)/.exec(attrs?.[1] ?? "")?.[1] ?? 1);
          row.push({ raw: attrs ? part.slice(attrs[0].length) : part, span, rows });
        }
      } else if (row?.length) row.at(-1).raw += `\n${line}`;
      continue;
    }
    let m;
    if ((m = /^(={2,6})\s*(.*?)\s*\1\s*$/.exec(line.trim()))) {
      const title = plain(inlineWiki(m[2])).replace(/:$/, "");
      if (title) blocks.push(["h", title, m[1].length]);
    } else if ((m = /^([*#:;]+)\s*(.*)$/.exec(line))) {
      const body = balanced(inlineWiki(m[2]));
      if (!body || !/[\p{L}\d]/u.test(body)) continue;
      if (/^[:;]+$/.test(m[1])) blocks.push(["p", body]);
      else if (last()?.[0] === "l") last()[1].push([Math.min(2, m[1].length - 1), body]);
      else blocks.push(["l", [[Math.min(2, m[1].length - 1), body]]]);
    } else {
      const body = balanced(inlineWiki(line));
      if (body && /[\p{L}\d]/u.test(body)) blocks.push(["p", body]);
    }
  }
  return tidy(cutTables(blocks));
}

function wikiTable(rows) {
  // Строка-название на всю ширину и столбец с картинками не нужны
  const body = rows.filter((r) => !(r.length === 1 && r[0].span > 1));
  const grid = [];
  const held = [];
  for (const cells of body) {
    const out = [];
    let i = 0;
    const next = () => {
      while (held[i]?.left > 0) {
        held[i].left--;
        out[i] = held[i].text;
        i++;
      }
    };
    for (const cell of cells) {
      next();
      const files = [...cell.raw.matchAll(/\[\[File:[^\]]*?link=([^|\]]+)[^\]]*\]\]/gi)].map((m) => m[1].trim());
      const text = balanced(inlineWiki(cell.raw.replace(/\n\s*\*\s*/g, " / ").replace(/\n+/g, " ")));
      const value = text || (files.length && files.length < 7 ? `@${files.join(", ")}` : "");
      for (let n = 0; n < cell.span; n++) {
        out[i] = n ? "" : value;
        held[i] = { left: cell.rows - 1, text: n ? "" : value };
        i++;
      }
    }
    next();
    grid.push(Array.from(out, (x) => x ?? ""));
  }
  if (!grid.length) return [];
  const width = Math.max(...grid.map((r) => r.length));
  const icon = grid[0].findIndex((c) => /^icon$/i.test(plain(c)));
  return grid.map((r, n) =>
    Array.from({ length: width }, (_, i) => r[i] ?? "")
      .filter((_, i) => i !== icon)
      .map((c) => c.replace(/^@/, ""))
      .map((c) => (n ? c : plain(c))),
  );
}

/** Раздел «== Название ==» вместе с подразделами */
export function wikiSection(text, name) {
  const m = new RegExp(`(?:^|\\n)==\\s*${name}\\s*==\\s*\\n([\\s\\S]*?)(?=\\n==[^=]|$)`, "i").exec(text);
  return m ? m[1] : null;
}
