// Этажи карты. Границы этажей заданы у tarkov.dev, спорные места решены вручную.
import rulings from "../../content/floors.json";
import storeys from "../../content/storeys.json";
import names from "../locales/floors.json";
import type { Extent, MapConfig } from "./config";
import type { Text } from "./i18n.svelte";

/** Номер в config.floors, null: основной этаж */
export type FloorId = number | null;

/** Точка на других этажах: их названия и как туда попасть */
export interface Elsewhere {
  names: Text[];
  open: () => void;
}

export interface Zone {
  pos: [number, number, number];
  top: number;
  bottom: number;
}

/** «карта/этаж»: у этой карты свои слова, как в игре и в прохождениях */
const DICTIONARY: Record<string, Text> = names;
export const isKnownFloor = (name: string) => name in DICTIONARY;
/** Незнакомый этаж показываем так, как его назвал источник */
export const floorName = (map: MapConfig, id: FloorId): Text => {
  const name = id === null ? (map.baseName ?? "Main") : map.floors[id].name;
  return DICTIONARY[`${map.id}/${name}`] ?? DICTIONARY[name] ?? { ru: name, en: name };
};

const baseExtents = (map: MapConfig): Extent[] =>
  map.heightRange ? [{ height: map.heightRange, areas: [] }] : [];

/** Дома на склонах стоят на разной высоте, поэтому этажи с обычными названиями идут по названиям, а не по метрам */
const LADDER = ["Underground 2", "Underground", "Main", "2nd Floor", "3rd Floor", "4th Floor", "5th Floor"];

/** Этажи снизу вверх */
export function floorOrder(map: MapConfig): FloorId[] {
  const all: FloorId[] = [null, ...map.floors.keys()];
  const rung = (id: FloorId) => LADDER.indexOf(id === null ? (map.baseName ?? "Main") : map.floors[id].name);
  if (all.every((id) => rung(id) >= 0)) return all.sort((a, b) => rung(a) - rung(b));
  const range = (id: FloorId) => {
    const extents = id === null ? baseExtents(map) : map.floors[id].extents;
    if (!extents.length) return [-1000, 1000];
    return [Math.min(...extents.map((e) => e.height[0])), Math.max(...extents.map((e) => e.height[1]))];
  };
  const ranges = new Map<FloorId, number[]>(all.map((id) => [id, range(id)]));
  return [...ranges.keys()].sort((a, b) => {
    const [x, y] = [ranges.get(a)!, ranges.get(b)!];
    return x[0] - y[0] || x[1] - y[1];
  });
}

/** Решения по спорным местам: content/floors.json, у каждого записана причина */
interface Ruling {
  map: string;
  /** «main»: основной, «?»: этаж не точно, список: большая зона сразу на нескольких */
  floor: string | string[];
  at?: number[][];
  box?: number[][];
}
const NEAR = 1;
const rulingFor = (zone: Zone, map: MapConfig) =>
  (rulings as Ruling[]).find(
    (r) =>
      r.map === map.id &&
      (r.box
        ? zone.pos.every((v, i) => v >= r.box![0][i] && v <= r.box![1][i])
        : r.at!.some((at) => zone.pos.every((v, i) => Math.abs(v - at[i]) < NEAR))),
  );

/** Этаж на этой высоте. Сперва здание, в котором стоит место, потом общие срезы карты. undefined: ничего не подошло */
function floorAt(zone: Zone, height: number, map: MapConfig): FloorId | undefined {
  const [x, , z] = zone.pos;
  const between = (v: number, a: number, b: number) => v >= Math.min(a, b) && v <= Math.max(a, b);
  // Верхняя граница своя, нижняя нет: ровно на стыке остаёмся на нижнем этаже
  const fits = ({ height: [low, high] }: Extent) => height > low && height <= high;
  const inside = ({ areas }: Extent) => areas.some(([a, b]) => between(x, a[0], b[0]) && between(z, a[1], b[1]));
  const find = (test: (e: Extent) => boolean) => map.floors.findIndex((f) => f.extents.some(test));
  const building = find((e) => inside(e) && fits(e));
  if (building >= 0) return building;
  const common = find((e) => !e.areas.length && fits(e));
  if (common >= 0) return common;
  return !map.heightRange || fits({ height: map.heightRange, areas: [] }) ? null : undefined;
}

