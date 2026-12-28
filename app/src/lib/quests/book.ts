// Квесты и прогресс: чистая логика без интерфейса.
import type { Look as PlaceLook } from "../marks.svelte";
import type { Text } from "../i18n.svelte";

export interface Place {
  m: string;
  /** x, высота (null: неизвестна), z */
  p: [number, number | null, number];
  top: number;
  bottom: number;
  o?: [number, number][];
  /** место примерное: радиус в метрах */
  r?: number;
  /** этаж точно не известен */
  f?: "?";
  fac?: string;
  shots?: string[];
  /** само место за краем рисунка карты, точка стоит на его краю */
  edge?: 1;
  /** ключ, дверь, рычаг, ящик: каким рисунком показать место из ссылки */
  look?: PlaceLook;
}
export interface Goal extends Text {
  id: string;
  opt?: boolean;
  /** в рейд, но карта любая */
  any?: boolean;
  maps?: string[];
  places?: Place[];
  /** номера той же цели в прежней версии */
  was?: string[];
}
/** Этап квеста: чем заняты сейчас. Без названия: просто шаг по порядку */
export interface Stage extends Partial<Text> {
  goals: string[];
  /** только на этих путях развилки */
  only?: string[];
}
export interface Way extends Text {
  id: string;
}
/** Предмет со счётчиком: номер, короткое имя, сколько, G: найденный в рейде */
export type Need = [id: string, short: string, count: number, mark: "G" | "W" | "", /** сколько взять с собой, если больше */ bring?: number];

export interface Quest extends Text {
  id: string;
  trader: string;
  level?: number;
  req: Text[];
  coop?: Text;
  kappa?: boolean;
  /** только в сезонном PvP */
  season?: boolean;
  faction?: string;
  /** сюжет, концовки и записки */
  story?: boolean;
  /** обложки нет */
  bare?: boolean;
  /** раздел дерева («Уровень лояльности»), отмечает его сам игрок */
  section?: boolean;
  /** уровень лояльности раздела */
  l?: number;
  prev: [string, string[]][];
  /** следующие квесты в порядке базы */
  after?: string[];
  /** если выполнить один из них, этот провалится */
  excl?: string[];
  maps?: string[];
  goals: Goal[];
  /** места на картах, которых нет среди целей карточки */
  more?: Goal[];
  stages?: Stage[];
  /** развилка: игрок выбирает один путь */
  ways?: Way[];
  /** места, про которые неизвестно, на каком они этапе: видны всегда */
  unsure?: string[];
  need?: Need[];
  /** квестовые предметы: номера карточек */
  hunt?: string[];
  /** номера этого квеста и глав в прежней версии */
  was?: string[];
  /** английского названия нет */
  onlyRu?: boolean;
}
export interface Trader extends Text {
  id: string;
  color: string;
}
export type Raw<T extends Text> = Omit<T, "en"> & { en?: string };
/** Перевода может не быть, тогда остаётся русский текст */
export const full = <T extends Raw<Text>>(x: T) => ({ ...x, en: x.en ?? x.ru });
export interface QuestData {
  date: string;
  traders: Trader[];
  sections: (Raw<Text> & { id: string; trader: string; l?: number; note?: string; prev?: string })[];
  /** торговец → разделы дерева (пусто: без раздела) и их квесты, порядок как на дереве */
  order: Record<string, [section: string, quests: string[]][]>;
  quests: (Omit<Quest, "en" | "goals" | "more" | "req" | "coop" | "ways"> & { ways?: (Raw<Text> & { id: string })[]; en?: string; goals: Raw<Goal>[]; more?: Raw<Goal>[]; req: Raw<Text>[]; coop?: Raw<Text> })[];
  /** прежние квесты, которых в базе больше нет */
  gone: Record<string, string>;
}

// ---------- Карточка ----------
interface To {
  /** слова ссылки */
  t: string;
}
export type Link = To &
  (
    | { k: "map"; m: string; places?: Place[]; /** точного места нет */ near?: boolean; /** кто или что появляется */ layer?: string }
    | { k: "item"; id: string }
    | { k: "quest" | "section"; id: string }
    | { k: "box"; layer?: string; maps?: string[] }
  );
