// Чтение таблиц выходов и переходов со страниц карт вики.
const API = "https://escapefromtarkov.fandom.com";

/** Страница вики: свежая или старая правка (revid). lang: "" английская, "ru" русская */
export async function fetchPage({ page, revid, lang = "" }) {
  const target = revid ? `oldid=${revid}` : `page=${encodeURIComponent(page)}&redirects=1`;
  const url = `${API}${lang && `/${lang}`}/api.php?action=parse&${target}&prop=wikitext|revid&format=json&formatversion=2`;
  const res = await fetch(url, { headers: { "User-Agent": "tarkov-info/0.1.0" } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const { parse, error } = await res.json();
  if (!parse) throw new Error(`${page ?? revid}: ${error?.info ?? "нет ответа"}`);
  return { title: parse.title, revid: parse.revid, text: parse.wikitext };
}

export const clean = (cell) =>
  cell
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\[\[(?:File|Файл):([^|\]]+)[^\]]*?(?:\|link=([^|\]]+)[^\]]*)?\]\]/gi, (_, file, link) => (link ? `[${link.trim()}]` : `(${file.replace(/\.\w+$/, "").trim()})`))
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/✔/g, "да")
    .replace(/✘/g, "нет")
    .replace(/<br\s*\/?>/gi, " / ")
    .replace(/<[^>]+>|'''?/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s/]+|[\s/]+$/g, "");

const SECTIONS = { extracts: /^(extractions?|выходы?)$/i, transits: /^(transits?|переходы?)$/i };

/** Строки таблиц: [{ kind, name, cells: { заголовок: текст } }] */
export function parseTables(text) {
  const rows = [];
  let kind = null;
  let table = null;
  const flush = () => {
    if (!table?.row?.length) return;
    const cells = table.row.map(clean);
    if (!table.head) table.head = cells;
    else {
      const record = Object.fromEntries(cells.map((c, i) => [table.head[i] ?? `#${i}`, c]));
      rows.push({ kind, name: cells[1] ?? cells[0], cells: record });
    }
    table.row = [];
  };
  for (const line of text.split("\n")) {
    const heading = /^==\s*([^=].*?)\s*==\s*$/.exec(line);
    if (heading) kind = Object.keys(SECTIONS).find((k) => SECTIONS[k].test(heading[1])) ?? null;
    if (!kind) continue;
    if (line.startsWith("{|")) table = { head: null, row: [] };
    else if (!table) continue;
    else if (line.startsWith("|}")) {
      flush();
      table = null;
    } else if (line.startsWith("|-")) flush();
    else if (/^[!|]/.test(line)) {
      for (const cell of line.slice(1).split(/\|\||!!/)) {
        // У ячейки могут быть атрибуты до первой черты: `style="…" |текст`
        table.row.push(cell.replace(/^\s*(?:[\w-]+\s*=\s*"[^"]*"\s*)+\|(?!\|)/, ""));
      }
    } else if (table.row.length) table.row[table.row.length - 1] += `\n${line}`;
  }
  return rows;
}
