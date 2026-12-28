// Общее состояние окна: настройки, вкладки, переходы «Назад» и «Вперёд», связь с другим окном.
import { tick } from "svelte";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { CatalogEntry } from "./config";
import type { Text } from "./i18n.svelte";
import { type Letter, mail, mapOpen, mapState, mapView, raidTurned, sendMail, tabsLoad, tabsSave } from "./api";
import type { Place, Quest } from "./quests/book";
import type { RaidView } from "./raid/hotkeys";
import { onSettings, readSettings, saveSettings, settingsText, viewBefore } from "./settings";
import {
  activeOf, add, type Camera, change, close, type Filter, firstStrip, HOME, type MapPlace, isOverlayTab, mapPage, move, newTab, NO_FILTER, openedQuest, type Overlay, type QuestTab, putMapPage, read, readView, reopen, type Request,
  type Screen, type Strip, type View, write,
} from "./tabs";

export type { Camera, Overlay, QuestTab, Request };

/** Это отдельное окно карты, а не основное */
export const apart = getCurrentWebviewWindow().label === "map";
/** Это окно поверх игры. Вкладки, отметки и настройки у него те же, что у основного */
export const raid = getCurrentWebviewWindow().label === "raid";

// ---------- Настройки: общие на оба окна ----------
const saved = settingsText();
export const settings = $state(readSettings(saved));
const takeSettings = (text: string | null) => Object.assign(settings, readSettings(text));
onSettings(takeSettings);
export const keepSettings = () => saveSettings($state.snapshot(settings));

// ---------- Вкладки ----------
let catalog = $state.raw<CatalogEntry[]>([]);
let strip = $state.raw<Strip>(firstStrip());
/** Фильтры открытой вкладки: их правят прямо полями ввода */
const filter = $state<Filter>({ ...NO_FILTER });
/** Каждый переход: новый объект. how: "go" внутри вкладки, "switch" другая вкладка или «Назад» */
let arrival = $state.raw<{ view: View; how: "go" | "switch" }>({ view: HOME, how: "switch" });
/** раздел или квест, к которому должно подъехать дерево */
let flight = $state.raw<{ id: string } | null>(null);
/** Отдельное окно карты открыто */
let mapApart = $state(false);

/** Вид «только карта»: на его время полоса из одной страницы, а настоящая ждёт здесь. id: чья это карта, null: из отдельного окна */
let held = $state.raw<{ strip: Strip; id: number | null; from: string } | null>(null);

const tab = $derived(activeOf(strip));
const view = $derived(tab.view);
const quest = $derived(view.quest);
const request = $derived(view.request);
const overlay = $derived(view.overlay);

/** Живые части экрана: у них спрашиваем прокрутку и положение */
export const live = {
  card: null as HTMLElement | null,
  list: null as HTMLElement | null,
  tree: null as (() => Camera) | null,
  map: null as (() => MapPlace) | null,
};

/** Открытая страница такой, какая она сейчас на экране */
function capture(): View {
  const own = view;
  const quests = own.screen === "quests";
  const list = own.tab === "story" || own.tab === "items" ? own.tab : "list";
  return {
    ...own,
    scroll: quests && own.quest && live.card ? live.card.scrollTop : own.scroll,
    ...(quests && !own.quest && live.list ? { [list]: live.list.scrollTop } : {}),
    tree: quests && live.tree ? live.tree() : own.tree,
    at: own.screen === "maps" && live.map ? live.map() : own.at,
    filter: $state.snapshot(filter),
  };
}
const stash = () => (strip = change(strip, strip.active, { view: capture() }));
function arrive(how: "go" | "switch") {
  const next = activeOf(strip).view;
  if (next.screen === "maps" && !held) strip = { ...strip, seen: strip.active };
  Object.assign(filter, next.filter);
  arrival = { view: next, how };
  touch();
}