/** Предмет в таблице: номер, короткое имя, сколько, инструмент не тратится */
export type Cell = [id: string, short: string, count: number, tool?: 1];
export type Bench = "lavatory" | "workbench" | "medstation" | "kitchen" | "intel" | "still" | "water";
/** Где взять: торговец и лояльность или станция */
export interface From {
  tr?: string;
  l?: number;
  /** станция убежища, l: её уровень */
  b?: Bench;
  /** уровень станции, когда сама она в базе не названа */
  bench?: number;
}
export interface Table {
  /** список покупок, а не обменов */
  buy?: boolean;
  rows: (From & { need: Cell[]; res?: Cell[]; x?: Raw<Text> })[];
}
/** Имя файла, ширина, высота, подпись */
export type Photo = [name: string, w: number, h: number, caption: string];
export type CardBlock = ["p" | "h" | "n", string] | ["l", string[]] | ["i", Photo[]] | ["t", Table];
/** Текст английской вики */
export type WikiBlock = ["h" | "p", string] | ["l", [number, string][]] | ["t", string[][]];
export type Tile = [id: string, count: number];
export interface Panel {
  h: "reward" | "useful" | "start";
  str?: ["xp" | "rep" | "money" | "gift", Raw<Text>][];
  items?: Tile[];
}
export interface Unlock {
  h: "buy" | "barter" | "craft";
  /** уже при взятии квеста */
  early?: boolean;
  u: (From & { i: string; n: number })[];
}
export interface CardData {
  cover: [number, number] | null;
  links: Link[];
  sum: string[];
  blocks: CardBlock[];
  panels: Panel[];
  unlocks: Unlock[];
  en?: { blocks: WikiBlock[]; date: string | null; license: string | null };
}
export interface Item extends Raw<Text> {
  /** короткие имена, как в инвентаре */
  sr?: string;
  se?: string;
  icon?: 1;
  /** квест, сколько, найденный в рейде */
  need?: [string, number, 1?][];
  /** упоминается в прохождении */
  seen?: string[];
  /** квестовый предмет или сюжетная находка: чьи они */
  quest?: string[];
  story?: 1;
  key?: 1;
}

/** Что отметил игрок */
export type Mark = "active" | "done" | "failed";
/** Состояние для показа: отметка или то, что из неё следует */
export type State = Mark | "open" | "locked";

export interface Progress {
  v: 2;
  quests: Record<string, Mark>;
  goals: Record<string, true>;
  /** собрано предметов: «квест|номер по порядку» → сколько */
  counts: Record<string, number>;
  /** квест → его текущий этап (`keyOf`), нет записи: этап следует из отметок целей */
  stages: Record<string, string>;
  /** квест → выбранный путь развилки */
  ways: Record<string, string>;
  /** отметки прежней версии, которым не нашлось пары. Не показываем, но храним */
  old?: { quests: Record<string, Mark>; goals: Record<string, true> };
}
export const EMPTY: Progress = { v: 2, quests: {}, goals: {}, counts: {}, stages: {}, ways: {} };

const MARKS: Mark[] = ["active", "done", "failed"];
const object = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const marksOf = (value: unknown) => Object.fromEntries(Object.entries(object(value)).filter((e): e is [string, Mark] => MARKS.includes(e[1] as Mark)));
const wordsOf = (value: unknown) => Object.fromEntries(Object.entries(object(value)).filter((e): e is [string, string] => typeof e[1] === "string"));
const ticksOf = (value: unknown) => Object.fromEntries(Object.keys(object(value)).map((id) => [id, true as const]));

/** Файл мог прийти от прежней или чужой версии: берём только понятное. null: это не прогресс */
export function readProgress(text: string, book: Book): Progress | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !raw.quests || typeof raw.quests !== "object") return null;
  const base: Progress = {
    v: 2,
    quests: marksOf(raw.quests),
    goals: ticksOf(raw.goals),
    counts: Object.fromEntries(Object.entries(object(raw.counts)).filter((e): e is [string, number] => Number.isInteger(e[1]) && (e[1] as number) > 0)),
    stages: wordsOf(raw.stages),
    ways: wordsOf(raw.ways),
  };
  const old = object(raw.old);
  const kept = { quests: marksOf(old.quests), goals: ticksOf(old.goals) };
  if (raw.v === 2) return Object.keys(kept.quests).length || Object.keys(kept.goals).length ? { ...base, old: kept } : base;
  return fromFirst(book, base);
}

