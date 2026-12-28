// Где найти предмет: что лежит в данных и какие точки из этого получаются на карте.
import type { Text } from "../i18n.svelte";
import type { PointKind } from "../kinds";
import type { From, Cell, Place, Raw, Unlock } from "./book";

/** Имя в пакете фото, ширина, высота */
export type Shot = [name: string, w: number, h: number];
/** Точное место предмета */
export interface Spot {
  m: string;
  p: [number, number | null, number];
  /** что сказано о месте */
  t?: string;
  en?: string;
  ph?: Shot[];
  /** место примерное */
  a?: 1;
  /** лежит в каждом рейде */
  sure?: 1;
}
export interface Hunt {
  /** квест */
  q: string;
  t?: string;
  find?: Spot[];
  /** куда заложить */
  put?: Spot[];
  /** пояснения: здесь ничего не лежит, но место поможет понять, куда идти */
  info?: Spot[];
}
export interface Boss extends Text {
  /** надето на нём, иначе бывает в карманах, pct: как часто */
  worn?: 1;
  pct?: number;
  maps: [map: string, layer: string][];
}
export type Way = From & { need?: Cell[]; n?: number; x?: Raw<Text>; buy?: boolean; open?: Unlock["h"]; after?: string };
export interface Find {
  note?: Text & { quest?: string };
  hunt?: Hunt[];
  /** сведения не подтверждены */
  unsure?: 1;
  spots?: Spot[];
  /** метки лута, у которых бывает именно этот предмет: карта → места. Без высоты место примерное */
  loose?: Record<string, [number, number | null, number][]>;
  /** что открывает ключ, если показать на карте нечего */
  opens?: Text;
  /** категория меток → на какой карте сколько */
  cats?: [cat: string, where: [map: string, count: number][]][];
  boss?: Boss[];
  get?: Way[];
  /** квесты, за которые его дают */
  reward?: string[];
  doors?: Spot[];
}
export type Cats = Record<string, Text & { box?: string }>;
/** Метка: номер, место, точность (0 точно … 3 места нет), слова, фото */
export type RawMark = [id: number, x: number | null, y: number | null, z: number | null, trust: number, words?: string, photo?: Shot | 0];

/** Точка предмета на карте */
export interface ItemPoint {
  id: string;
  kind: PointKind;
  place: Place;
  t?: string;
  en?: string;
  ph?: Shot[];
  approx?: boolean;
  sure?: boolean;
  /** сюда закладывают, а не здесь берут */
  put?: boolean;
  /** пояснение, а не место предмета */
  info?: boolean;
  /** квестовая вещь или находка: своей метки в списке видов у неё нет */
  quest?: boolean;
  /** место для вещей такого рода */
  cat?: Text & { id: string };
}
/** Что показать: места самого предмета (а если их нет, то ящики и лут), только точные места, закладки, пояснения, двери, россыпь, категорию или босса */
export type Part = "own" | "all" | "spots" | "put" | "info" | "door" | "loose" | string;

/** Примерное место рисуем кругом такого радиуса */
const ROUGH = 10;
export const placeOf = ({ m, p, a }: Spot): Place => ({ m, p, top: p[1] ?? 0, bottom: p[1] ?? 0, ...(a ? { r: ROUGH } : {}) });
/** Точка слоя карты. Без высоты место примерное */
export type LayerPoint = [number, number | null, number];
export const layerPlace = (m: string, p: LayerPoint): Place => placeOf({ m, p, ...(p[1] === null ? { a: 1 as const } : {}) });

export interface Source {
  marks: (map: string, cat: string) => Promise<RawMark[]>;
  layer: (map: string, layer: string) => Promise<LayerPoint[]>;
}
const SAME = 0.6;

/** Есть ли у предмета свои места */
const hasOwn = (find: Find) => !!(find.spots || find.loose || find.hunt?.some((h) => h.find || h.put));