const LONGEST = 100;
/** Нажали средней кнопкой, с Ctrl или выбрали в меню: переход откроет новую вкладку */
let aside = false;
let group = new Set<number>();
export function inNewTab(action: () => void) {
  aside = true;
  try {
    action();
  } finally {
    aside = false;
  }
}

function go(next: Partial<View>) {
  // Карта поверх игры умеет только карту: за квестом открываем всю программу
  if (held && !aside && next.screen && next.screen !== "maps") turn("app");
  const from = capture();
  const other = next.map !== undefined && next.map !== from.map;
  const target: View = {
    ...from, overlay: null, ...(next.quest !== undefined && next.quest !== from.quest ? { scroll: 0 } : {}), ...(other || next.request ? { at: null } : {}), ...(aside ? { request: null } : {}), ...next,
  };
  if (aside) {
    const fresh = newTab(target);
    if (held) held = { ...held, strip: add(held.strip, fresh, false, group) };
    else strip = add(strip, fresh, false, group);
    group.add(fresh.id);
    touch();
    return;
  }
  strip = change(strip, strip.active, { view: target, past: [...tab.past.slice(1 - LONGEST), from], future: [] });
  arrive("go");
}
function front(id: number) {
  if (id === strip.active || !strip.tabs.some((x) => x.id === id)) return;
  stash();
  strip = { ...strip, active: id };
  group = new Set();
  arrive("switch");
}
/** Правка полосы, после которой открытой могла стать другая вкладка */
function rebuild(edit: (now: Strip) => Strip) {
  stash();
  const was = strip.active;
  strip = edit(strip);
  if (strip.active !== was) {
    group = new Set();
    arrive("switch");
  } else touch();
}
const spare = (): View => ({ ...HOME, map: view.map });

// ---------- Запись на диск ----------
let timer = 0;
let written = "";
let ready = false;
/** Последнее слово о вкладках за этим окном. Пришли вкладки из другого: молчим, пока здесь ничего не нажали */
let mine = true;
for (const kind of ["pointerdown", "wheel", "keydown", "click"]) addEventListener(kind, () => (mine = true), { capture: true, passive: true });
/** Что-то сдвинулось: записать, когда успокоится */
export function touch() {
  if (!ready) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => void flush(), 800);
}
export async function flush() {
  if (!ready || !mine) return;
  clearTimeout(timer);
  stash();
  if (held && held.id === null && JSON.stringify(view) !== held.from) {
    held = { ...held, from: JSON.stringify(view) };
    void sendMail("map", "view", view, null);
  }
  const text = apart ? JSON.stringify(view) : write(together());
  if (text === written) return;
  written = text;
  await (apart ? mapView(JSON.parse(text)) : tabsSave(text));
}

// ---------- Окно поверх игры ----------
/** Полоса вместе с тем, что сделали в виде «только карта» */
const together = () => (held ? (held.id === null ? held.strip : putMapPage(held.strip, held.id, view)) : strip);
/** Карта, которая открыта отдельным окном: тогда и поверх игры она же */
let apartView: View | null = null;
const FIRST = "customs";
/** Вкладки в программе ещё не трогали: там открыта первая карта, её и показываем */
const firstMap = () => (activeOf(held?.strip ?? strip).view.screen === "maps" ? catalog[0] : (catalog.find((m) => m.id === FIRST) ?? catalog[0])).id;
function hold(own: Strip) {
  const page = apartView ? { id: null, view: { ...apartView, screen: "maps" as const, overlay: null } } : mapPage(own, firstMap());
  strip = firstStrip(page.view);
  held = { strip: own, id: page.id, from: JSON.stringify(page.view) };
}
/** Сменить вид: «только карта» или «вся программа». tell: Rust об этом ещё не знает */
function turn(next: RaidView, tell = true) {
  if ((next === "map") === !!held) return;
  stash();
  if (next === "map") hold(strip);
  else {
    strip = together();
    held = null;
  }
  arrive("switch");
  if (tell) void raidTurned(next);
}
export const setView = (next: RaidView) => turn(next, false);

