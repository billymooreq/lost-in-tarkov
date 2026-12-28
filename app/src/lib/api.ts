import { invoke } from "@tauri-apps/api/core";
import type { CatalogEntry } from "./config";
import type { Text } from "./i18n.svelte";
import type { ExitKind } from "./kinds";
import type { CardData, Item, QuestData } from "./quests/book";
import type { LayerPoint, RawMark } from "./quests/finds";
import type { Legend, RawPlaces } from "./marks.svelte";
import type { TreeData } from "./quests/treeLayout";
import type { RaidView } from "./raid/hotkeys";

export type Faction = "pmc" | "scav" | "shared" | "unknown";

interface Place {
  pos: [number, number, number];
  top: number;
  bottom: number;
  outline: [number, number][];
}

export type Step = Text & { icon: string; at: [number, number, number] | null };

/** Условие: что сделать и что полезно знать */
export interface Note {
  steps: Step[];
  facts: Text[];
}

interface Pictured {
  photo: string | null;
}

export interface Extract extends Place, Pictured {
  id: string;
  name: Text;
  faction: Faction;
  /** фракция или secret */
  kind: Exclude<ExitKind, "transit">;
  item: { name: Text | null; count: number } | null;
  note: Note | null;
  /** снято рядом с выходом, а не у него самого */
  near: boolean;
  /** место примерное, ошибка в метрах */
  error: number | null;
  edge: boolean;
}

export interface Transit extends Place, Pictured {
  id: string;
  name: Text;
  target: string | null;
  note: Note | null;
  /** само место за краем рисунка, точка стоит на его краю */
  edge: boolean;
}

export interface MapData {
  name: Text;
  extracts: Extract[];
  transits: Transit[];
  /** подсказка ко всей карте */
  hint: Note | null;
  foreign: Text[];
}

/** Откуда берутся фото и большие карты */
export interface Images {
  pack: { path: string; built: string; bytes: number; layers: { map: string; floor: string | null; max: number }[] } | null;
  /** размер пакета фото квестов */
  photos: number | null;
  /** пакеты пришли вместе с программой */
  complete: boolean;
}

const parse = <T>(body: ArrayBuffer): T => JSON.parse(new TextDecoder().decode(body));

export const getCatalog = () => invoke<CatalogEntry[]>("catalog");
export const getMap = (id: string) => invoke<MapData | null>("map_data", { id });
export const getSvg = (file: string) => invoke<ArrayBuffer>("map_svg", { file });
export const getQuests = async () => parse<QuestData>(await invoke<ArrayBuffer>("dataset", { name: "quests" }));
export const getTree = async () => parse<TreeData>(await invoke<ArrayBuffer>("dataset", { name: "tree" }));
export const getItems = async () => parse<Record<string, Item>>(await invoke<ArrayBuffer>("dataset", { name: "items" }));
/** карта → что появляется → точки [x, высота, z] */
export const getLayers = async () => parse<Record<string, Record<string, LayerPoint[]>>>(await invoke<ArrayBuffer>("dataset", { name: "layers" }));
/** Где найти предмет. null: сказать нечего */
export const getFind = <T>(id: string) => invoke<T | null>("find", { id });
/** Метки четвёртой базы: одна категория на одной карте */
export const getMarks = (map: string, category: string) => invoke<RawMark[]>("marks", { map, category });
/** Что можно включить на карте: разделы, виды, рисунки */
export const getLegend = async () => parse<Legend>(await invoke<ArrayBuffer>("dataset", { name: "kinds" }));
export const getPlaces = async (map: string) => parse<RawPlaces>(await invoke<ArrayBuffer>("places", { map }));
export const getCard = (id: string) => invoke<CardData>("card", { id });

export const report = (message: string) => invoke("report", { message });
export const openLink = (url: string) => invoke("open_link", { url });
export const reportDrawn = () => invoke("map_drawn");

export const imagesStatus = () => invoke<Images>("images_status");
export const packChoose = (title: string) => invoke<Images | null>("pack_choose", { title });

export const progressLoad = () => invoke<{ text: string | null; recovered: boolean; rev: number }>("progress_load");
/** newer: другое окно успело раньше, ничего не записано. rev: номер того, что стоит сейчас */
export const progressSave = (text: string, base: number) => invoke<{ rev: number; newer: string | null; failed: boolean }>("progress_save", { text, base });
export const progressExport = (text: string, title: string) => invoke<boolean>("progress_export", { text, title });
export const progressImport = (title: string) => invoke<string | null>("progress_import", { title });

// ---------- Окна ----------
export const tabsLoad = () => invoke<string | null>("tabs_load");
export const tabsSave = (text: string) => invoke("tabs_save", { text });
/** Записка другому окну. raise: "front" вывести его вперёд, "show" показать, не отбирая ввод */
export interface Letter {
  kind: string;
  body: unknown;
}
export const mail = () => invoke<Letter[]>("mail");
export const sendMail = (to: "main" | "map", kind: string, body: unknown, raise: "front" | "show" | null) => invoke("mail_send", { to, kind, body, raise });
/** Отдельное окно карты. Возвращает страницу, которая была в нём до этого */
export const mapOpen = (view: unknown, pointer: boolean) => invoke<unknown>("map_open", { view, pointer });
export const mapState = () => invoke<{ open: boolean; pinned: boolean; view: unknown }>("map_state");
export const mapRestore = () => invoke<boolean>("map_restore");
export const mapView = (view: unknown) => invoke("map_view", { view });
export const mapPin = (on: boolean) => invoke("map_pin", { on });
export const mapReturn = () => invoke("map_return");
export const leave = () => invoke("leave");

// ---------- Режим рейда ----------
/** busy: клавиши, которые заняла другая программа. view: что сейчас показано поверх игры */
export interface RaidStatus {
  on: boolean;
  busy: RaidView[];
  view: RaidView | null;
  number: number;
}
export const raidStatus = () => invoke<RaidStatus>("raid_status");
export const raidSet = (on: boolean) => invoke<RaidStatus>("raid_set", { on });
export const raidKeys = (keys: [string, string]) => invoke<RaidStatus>("raid_keys", { keys });
export const raidPress = (view: RaidView) => invoke("raid_press", { view });
export const raidHide = () => invoke("raid_hide");
export const raidTurned = (view: RaidView) => invoke("raid_turned", { view });
export const raidSeen = (number: number) => invoke("raid_seen", { number });

export const tileUrl = (map: string, floor: number | null, z: number, x: number, y: number) =>
  `http://tile.localhost/${map}/${floor ?? "base"}/${z}/${x}/${y}`;
export const photoUrl = (file: string, thumb = false) =>
  `http://photo.localhost/${file}${thumb ? ".thumb" : ""}.webp`;
/** Фото квеста `3/квест/01` или места `2/фото/…` */
export const questPhoto = (name: string, small = false) => `http://photo.localhost/q/${name.split("/").map(encodeURIComponent).join("/")}${small ? "?s" : ""}`;
/** Значок предмета или портрет торговца */
export const iconUrl = (name: string) => `http://photo.localhost/i/${name}`;
/** Рисунок метки на карте */
export const signUrl = (name: string) => `http://photo.localhost/s/${name}`;