const STRONGER: Mark[] = ["failed", "active", "done"];
/** Отметки 0.3.0: другие номера квестов, а разделов дерева ещё не было */
function fromFirst(book: Book, first: Progress): Progress {
  const quests: Record<string, Mark> = {};
  const goals: Record<string, true> = {};
  const old: NonNullable<Progress["old"]> = { quests: {}, goals: {} };
  for (const [id, mark] of Object.entries(first.quests)) {
    const now = book.was.get(id);
    if (!now?.length) old.quests[id] = mark;
    // Несколько прежних квестов стали одним: побеждает самая полная отметка
    for (const slug of now ?? []) if (!quests[slug] || STRONGER.indexOf(mark) > STRONGER.indexOf(quests[slug])) quests[slug] = mark;
  }
  for (const id of Object.keys(first.goals)) {
    const now = book.goalWas.get(id);
    if (now) goals[now] = true;
    else old.goals[id] = true;
  }
  // Квест под разделом уже взят, значит, нужная лояльность у игрока есть
  for (const id of Object.keys(quests)) for (const at of book.path(id)) if (book.byId.get(at)?.section) quests[at] = "done";
  return { ...first, quests, goals, ...(Object.keys(old.quests).length || Object.keys(old.goals).length ? { old } : {}) };
}

/** Все квесты и разделы вместе со связями в обе стороны */
export class Book {
  readonly byId = new Map<string, Quest>();
  readonly next = new Map<string, string[]>();
  /** если выполнить этот квест, те провалятся */
  readonly kills = new Map<string, string[]>();
  readonly traders: Map<string, Trader>;
  /** без разделов дерева, в порядке базы */
  readonly quests: Quest[];
  /** номер прежней версии → квесты */
  readonly was = new Map<string, string[]>();
  readonly goalWas = new Map<string, string>();

  constructor(readonly data: QuestData) {
    this.traders = new Map(data.traders.map((t) => [t.id, t]));
    this.quests = data.quests.map((q) => ({
      ...full(q), ...(q.en ? {} : { onlyRu: true }), req: q.req.map(full), ways: q.ways?.map(full), coop: q.coop && full(q.coop), goals: q.goals.map(full), more: q.more?.map(full),
    }));
    const sections: Quest[] = data.sections.map((s) => ({ ...full(s), section: true, req: [], goals: [], prev: s.prev ? [[s.prev, ["complete"]]] : [] }));
    for (const q of [...this.quests, ...sections]) this.byId.set(q.id, q);
    const add = (map: Map<string, string[]>, key: string, id: string) => {
      const list = map.get(key) ?? [];
      if (!list.includes(id)) map.set(key, [...list, id]);
    };
    for (const q of this.byId.values()) {
      for (const [id] of q.prev) add(this.next, id, q.id);
      for (const id of q.excl ?? []) add(this.kills, id, q.id);
      for (const id of q.was ?? []) add(this.was, id, q.id);
      for (const g of [...q.goals, ...(q.more ?? [])]) for (const id of [g.id, ...(g.was ?? [])]) this.goalWas.set(id, g.id);
    }
  }

  get(id: string) {
    return this.byId.get(id)!;
  }

  /** Все, без кого квест не открыть, вместе с ним самим */
  path(id: string): Set<string> {
    const found = new Set<string>();
    const visit = (at: string) => {
      if (found.has(at) || !this.byId.has(at)) return;
      found.add(at);
      for (const [p] of this.get(at).prev) visit(p);
    };
    visit(id);
    return found;
  }
}

const MEANS: Record<string, Mark> = { complete: "done", active: "active", failed: "failed" };
function satisfied(wanted: string[], state: Mark | undefined): boolean {
  // Выполненный квест когда-то был и взят
  return wanted.some((w) => MEANS[w] === state || (w === "active" && state === "done"));
}
/** Первый уровень лояльности есть у всех, «Ключевые квесты» это просто заголовок */
export const isFree = (quest: Quest) => !!quest.section && (quest.l ?? 1) < 2;

const markOf = (book: Book, p: Progress, id: string): Mark | undefined =>
  p.quests[id] ?? (book.byId.get(id)?.excl?.some((x) => p.quests[x] === "done") ? "failed" : undefined);

