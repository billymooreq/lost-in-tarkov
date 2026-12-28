// Вкладки: что в них лежит и как они открываются, закрываются и переставляются. Экрана здесь нет.
import type { Link, Place } from "./quests/book";

export type Screen = "maps" | "quests" | "new";
export type QuestTab = "tree" | "list" | "story" | "items";
export const QUEST_TABS: QuestTab[] = ["tree", "list", "story", "items"];
export type Camera = [x: number, y: number, z: number];

/** Что попросили показать на карте */
export interface Request {
  map: string;
  places: Place[];
  /** номер квеста */
  quest: string | null;
  /** слова ссылки, по которой пришли */
  title?: string;
  /** точного места в базе нет, показаны все места квеста */
  near?: boolean;
  /** кто или что появляется: временный слой */
  layer?: string;
  /** точки предмета. part: только часть из них */
  item?: string;
  part?: string;
  /** выход или переход: открыть его карточку */
  exit?: string;
}
/** Карточка поверх экрана: предмет или контейнер */
export type Overlay = { item: string } | { box: Extract<Link, { k: "box" }> };

/** Фильтры списка и дерева, пустая строка: все */
export interface Filter {
  trader: string;
  map: string;
  kappa: boolean;
  active: boolean;
  hide: boolean;
  /** предметы: только найденные в рейде, только ключи, без собранных */
  fir: boolean;
  keys: boolean;
  got: boolean;
  text: string;
  /** поиск по дереву */
  find: string;
  /** узел дерева, путь к которому подсвечен */
  chosen: string | null;
}
export const NO_FILTER: Filter = { trader: "", map: "", kappa: false, active: false, hide: false, fir: false, keys: false, got: false, text: "", find: "", chosen: null };

/** Место на карте. camera: масштаб и точка карты посередине окна, null: карта вписана в окно */
export interface MapPlace {
  map: string;
  floor: number | null;
  camera: Camera | null;
  /** открытая карточка точки */
  picked: string | null;
}

/** Страница целиком: по ней вкладка или «Назад» возвращают всё как было */
export interface View {
  screen: Screen;
  tab: QuestTab;
  /** null: первая карта */
  map: string | null;
  quest: string | null;
  overlay: Overlay | null;
  request: Request | null;
  /** прокрутка карточки, списка, сюжета и предметов */
  scroll: number;
  list: number;
  story: number;
  items: number;
  tree: Camera | null;
  at: MapPlace | null;
  filter: Filter;
}
export const HOME: View = {
  screen: "maps", tab: "tree", map: null, quest: null, overlay: null, request: null, scroll: 0, list: 0, story: 0, items: 0, tree: null, at: null, filter: NO_FILTER,
};

export interface Tab {
  id: number;
  view: View;
  past: View[];
  future: View[];
}
export interface Strip {
  tabs: Tab[];
  active: number;
  /** недавно закрытые, последняя в конце */
  closed: { tab: Tab; index: number }[];
  /** вкладка, в которой последний раз была видна карта */
  seen?: number;
}
const REMEMBER_CLOSED = 20;

let last = 0;
export const newTab = (view: View, past: View[] = [], future: View[] = []): Tab => ({ id: ++last, view, past, future });
export const firstStrip = (view: View = HOME): Strip => {
  const tab = newTab(view);
  return { tabs: [tab], active: tab.id, closed: [] };
};

export const activeOf = (strip: Strip) => strip.tabs.find((tab) => tab.id === strip.active)!;
export const change = (strip: Strip, id: number, next: Partial<Tab>): Strip => ({ ...strip, tabs: strip.tabs.map((tab) => (tab.id === id ? { ...tab, ...next } : tab)) });

/** Новая вкладка встаёт рядом с текущей, а несколько подряд в том порядке, в каком их открыли */
export function add(strip: Strip, tab: Tab, front: boolean, group: Set<number> = new Set()): Strip {
  let index = strip.tabs.findIndex((x) => x.id === strip.active) + 1;
  while (group.has(strip.tabs[index]?.id)) index++;
  return { ...strip, tabs: strip.tabs.toSpliced(index, 0, tab), active: front ? tab.id : strip.active };
}

/** spare: что открыть, если закрыли последнюю */
export function close(strip: Strip, ids: number[], spare: View = HOME): Strip {
  const gone = strip.tabs.map((tab, index) => ({ tab, index })).filter(({ tab }) => ids.includes(tab.id));
  if (!gone.length) return strip;
  const kept = strip.tabs.filter((tab) => !ids.includes(tab.id));
  const closed = [...strip.closed, ...gone.filter(({ tab }) => tab.view.screen !== "new")].slice(-REMEMBER_CLOSED);
  if (!kept.length) return { ...firstStrip(spare), closed };
  let active = strip.active;
  if (ids.includes(active)) {
    // Сосед справа, а если его нет, слева
    const at = strip.tabs.findIndex((tab) => tab.id === active);
    active = (strip.tabs.slice(at).find((tab) => kept.includes(tab)) ?? kept.at(-1)!).id;
  }
  return { ...strip, tabs: kept, active, closed };
}
/** which: место в списке закрытых, без него последняя */
export function reopen(strip: Strip, which = strip.closed.length - 1): Strip {
  const back = strip.closed[which];
  if (!back) return strip;
  return { ...strip, tabs: strip.tabs.toSpliced(Math.min(back.index, strip.tabs.length), 0, back.tab), active: back.tab.id, closed: strip.closed.toSpliced(which, 1) };
}
export function move(strip: Strip, id: number, index: number): Strip {
  const from = strip.tabs.findIndex((tab) => tab.id === id);
  if (from < 0 || from === index) return strip;
  const tabs = strip.tabs.toSpliced(from, 1);
  return { ...strip, tabs: tabs.toSpliced(index, 0, strip.tabs[from]) };
}
/** Вкладка открыта ради предмета: страница под ним только фон */
export const isOverlayTab = (tab: Tab) => !!tab.view.overlay && !tab.past.length;
export const openedQuest = (strip: Strip, quest: string) => strip.tabs.find((tab) => tab.view.screen === "quests" && tab.view.quest === quest && !isOverlayTab(tab));