/** Дома, у которых этажи на карте не нарисованы: content/storeys.json. Отсчёт от этажа, на который заходят с улицы */
interface House {
  map: string;
  /** углы дома: x, z */
  box?: number[][];
  /** от этой высоты начинается следующий этаж */
  up?: number;
  /** до этой высоты предыдущий */
  down?: number;
  /** отдельные места без верной высоты: их этаж назван словами */
  at?: number[][];
}
/** 1: место выше входа в дом, -1: ниже. Только там, где показать сам этаж нечем */
export function storeyOf([x, y, z]: readonly [number, number | null, number], map: string): -1 | 0 | 1 {
  for (const h of storeys as House[]) {
    if (h.map !== map) continue;
    if (h.at?.some((at) => Math.abs(x - at[0]) < NEAR && Math.abs(z - at[1]) < NEAR)) return 1;
    if (!h.box || y === null || x < h.box[0][0] || x > h.box[1][0] || z < h.box[0][1] || z > h.box[1][1]) continue;
    if (h.up !== undefined && y >= h.up) return 1;
    if (h.down !== undefined && y <= h.down) return -1;
  }
  return 0;
}

/** Ближе к дому место с неизвестной высотой может быть и внутри */
const BESIDE = 5;
/** Под открытым небом: рядом нет дома с этажами, значит, этаж основной, даже если высота неизвестна */
export function isOutdoors(x: number, z: number, map: MapConfig): boolean {
  const extents = map.floors.flatMap((f) => f.extents);
  const near = (v: number, a: number, b: number) => v >= Math.min(a, b) - BESIDE && v <= Math.max(a, b) + BESIDE;
  return extents.length > 0 && extents.every(({ areas }) => areas.length > 0 && !areas.some(([a, b]) => near(x, a[0], b[0]) && near(z, a[1], b[1])));
}

/** Игрок стоит на полу, а не в середине зоны */
const FEET = 1;

/**
 * Этажи места. Отсюда берут всё: точка, значок в списке этажей, стрелка и «Показать на карте».
 * Обычно этаж один, у большой зоны несколько. null: этаж не точно, такое место видно на всех и ничего не зажигает.
 */
export function floorsOf(zone: Zone, map: MapConfig): FloorId[] | null {
  const ruling = rulingFor(zone, map);
  if (ruling?.floor === "?") return null;
  if (ruling) return [ruling.floor].flat().map((name) => floorByName(map, name));
  const [, y] = zone.pos;
  return [floorAt(zone, Math.max(zone.bottom, y - FEET), map) ?? floorAt(zone, y, map) ?? null];
}
function floorByName(map: MapConfig, name: string): FloorId {
  const id = map.floors.findIndex((f) => f.name === name);
  return id >= 0 ? id : null;
}

/** Главный этаж места. undefined: не точно (null это основной этаж!) */
export const homeFloor = (zone: Zone, map: MapConfig): FloorId | undefined => floorsOf(zone, map)?.[0];
/** Этаж, который открыть ради места. Если оно видно и на открытом, остаёмся */
export function floorFor(zone: Zone, map: MapConfig, open: FloorId): FloorId {
  const floors = floorsOf(zone, map);
  return !floors || floors.includes(open) ? open : floors[0];
}

/** Где зона относительно выбранного этажа: 0 на нём, 1 выше, -1 ниже */
export function levelOf(zone: Zone, map: MapConfig, active: FloorId): -1 | 0 | 1 {
  const floors = floorsOf(zone, map);
  if (!floors || floors.includes(active)) return 0;
  const order = floorOrder(map);
  return order.indexOf(floors[0]) > order.indexOf(active) ? 1 : -1;
}

/** Зона задевает несколько этажей: этаж определяем по полу, а место просим проверить глазами */
export function isDoubtful(zone: Zone, map: MapConfig): boolean {
  if (rulingFor(zone, map)) return false;
  const step = 0.25;
  const seen = new Set<FloorId | undefined>();
  for (let y = zone.bottom; y <= zone.top; y += step) seen.add(floorAt(zone, y, map));
  seen.delete(undefined);
  return seen.size > 1;
}