export const unmet = (book: Book, p: Progress, quest: Quest) =>
  quest.prev.filter(([id, wanted]) => book.byId.has(id) && !isFree(book.get(id)) && !satisfied(wanted, markOf(book, p, id)));

export function stateOf(book: Book, p: Progress, quest: Quest): State {
  const mark = markOf(book, p, quest.id);
  if (mark) return mark;
  if (quest.section) return "open";
  return unmet(book, p, quest).length ? "locked" : "open";
}

export interface Plan {
  quest: Quest;
  mark: Mark | null;
  /** предыдущие, которые придётся отметить тоже */
  before: [string, Mark][];
  /** разделы лояльности на пути: раз квест взят, они уже есть, спрашивать не о чем */
  sections: string[];
  /** что провалится, если отметить только этот квест, и если вместе с предыдущими */
  fails: string[];
  failsAll: string[];
}

export function plan(book: Book, p: Progress, quest: Quest, mark: Mark | null): Plan {
  const before = new Map<string, Mark>();
  const now = (id: string) => before.get(id) ?? markOf(book, p, id);
  if ((mark === "active" || mark === "done") && !quest.section) {
    const visit = (at: Quest) => {
      for (const [id, wanted] of at.prev) {
        if (id === quest.id || !book.byId.has(id) || isFree(book.get(id)) || satisfied(wanted, now(id))) continue;
        const rival = book.get(id).excl?.some((x) => now(x) === "done" || x === quest.id);
        const value = rival && wanted.includes("failed") ? "failed" : (MEANS[wanted[0]] ?? "done");
        before.set(id, value);
        visit(book.get(id));
      }
    };
    visit(quest);
  }
  const sections = [...before.keys()].filter((id) => book.get(id).section);
  for (const id of sections) before.delete(id);
  const killedBy = (ids: string[]) => [
    ...new Set(ids.flatMap((id) => book.kills.get(id) ?? []).filter((id) => id !== quest.id && !before.has(id) && !markOf(book, p, id)?.match(/failed|done/))),
  ];
  const fails = mark === "done" ? killedBy([quest.id]) : [];
  const failsAll = [...new Set([...fails, ...killedBy([...before].filter(([, m]) => m === "done").map(([id]) => id))])];
  return { quest, mark, before: [...before], sections, fails, failsAll };
}

export function apply(book: Book, p: Progress, { quest, mark, before, sections, fails, failsAll }: Plan, all: boolean): Progress {
  const quests = { ...p.quests };
  const goals = { ...p.goals };
  const stages = { ...p.stages };
  const ways = { ...p.ways };
  const set = (id: string, value: Mark | null) => {
    if (value) quests[id] = value;
    else delete quests[id];
    // Отметки целей и этап нужны, только пока квест идёт
    if (value === "active") return;
    for (const g of [...book.get(id).goals, ...(book.get(id).more ?? [])]) delete goals[g.id];
    delete stages[id];
    delete ways[id];
  };
  // Свои разделы выше квеста есть точно, остальные вместе с предыдущими
  const own = (id: string): string[] => book.get(id).prev.flatMap(([at]) => (sections.includes(at) ? [at, ...own(at)] : []));
  for (const id of all ? sections : own(quest.id)) quests[id] = "done";
  if (all) for (const [id, value] of before) set(id, value);
  for (const id of all ? failsAll : fails) set(id, "failed");
  set(quest.id, mark);
  return { ...p, quests, goals, stages, ways };
}

// ---------- Этапы ----------
/** Чем этап назван в отметках: название или первая цель. Номер не годится, после обновления данных он сдвинется */
export const keyOf = (stage: Stage) => stage.ru ?? stage.goals[0];
/** Все этапы пройдены */
const END = "end";

