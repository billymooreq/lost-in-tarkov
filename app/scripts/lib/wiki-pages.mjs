const HOST = "https://escapefromtarkov.fandom.com";

/** Текст страниц вики пачками по 50: { pages: { название: { revid, date, text } }, links: { запрошенное: настоящее } } */
export async function fetchPages(titles, lang = "", props = "content|timestamp|ids") {
  const all = [...new Set(titles)];
  const pages = {};
  const links = {};
  for (let i = 0; i < all.length; i += 50) {
    const part = all.slice(i, i + 50);
    const url = `${HOST}${lang && `/${lang}`}/api.php?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvslots=main&rvprop=${props}&titles=${encodeURIComponent(part.join("|"))}`;
    const res = await fetch(url, { headers: { "User-Agent": "tarkov-info" } });
    if (!res.ok) throw new Error(`вики ответила ${res.status}`);
    const { query } = await res.json();
    const next = Object.fromEntries([...(query.normalized ?? []), ...(query.redirects ?? [])].map((x) => [x.from, x.to]));
    for (const p of query.pages) {
      const r = p.revisions?.[0];
      if (r) pages[p.title] = { revid: r.revid, date: r.timestamp.slice(0, 10), text: r.slots?.main?.content };
    }
    for (const title of part) {
      let real = title;
      for (let n = 0; n < 4 && next[real]; n++) real = next[real];
      links[title] = real;
    }
  }
  return { pages, links };
}
export const pageUrl = (title, lang = "") => `${HOST}${lang && `/${lang}`}/wiki/${encodeURIComponent(title.replace(/ /g, "_")).replace(/%2F/g, "/").replace(/%3A/g, ":")}`;