/** В другом окне открыли, закрыли или передвинули вкладки */
export async function takeTabs() {
  if (apart || !ready) return;
  const before = mine;
  mine = false;
  const [text, map] = await Promise.all([tabsLoad(), raid ? mapState() : null]);
  // Пока читали, здесь что-то нажали: последнее слово за этим окном
  if (mine) return touch();
  mine = before;
  const ids = new Set(catalog.map((m) => m.id));
  const beside = map?.open ? readView(map.view, ids) : null;
  const same = JSON.stringify(beside) === JSON.stringify(apartView);
  if (raid) apartView = beside;
  const next = text !== null && text !== written ? read(text, ids) : null;
  if (!next && (same || !held)) return;
  clearTimeout(timer);
  if (next) written = text!;
  const own = next ?? held!.strip;
  if (held) hold(own);
  else strip = own;
  arrive("switch");
  clearTimeout(timer);
  mine = false;
}

// ---------- Другое окно ----------
const send = (kind: string, body: unknown, raise: "front" | "show" | null = null) => void sendMail(apart ? "main" : "map", kind, body, raise);
/** Квест, за которым пойдёт карта. Решает карта: у неё и переключатель, и открытая локация */
export const followQuest = (id: string) => mapApart && send("follow", { id, move: !settling });
let onFollow: (quest: string, move: boolean) => void = () => {};
export const setFollower = (action: typeof onFollow) => (onFollow = action);
/** Окно карты только что появилось: в нём остаётся то, что вытащили, за открытым раньше квестом оно не уходит */
let settling = false;
function setApart() {
  mapApart = settling = true;
  void tick().then(() => (settling = false));
}

const HANDLERS: Record<string, (body: never) => void> = {
  // Просьбы отдельной карте
  show: (body: Request) => show(body),
  follow: ({ id, move: moves }: { id: string; move: boolean }) => onFollow(id, moves),
  view: (body: unknown) => {
    const next = readView(body, new Set(catalog.map((m) => m.id)));
    if (next) {
      strip = change(strip, strip.active, { view: next, past: [], future: [] });
      arrive("switch");
    }
  },
  // Просьбы основному окну
  open: (body: Partial<View>) => (body.quest ? openQuestId(body.quest) : go(body)),
  back: ({ view: body, front: shown }: { view: unknown; front: boolean }) => {
    mapApart = false;
    returned(body, shown);
  },
};
function returned(body: unknown, shown: boolean) {
  const next = readView(body, new Set(catalog.map((m) => m.id)));
  if (next) rebuild((now) => add(now, newTab(next), shown));
}
function handle({ kind, body }: Letter) {
  mine = true;
  // «tab:номер»: у каждой новой вкладки своя записка, чтобы они не затирали друг друга
  if (kind.startsWith("tab:")) inNewTab(() => HANDLERS.open(body as never));
  else HANDLERS[kind]?.(body as never);
}
export async function readMail() {
  for (const letter of await mail()) handle(letter);
}
/** Окно просыпается: что изменилось, пока оно спало */
export const catchUp = () => takeSettings(settingsText());

// ---------- Переходы ----------
function show(next: Request) {
  if (catalog.some((m) => m.id === next.map)) go({ screen: "maps", map: next.map, request: next });
}
function openQuestId(id: string) {
  if (held && !aside) turn("app");
  const open = openedQuest(strip, id);
  if (!open || (open.id === strip.active && view.overlay && !aside)) return go({ screen: "quests", quest: id });
  front(open.id);
  if (view.overlay) app.closeOverlay();
}