export const wayOf = (p: Progress, quest: Quest) => quest.ways?.find((w) => w.id === p.ways[quest.id])?.id ?? null;
/** Этапы своего пути, номера в `quest.stages`. Путь не выбран: все */
export function stepsOf(p: Progress, quest: Quest): number[] {
  const way = wayOf(p, quest);
  return (quest.stages ?? []).flatMap((s, i) => (!way || !s.only || s.only.includes(way) ? [i] : []));
}
/** Номер текущего этапа. `stages.length`: все пройдены */
export function stageAt(p: Progress, quest: Quest): number {
  const stages = quest.stages ?? [];
  const steps = stepsOf(p, quest);
  const saved = p.stages[quest.id];
  if (saved === END) return stages.length;
  const at = saved === undefined ? -1 : stages.findIndex((s) => keyOf(s) === saved);
  // Этап чужого пути: ближайший дальше по своему
  if (at >= 0) return steps.find((i) => i >= at) ?? stages.length;
  // Этап ещё не отмечали: смотрим на цели. Самый дальний начатый, а если он закончен, то следующий
  const seen = new Set<string>();
  let last = -1;
  for (const [n, i] of steps.entries()) {
    if (stages[i].goals.some((id) => p.goals[id] && !seen.has(id))) last = n;
    for (const id of stages[i].goals) seen.add(id);
  }
  return steps.slice(Math.max(last, 0)).find((i) => !isFull(quest, i, p.goals)) ?? stages.length;
}
/** Что делать сейчас: текущий этап, а на невыбранной развилке и соседние этапы других путей */
export function nowStages(p: Progress, quest: Quest): number[] {
  const stages = quest.stages ?? [];
  const now = [stageAt(p, quest)];
  if (now[0] >= stages.length) return [];
  if (wayOf(p, quest)) return now;
  const taken = new Set(stages[now[0]].only ?? []);
  if (!taken.size) return now;
  for (let i = now[0] + 1; i < stages.length; i++) {
    const only = stages[i].only;
    if (!only || only.some((w) => taken.has(w))) break;
    for (const w of only) taken.add(w);
    now.push(i);
  }
  return now;
}
const nextAfter = (p: Progress, quest: Quest, at: number) => stepsOf(p, quest).find((i) => i > at) ?? quest.stages!.length;
const setStage = (p: Progress, quest: Quest, at: number): Progress => ({ ...p, stages: { ...p.stages, [quest.id]: quest.stages![at] ? keyOf(quest.stages![at]) : END } });
/** Начали проходить, значит, квест уже взят */
const taken = (p: Progress, quest: Quest): Progress => (p.quests[quest.id] ? p : { ...p, quests: { ...p.quests, [quest.id]: "active" } });

/** Сделать этап текущим. Этап одного пути заодно выбирает этот путь */
export function goStage(p: Progress, quest: Quest, at: number): Progress {
  const only = quest.stages![at].only;
  const next = setStage(taken(p, quest), quest, at);
  return only?.length === 1 && !wayOf(p, quest) ? { ...next, ways: { ...p.ways, [quest.id]: only[0] } } : next;
}
const isFull = (quest: Quest, at: number, goals: Progress["goals"]) => !!quest.stages![at]?.goals.length && quest.stages![at].goals.every((id) => goals[id]);
/** «Этап пройден»: цели отмечены, открыт следующий. Цель, которая понадобится ещё раз, остаётся */
export function passStage(p: Progress, quest: Quest): Progress {
  const now = nowStages(p, quest);
  if (!now.length) return p;
  const last = now[now.length - 1];
  const later = new Set(stepsOf(p, quest).filter((i) => i > last).flatMap((i) => quest.stages![i].goals));
  const goals = { ...p.goals };
  // На невыбранной развилке неясно, что из этого сделано
  if (now.length === 1) for (const id of quest.stages![last].goals) if (!later.has(id)) goals[id] = true;
  let next = nextAfter(p, quest, last);
  while (isFull(quest, next, goals)) next = nextAfter(p, quest, next);
  return setStage({ ...taken(p, quest), goals }, quest, next);
}
/** «Вернуться на шаг назад»: этап снова не пройден */
export function backStage(p: Progress, quest: Quest): Progress {
  const before = stepsOf(p, quest).filter((i) => i < stageAt(p, quest)).at(-1);
  if (before === undefined) return p;
  const goals = { ...p.goals };
  for (const id of quest.stages![before].goals) delete goals[id];
  return setStage({ ...p, goals }, quest, before);
}
export function pickWay(p: Progress, quest: Quest, way: string | null): Progress {
  const at = stageAt(p, quest);
  const { [quest.id]: _, ...ways } = p.ways;
  const next = { ...taken(p, quest), ways: way ? { ...ways, [quest.id]: way } : ways };
  return setStage(next, quest, stepsOf(next, quest).find((i) => i >= at) ?? quest.stages!.length);
}