export async function pointsOf(find: Find, cats: Cats, map: string, part: Part, from: Source): Promise<ItemPoint[]> {
  const out: ItemPoint[] = [];
  const all = part === "all" || part === "own";
  const boxes = part === "all" || (part === "own" && !hasOwn(find));
  const add = (kind: PointKind, spots: Spot[] | undefined, more: Partial<ItemPoint> = {}) => {
    for (const s of spots ?? []) {
      if (s.m !== map) continue;
      out.push({ id: `${kind}-${out.length}`, kind, place: placeOf(s), ...(s.t ? { t: s.t } : {}), ...(s.en ? { en: s.en } : {}), ...(s.ph ? { ph: s.ph } : {}), ...(s.a ? { approx: true } : {}), ...(s.sure ? { sure: true } : {}), ...more });
    }
  };
  if (all || part === "spots") {
    add("mine", find.spots);
    for (const h of find.hunt ?? []) add("mine", h.find, { quest: true });
  }
  if (all || part === "put") for (const h of find.hunt ?? []) add("door", h.put, { put: true });
  if (part === "info") for (const h of find.hunt ?? []) add("mine", h.info, { info: true });
  if (part === "all" || part === "door") add("door", find.doors);
  if (all || part === "loose") for (const p of find.loose?.[map] ?? []) out.push({ id: `loot-${out.length}`, kind: "loot", place: layerPlace(map, p), ...(p[1] === null ? { approx: true } : {}) });
  const known = [...out];
  for (const [cat, where] of find.cats ?? []) {
    if (!(part === cat || boxes) || !where.some(([m]) => m === map)) continue;
    const { box, ...words } = cats[cat];
    const name = { ...words, id: cat };
    if (box) {
      for (const p of await from.layer(map, `box:${box}`)) out.push({ id: `box-${out.length}`, kind: "box", place: layerPlace(map, p), cat: name, ...(p[1] === null ? { approx: true } : {}) });
      continue;
    }
    for (const [, x, y, z, trust, words, photo] of await from.marks(map, cat)) {
      if (x === null || z === null) continue;
      // Та же точка уже есть: её мы знаем точнее
      if (all && known.some((k) => Math.hypot(k.place.p[0] - x, k.place.p[2] - z) < SAME)) continue;
      const approx = trust === 2;
      out.push({
        id: `loot-${out.length}`, kind: "loot", place: placeOf({ m: map, p: [x, y, z], ...(approx ? { a: 1 } : {}) }), cat: name, ...(approx ? { approx: true } : {}), ...(words ? { t: words } : {}), ...(photo ? { ph: [photo] } : {}),
      });
    }
  }
  if (part.startsWith("boss:")) for (const p of await from.layer(map, part)) out.push({ id: `boss-${out.length}`, kind: "boss", place: layerPlace(map, p), ...(p[1] === null ? { approx: true } : {}) });
  return out;
}

/** Карта → сколько мест самого предмета на ней, а если своих нет, то ящиков и лута. Больше мест, раньше карта */
export function mapsOf(find: Find): [map: string, count: number][] {
  const count = new Map<string, number>();
  const add = (m: string, n: number) => count.set(m, (count.get(m) ?? 0) + n);
  for (const s of [...(find.spots ?? []), ...(find.hunt ?? []).flatMap((h) => [...(h.find ?? []), ...(h.put ?? [])])]) add(s.m, 1);
  for (const [m, list] of Object.entries(find.loose ?? {})) add(m, list.length);
  if (!hasOwn(find)) for (const [, where] of find.cats ?? []) for (const [m, n] of where) add(m, n);
  const exact = (m: string) => Number([...(find.spots ?? []), ...(find.hunt ?? []).flatMap((h) => h.find ?? [])].some((s) => s.m === m));
  return [...count].sort((a, b) => (find.loose ? 0 : exact(b[0]) - exact(a[0])) || b[1] - a[1]);
}
/** Известно ли о предмете хоть что-то, кроме того, где его купить */
export const isKnown = (find: Find | null) => !!find && !!(find.spots || find.loose || find.cats || find.hunt || find.boss || find.reward || find.note || find.doors || find.opens);
