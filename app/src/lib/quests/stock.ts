// Что из предметов ещё понадобится: сколько, каким квестам и кому достанется собранное. Чистая логика.
import { type Book, countKey, type Progress, type Quest, type State, stateOf } from "./book";

export interface Share {
  quest: Quest;
  /** номер строки в quest.need */
  at: number;
  state: State;
  /** сколько нужно и сколько уже отмечено */
  want: number;
  have: number;
  /** взять с собой, а не сдать */
  carry: boolean;
  /** выбран другой из взаимоисключающих квестов или квест другой фракции: этот в сумму не входит */
  rival: boolean;
}
/** Строка счётчика: найденные в рейде и любые считаются порознь */
export interface Line {
  id: string;
  fir: boolean;
  want: number;
  have: number;
  /** сначала «делаю сейчас», потом порядок дерева */
  shares: Share[];
}
export interface Stock {
  id: string;
  lines: Line[];
  want: number;
  have: number;
  /** нужен квесту, который игрок делает сейчас */
  active: boolean;
  kappa: boolean;
  fir: boolean;
  traders: string[];
  /** место первого квеста в порядке дерева */
  place: number;
}

/** Квесты, из которых выполнить можно только один: связаны прямо или через других */
function groupsOf(book: Book): Map<string, string[]> {
  const near = new Map<string, Set<string>>();
  const tie = (a: string, b: string) => near.set(a, (near.get(a) ?? new Set()).add(b));
  for (const q of book.quests) for (const id of q.excl ?? []) if (book.byId.has(id)) (tie(q.id, id), tie(id, q.id));
  const groups = new Map<string, string[]>();
  for (const id of near.keys()) {
    if (groups.has(id)) continue;
    const list = [id];
    for (const x of list) for (const y of near.get(x)!) if (!list.includes(y)) list.push(y);
    for (const x of list) groups.set(x, list);
  }
  return groups;
}
const clash = (a: Quest, b: Quest) => a !== b && ((a.excl?.includes(b.id) ?? false) || (b.excl?.includes(a.id) ?? false));

/** Лучший набор из несовместимых: сначала «делаю сейчас», потом тот, которому нужно больше */
function chosen(shares: Share[]): Set<Quest> {
  const quests = [...new Set(shares.map((s) => s.quest))];
  const weight = (q: Quest) => shares.filter((s) => s.quest === q).reduce((sum, s) => sum + s.want + (s.state === "active" ? 1e6 : 0), 0);
  let best: { sum: number; set: Quest[] } = { sum: -1, set: [] };
  const walk = (i: number, set: Quest[], sum: number) => {
    if (i === quests.length) {
      if (sum > best.sum) best = { sum, set };
      return;
    }
    if (!set.some((q) => clash(q, quests[i]))) walk(i + 1, [...set, quests[i]], sum + weight(quests[i]));
    walk(i + 1, set, sum);
  };
  walk(0, [], 0);
  return new Set(best.set);
}

/** Квесты BEAR и USEC одному игроку вместе не достанутся. Чья сторона, видно по отметкам, иначе берём ту, которой нужно больше */
const SIDES = ["bear", "usec"];
const sideOf = (book: Book, p: Progress) => {
  const marked = SIDES.filter((side) => book.quests.some((q) => q.faction === side && /active|done/.test(p.quests[q.id] ?? "")));
  return marked.length === 1 ? marked[0] : null;
};
function dropSide(shares: Share[], mine: string | null) {
  const [a, b] = SIDES.map((side) => ({ side, list: shares.filter((s) => !s.rival && s.quest.faction === side) }));
  if (!a.list.length || !b.list.length) return;
  const sum = (list: Share[]) => list.reduce((n, s) => n + s.want, 0);
  const kept = mine ?? (sum(a.list) >= sum(b.list) ? a.side : b.side);
  for (const s of (kept === a.side ? b : a).list) s.rival = true;
}

/** Порядок дерева: торговец за торговцем, раздел за разделом */
const placesOf = (book: Book) => new Map(book.quests.map((q, i) => [q, i]));

export function stockOf(book: Book, p: Progress): Stock[] {
  const groups = groupsOf(book);
  const places = placesOf(book);
  const side = sideOf(book, p);
  const lines = new Map<string, Share[]>();
  for (const quest of book.quests) {
    if (!quest.need?.length) continue;
    const state = stateOf(book, p, quest);
    if (state === "done" || state === "failed") continue;
    quest.need.forEach(([id, , n, mark, bring], at) => {
      const key = `${id}|${mark === "G" ? 1 : 0}`;
      const want = Math.max(n, bring ?? 0);
      lines.set(key, [...(lines.get(key) ?? []), { quest, at, state, want, have: Math.min(want, p.counts[countKey(quest, at)] ?? 0), carry: mark === "W", rival: false }]);
    });
  }
  const stocks = new Map<string, Stock>();
  for (const [key, shares] of lines) {
    const [id, fir] = key.split("|");
    const tied = shares.filter((s) => groups.has(s.quest.id));
    for (const group of new Set(tied.map((s) => groups.get(s.quest.id)!))) {
      const mine = tied.filter((s) => groups.get(s.quest.id) === group);
      const kept = chosen(mine);
      for (const s of mine) s.rival = !kept.has(s.quest);
    }
    dropSide(shares, side);
    shares.sort((a, b) => Number(a.rival) - Number(b.rival) || Number(b.state === "active") - Number(a.state === "active") || places.get(a.quest)! - places.get(b.quest)!);
    const counted = shares.filter((s) => !s.rival);
    const line: Line = { id, fir: fir === "1", want: counted.reduce((a, s) => a + s.want, 0), have: counted.reduce((a, s) => a + s.have, 0), shares };
    const stock = stocks.get(id) ?? { id, lines: [], want: 0, have: 0, active: false, kappa: false, fir: false, traders: [], place: Infinity };
    stock.lines.push(line);
    stock.lines.sort((a, b) => Number(b.fir) - Number(a.fir));
    stock.want += line.want;
    stock.have += line.have;
    stock.active ||= shares.some((s) => s.state === "active");
    stock.kappa ||= shares.some((s) => s.quest.kappa);
    stock.fir ||= line.fir;
    stock.traders = [...new Set([...stock.traders, ...shares.map((s) => s.quest.trader)])];
    stock.place = Math.min(stock.place, ...shares.map((s) => places.get(s.quest)!));
    stocks.set(id, stock);
  }
  return [...stocks.values()].sort((a, b) => Number(b.active) - Number(a.active) || a.place - b.place);
}

/** «+» и «−» у предмета: всё собранное раздаётся заново, сначала тому, что делаю сейчас, потом по порядку дерева */
export function addToStock(book: Book, p: Progress, id: string, fir: boolean, by: number): Progress {
  const line = stockOf(book, p).find((s) => s.id === id)?.lines.find((l) => l.fir === fir);
  if (!line) return p;
  let left = Math.max(0, Math.min(line.want, line.have + by));
  const counts = { ...p.counts };
  for (const { quest, at, want, rival } of line.shares) {
    if (rival) continue;
    const mine = Math.min(want, left);
    left -= mine;
    if (mine) counts[countKey(quest, at)] = mine;
    else delete counts[countKey(quest, at)];
  }
  return { ...p, counts };
}