export function toggleGoal(p: Progress, quest: Quest, goal: Goal): Progress {
  const goals = { ...p.goals };
  const on = !goals[goal.id];
  if (on) goals[goal.id] = true;
  else delete goals[goal.id];
  // Начали выполнять цели, значит, квест уже взят
  const next = { ...taken(p, quest), goals };
  if (!quest.stages) return next;
  let at = stageAt(p, quest);
  // Отметили все цели этапа: открываем следующий, а если и его цели уже отмечены, то дальше
  if (on && nowStages(p, quest).some((i) => quest.stages![i].goals.includes(goal.id))) while (isFull(quest, at, goals)) at = nextAfter(p, quest, at);
  // Сняли отметку с этапа, который только что закончился: он снова текущий
  const before = stepsOf(p, quest).filter((i) => i < at).at(-1);
  if (!on && before !== undefined && !quest.stages[at]?.goals.includes(goal.id) && quest.stages[before].goals.includes(goal.id)) at = before;
  return setStage(next, quest, at);
}

export const countKey = (quest: Quest, i: number) => `${quest.id}|${i}`;
/** Патроны считают сотнями: шаг счётчика растёт вместе с числом */
export const stepOf = (want: number) => (want >= 1000 ? 100 : want >= 100 ? 10 : 1);
export function addCount(p: Progress, quest: Quest, i: number, by: number): Progress {
  const key = countKey(quest, i);
  const value = Math.max(0, Math.min(quest.need![i][4] ?? quest.need![i][2], (p.counts[key] ?? 0) + by));
  const { [key]: _, ...rest } = p.counts;
  return { ...p, counts: value ? { ...rest, [key]: value } : rest };
}

/** Цели и места на картах вместе */
export const tasksOf = (quest: Quest): Goal[] => [...quest.goals, ...(quest.more ?? [])];
const isLeft = (p: Progress) => (g: Goal) => !p.goals[g.id];
export const goalsLeft = (p: Progress, quest: Quest) => (p.quests[quest.id] === "done" ? [] : quest.goals.filter(isLeft(p)));
export const tasksLeft = (p: Progress, quest: Quest) => (p.quests[quest.id] === "done" ? [] : tasksOf(quest).filter(isLeft(p)));
/** Цели этапа, на котором квест сейчас, и те, чей этап неизвестен. Без этапов: все */
export function nowTasks(p: Progress, quest: Quest): Goal[] {
  if (!quest.stages) return tasksOf(quest);
  const now = new Set([...nowStages(p, quest).flatMap((i) => quest.stages![i].goals), ...(quest.unsure ?? [])]);
  return tasksOf(quest).filter((g) => now.has(g.id));
}
/** Что осталось сделать сейчас. Вернулись на этап, где всё уже отмечено: видно его целиком */
export function nowLeft(p: Progress, quest: Quest): Goal[] {
  if (p.quests[quest.id] === "done") return [];
  const at = quest.stages ? stageAt(p, quest) : -1;
  const again = at >= 0 && isFull(quest, at, p.goals) ? quest.stages![at].goals : [];
  return nowTasks(p, quest).filter((g) => !p.goals[g.id] || again.includes(g.id));
}
export const allDone = (p: Progress, quest: Quest) => quest.goals.length > 0 && goalsLeft(p, quest).every((g) => g.opt);

export const goalMaps = (goal: Goal) => [...new Set([...(goal.maps ?? []), ...(goal.places ?? []).map((pl) => pl.m)])];
export const questMaps = (quest: Quest) => quest.maps ?? [];
/** Все места квеста на карте */
export const placesOn = (_: Progress, quest: Quest, map: string) => tasksOf(quest).flatMap((g) => g.places ?? []).filter((pl) => pl.m === map);

/** Места на карте, где квесту ещё что-то осталось */
export const placesLeft = (p: Progress, quest: Quest, map: string) => nowLeft(p, quest).flatMap((g) => g.places ?? []).filter((pl) => pl.m === map);