// ---------- Вид «только карта» поверх игры ----------
/** Карта, которая в программе была на экране последней: та же, даже если вкладка теперь на квесте */
export function mapPage(strip: Strip, first: string): { id: number; view: View } {
  const { id, view } = strip.tabs.find((tab) => tab.id === strip.seen) ?? activeOf(strip);
  return { id, view: { ...view, screen: "maps", overlay: null, map: view.map ?? first } };
}
/** Что сделали с картой там, видно и в программе: карта, место, этаж, показанное */
export function putMapPage(strip: Strip, id: number, { map, at, request }: View): Strip {
  const tab = strip.tabs.find((x) => x.id === id);
  return tab ? { ...change(strip, id, { view: { ...tab.view, map, at, request } }), seen: id } : strip;
}

// ---------- Файл вкладок ----------
/** Столько шагов «Назад» каждая вкладка помнит после перезапуска */
const KEEP_STEPS = 10;
export const write = (strip: Strip): string => {
  const slim = ({ view, past, future }: Tab) => ({ view, past: past.slice(-KEEP_STEPS), future: future.slice(-KEEP_STEPS) });
  return JSON.stringify({
    v: 1, active: strip.tabs.findIndex((tab) => tab.id === strip.active), seen: strip.tabs.findIndex((tab) => tab.id === strip.seen), tabs: strip.tabs.map(slim), closed: strip.closed.map(({ tab, index }) => ({ ...slim(tab), index })),
  });
};

type Raw = Record<string, unknown>;
const object = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const text = (x: unknown) => (typeof x === "string" ? x : null);
const number = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const three = (x: unknown): Camera | null => (Array.isArray(x) && x.length === 3 && x.every(Number.isFinite) ? (x as Camera) : null);

/** Высоты у места может не быть */
const isPlace = (x: unknown): x is Place => {
  const { m, p, top, bottom } = object(x);
  return typeof m === "string" && Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[2]) && (p[1] === null || Number.isFinite(p[1])) && Number.isFinite(top) && Number.isFinite(bottom);
};

/** Берём только понятное: файл мог прийти от другой версии или испортиться */
export function readView(raw: unknown, maps: Set<string>): View | null {
  const x = object(raw);
  if (x.screen !== "maps" && x.screen !== "quests" && x.screen !== "new") return null;
  const map = text(x.map);
  if (map !== null && !maps.has(map)) return null;
  const at = object(x.at);
  const asked = object(x.request);
  const places = list(asked.places).filter(isPlace).filter((p) => maps.has(p.m));
  const over = object(x.overlay);
  const f = object(x.filter);
  return {
    screen: x.screen,
    tab: QUEST_TABS.find((tab) => tab === x.tab) ?? "tree",
    map,
    quest: text(x.quest),
    overlay: text(over.item) ? { item: over.item as string } : text(object(over.box).t) ? { box: over.box as Extract<Link, { k: "box" }> } : null,
    request: maps.has(String(asked.map))
      ? {
          map: asked.map as string, places, quest: text(asked.quest), title: text(asked.title) ?? undefined, near: asked.near === true || undefined, layer: text(asked.layer) ?? undefined,
          item: text(asked.item) ?? undefined, part: text(asked.part) ?? undefined, exit: text(asked.exit) ?? undefined,
        }
      : null,
    scroll: number(x.scroll),
    list: number(x.list),
    story: number(x.story),
    items: number(x.items),
    tree: three(x.tree),
    at: maps.has(String(at.map)) ? { map: at.map as string, floor: Number.isInteger(at.floor) ? (at.floor as number) : null, camera: three(at.camera), picked: text(at.picked) } : null,
    filter: {
      trader: text(f.trader) ?? "", map: text(f.map) ?? "", kappa: f.kappa === true, active: f.active === true, hide: f.hide === true, fir: f.fir === true, keys: f.keys === true, got: f.got === true, text: text(f.text) ?? "", find: text(f.find) ?? "",
      chosen: text(f.chosen),
    },
  };
}
export function read(saved: string | null, maps: Set<string>): Strip | null {
  let raw: Raw;
  try {
    raw = object(JSON.parse(saved ?? ""));
  } catch {
    return null;
  }
  if (raw.v !== 1) return null;
  const views = (x: unknown) => list(x).map((one) => readView(one, maps)).filter((one) => !!one);
  const tabOf = (one: unknown) => {
    const { view, past, future } = object(one);
    const read = readView(view, maps);
    return read && newTab(read, views(past), views(future));
  };
  const tabs = list(raw.tabs).map(tabOf);
  const active = tabs[number(raw.active)] ?? tabs.find((tab) => !!tab);
  if (!active) return null;
  const closed = list(raw.closed).map((one) => ({ tab: tabOf(one), index: number(object(one).index) }));
  const seen = tabs[typeof raw.seen === "number" ? raw.seen : -1]?.id;
  return { tabs: tabs.filter((tab) => !!tab), active: active.id, ...(seen ? { seen } : {}), closed: closed.filter((one): one is { tab: Tab; index: number } => !!one.tab).slice(-REMEMBER_CLOSED) };
}