export const app = {
  get catalog() {
    return catalog;
  },
  get strip() {
    return strip;
  },
  get arrival() {
    return arrival;
  },
  get filter() {
    return filter;
  },
  get screen() {
    return view.screen;
  },
  get tab() {
    return view.tab;
  },
  get map() {
    return view.map;
  },
  get quest() {
    return quest;
  },
  get overlay() {
    return overlay;
  },
  get request() {
    return request;
  },
  get flight() {
    return flight;
  },
  get mapApart() {
    return mapApart;
  },
  /** Поверх игры только карта: ни полосы, ни панели, ни кнопок */
  get bare() {
    return held !== null;
  },
  get canBack() {
    return tab.past.length > 0;
  },
  get canForward() {
    return tab.future.length > 0;
  },

  /** Вкладки с прошлого раза. Файла нет или он испорчен: одна вкладка с тем, что было открыто */
  start(maps: CatalogEntry[], text: string | null) {
    catalog = maps;
    const ids = new Set(maps.map((m) => m.id));
    const before = viewBefore(saved);
    strip = read(text, ids) ?? firstStrip(before.map === null || ids.has(before.map) ? before : { ...before, map: null });
    arrive("switch");
    ready = true;
  },
  /** Отдельное окно карты: одна страница, без вкладок */
  startApart(maps: CatalogEntry[], page: unknown) {
    catalog = maps;
    strip = firstStrip({ ...(readView(page, new Set(maps.map((m) => m.id))) ?? HOME), screen: "maps", overlay: null });
    arrive("switch");
    ready = true;
  },

  back() {
    const to = tab.past.at(-1);
    if (!to) return;
    strip = change(strip, strip.active, { view: to, past: tab.past.slice(0, -1), future: [...tab.future, capture()] });
    arrive("switch");
  },
  forward() {
    const to = tab.future.at(-1);
    if (!to) return;
    strip = change(strip, strip.active, { view: to, past: [...tab.past, capture()], future: tab.future.slice(0, -1) });
    arrive("switch");
  },

  mapOf: (id: string) => catalog.find((m) => m.id === id),
  mapName: (id: string): Text => catalog.find((m) => m.id === id)?.name ?? { ru: id, en: id },
  openScreen(screen: Screen) {
    if (aside || screen !== view.screen) go({ screen, ...(aside ? { quest: null } : {}) });
    // Второе нажатие на «Квесты» закрывает карточку
    else if (screen === "quests" && view.quest) go({ quest: null });
  },
  openSection(section: QuestTab) {
    if (aside || section !== view.tab || view.quest || view.screen !== "quests") go({ screen: "quests", tab: section, quest: null });
  },
  openMap(map: string) {
    if (apart && aside) send(`tab:map:${map}`, { screen: "maps", map });
    else if (aside || map !== view.map || view.request || view.screen !== "maps") go({ screen: "maps", map, request: null });
  },
  openQuest(item: Pick<Quest, "id" | "section">) {
    if (apart) return aside ? send(`tab:${item.id}`, { quest: item.id }) : send("open", { quest: item.id }, "front");
    if (item.section) {
      go({ screen: "quests", tab: "tree", quest: null });
      if (!aside) flight = { id: item.id };
    } else openQuestId(item.id);
  },
  closeQuest() {
    go({ quest: null });
  },
  /** Квест переезжает в свою вкладку, а здесь снова то, что было до него */
  moveQuest() {
    const own = capture();
    const next = newTab(own);
    app.back();
    if (view.quest === own.quest && view.screen === "quests") strip = change(strip, strip.active, { view: { ...view, quest: null } });
    rebuild((now) => add(now, next, true));
  },
  openOverlay(next: Overlay) {
    go({ overlay: next });
  },
  /** Крестик: просто убрать карточку, в «Назад» от неё ничего не остаётся */
  closeOverlay() {
    // Предмет был открыт своей вкладкой: закрываем её целиком
    if (isOverlayTab(tab) && strip.tabs.length > 1) {
      const at = strip.tabs.indexOf(tab);
      const { id } = tab;
      return rebuild((now) => close({ ...now, active: now.tabs[at ? at - 1 : 1].id }, [id]));
    }
    const last = tab.past.at(-1);
    const own = last && !last.overlay && last.quest === view.quest && last.screen === view.screen && last.map === view.map;
    strip = change(strip, strip.active, { view: { ...view, overlay: null }, ...(own ? { past: tab.past.slice(0, -1) } : {}) });
    touch();
  },
  /** Показать на большой карте. Мест может и не быть, тогда просто открываем карту */
  showOnMap(next: Request) {
    // Открыта отдельная карта: место показывает она, а здесь продолжают читать
    if (mapApart && !aside && !apart) {
      if (view.overlay) app.closeOverlay();
      send("show", next, "show");
    } else show(next);
  },
  /** Места с разных карт: начинаем с первой */
  showPlaces(places: Place[], item: Quest | null, title?: string) {
    const map = places[0].m;
    app.showOnMap({ map, places: places.filter((p) => p.m === map), quest: item?.id ?? null, title });
  },
  /** Точки предмета. part: только точные места, одна категория, босс, дверь. place: открыть карточку этого места */
  showItem(id: string, map: string, title: string, part = "own", place?: Place) {
    app.showOnMap({ map, places: place ? [place] : [], quest: null, item: id, part, title });
  },
  /** Показанное больше не нужно */
  forgetRequest() {
    if (!view.request) return;
    strip = change(strip, strip.active, { view: { ...view, request: null } });
    touch();
  },
  /** Карта идёт за квестом: в «Назад» такие шаги не копятся */
  follow(next: Request) {
    strip = change(strip, strip.active, { view: { ...capture(), at: null, map: next.map, request: next } });
    arrive("go");
  },
  landed() {
    flight = null;
  },

  // ---------- Полоса вкладок ----------
  front,
  frontAt(index: number) {
    const target = strip.tabs.at(index);
    if (target) front(target.id);
  },
  /** Соседняя вкладка по кругу */
  turn(by: 1 | -1) {
    const index = strip.tabs.findIndex((x) => x.id === strip.active);
    front(strip.tabs[(index + by + strip.tabs.length) % strip.tabs.length].id);
  },
  blank() {
    rebuild((now) => add(now, newTab({ ...HOME, screen: "new", map: view.map }), true));
  },
  close(ids: number[]) {
    rebuild((now) => close(now, ids, spare()));
  },
  reopen(which?: number) {
    const from = view.screen === "new" ? strip.active : null;
    rebuild((now) => {
      const next = reopen(now, which);
      // Страница «Новая вкладка» своё дело сделала
      return from !== null && which !== undefined && next !== now ? close(next, [from]) : next;
    });
  },
  move(id: number, index: number) {
    strip = move(strip, id, index);
    touch();
  },
  copy(id: number) {
    rebuild((now) => add({ ...now, active: id }, newTab(now.tabs.find((x) => x.id === id)!.view), true));
  },
  /** Окно карты открылось само, с прошлого раза */
  restored: setApart,
  /** Карта этой вкладки уходит в отдельное окно. pointer: туда, где сейчас курсор */
  async detach(id: number, pointer: boolean) {
    stash();
    const own = strip.tabs.find((x) => x.id === id);
    if (!own || own.view.screen !== "maps") return;
    const replaced = await mapOpen({ ...own.view, overlay: null, map: own.view.map ?? catalog[0].id }, pointer);
    setApart();
    rebuild((now) => {
      const at = now.tabs.findIndex((x) => x.id === id);
      const page = replaced ? readView(replaced, new Set(catalog.map((m) => m.id))) : null;
      // Прежняя карта из окна возвращается на место этой вкладки: ничего не теряется
      const back = page ? newTab(page) : null;
      const kept = back ? { ...now, tabs: now.tabs.toSpliced(at + 1, 0, back) } : now;
      const next = close(kept, [id], { ...HOME, screen: "quests" });
      return { ...next, closed: now.closed };
    });
  },
};