export interface Work {
  /** карта → квесты «делаю сейчас», у которых на ней остались дела */
  maps: Map<string, Quest[]>;
  /** квесты, у которых осталось дело на любой карте */
  any: Quest[];
}
export function activeWork(book: Book, p: Progress): Work {
  const maps = new Map<string, Quest[]>();
  const any: Quest[] = [];
  for (const [id, mark] of Object.entries(p.quests)) {
    const quest = book.byId.get(id);
    if (mark !== "active" || !quest) continue;
    const left = nowLeft(p, quest);
    const where = new Set(left.flatMap(goalMaps));
    for (const m of where) maps.set(m, [...(maps.get(m) ?? []), quest]);
    if (left.some((g) => g.any)) any.push(quest);
  }
  return { maps, any };
}

export type SpotGroup = "active" | "open" | "other";
/** Точка на карте: одно место, где может быть дело сразу у нескольких квестов */
export interface Spot {
  id: string;
  group: SpotGroup;
  place: Place;
  tasks: { quest: Quest; goals: Goal[]; fac?: string }[];
}

const NEAR = 3;
const ORDER: SpotGroup[] = ["active", "open", "other"];
/** Что показать на карте, кроме обычного */
export interface Look {
  /** на каком этаже место. Соседние места на разных этажах это разные точки */
  floor?: (place: Place) => string;
  /** у этих квестов видны все этапы сразу */
  all?: (quest: Quest) => boolean;
  /** попросили показать этот квест: он виден, даже если его группа выключена, а названные места видны на любом этапе */
  also?: { quest: Quest; places: Place[] };
}
/** Точки карты: у каждого квеста только то, что нужно сейчас */
export function spotsOf(book: Book, p: Progress, map: string, groups: SpotGroup[], { floor = () => "", all, also }: Look = {}): Spot[] {
  const spots: Spot[] = [];
  const asked = (place: Place) => !!also?.places.some((a) => a.m === place.m && Math.hypot(a.p[0] - place.p[0], a.p[2] - place.p[2]) < NEAR);
  for (const quest of book.quests) {
    const wanted = quest === also?.quest;
    const state = stateOf(book, p, quest);
    const over = state === "done" || state === "failed";
    if (over && !wanted) continue;
    const group: SpotGroup = state === "active" ? "active" : state === "open" ? "open" : "other";
    if (!wanted && !groups.includes(group)) continue;
    const now = new Set(over ? [] : all?.(quest) ? tasksLeft(p, quest) : nowLeft(p, quest));
    for (const goal of tasksOf(quest)) {
      for (const place of goal.places ?? []) {
        if (!now.has(goal) && !(wanted && asked(place))) continue;
        if (place.m !== map) continue;
        let spot = spots.find(
          (s) =>
            Math.hypot(s.place.p[0] - place.p[0], s.place.p[2] - place.p[2]) < NEAR &&
            Math.abs((s.place.p[1] ?? 0) - (place.p[1] ?? 0)) < NEAR &&
            floor(s.place) === floor(place),
        );
        if (!spot) spots.push((spot = { id: "", group, place, tasks: [] }));
        else if (ORDER.indexOf(group) < ORDER.indexOf(spot.group)) Object.assign(spot, { group, place });
        const task = spot.tasks.find((t) => t.quest === quest && t.fac === place.fac);
        if (!task) spot.tasks.push({ quest, goals: [goal], fac: place.fac });
        else if (!task.goals.includes(goal)) task.goals.push(goal);
      }
    }
  }
  for (const s of spots) {
    s.tasks.sort((a, b) => Number(p.quests[b.quest.id] === "active") - Number(p.quests[a.quest.id] === "active"));
    s.id = `spot-${s.place.p[0]}/${s.place.p[1]}/${s.place.p[2]}`;
  }
  return spots;
}

/** Цели на этой карте, у которых нет точки */
export function withoutSpot(p: Progress, quest: Quest, map: string): Goal[] {
  const now = new Set(nowLeft(p, quest));
  return goalsLeft(p, quest).filter((g) => now.has(g) && goalMaps(g).includes(map) && !(g.places ?? []).some((pl) => pl.m === map));
}

/** Высота места для выбора этажа. null: высоты нет, этаж не точно */
export const zoneOf = (place: Place) =>
  place.f || place.p[1] === null
    ? null
    : { pos: place.p as [number, number, number], top: place.top, bottom: place.bottom };
