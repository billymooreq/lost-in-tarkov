// Что можно включить на карте: лут, ключи, ящики, двери, рычаги. Список общий, точки читаются по одной карте.
import { getLegend, getPlaces, report, signUrl } from "./api";
import type { Picture } from "./engine";
import type { Text } from "./i18n.svelte";
import type { Place } from "./quests/book";
import type { Shot } from "./quests/finds";

export interface KindRow extends Text {
  id: string;
  /** рисунок в списке */
  sign: string;
}
export interface Section extends Text {
  id: string;
  kinds: KindRow[];
}
export interface Legend {
  sections: Section[];
  /** категория меток → точное название и обычный рисунок */
  names: Record<string, Text & { s?: string }>;
  /** рисунок → ширина и высота на карте, во сколько раз файл крупнее */
  signs: Record<string, [w: number, h: number, k: number]>;
  /** карта → вид → сколько точек */
  counts: Record<string, Record<string, number>>;
}
/** Рычаг: что он включает и какой выход открывает. Код двери */
export type Extra = Partial<Text> & { exit?: Text; code?: string };
/** Как выглядит точка и что о ней сказано */
export interface Look extends Text {
  s: string;
  key?: string[];
  t?: string;
  ph?: Shot;
  extra?: Extra;
}
type Row = [x: number, y: number | null, z: number, sign: string, cat: string, rough?: 0 | 1, words?: string | 0, photo?: Shot | 0, keys?: string[] | 0, extra?: Extra];
export type RawPlaces = Record<string, Row[]>;
export interface Spot {
  id: string;
  place: Place;
  look: Look;
  /** категория меток */
  cat: string;
  rough: boolean;
}

let legend = $state.raw<Legend | null>(null);
let loading: Promise<void> | undefined;
export const loadLegend = () => (loading ??= getLegend().then((all) => void (legend = all), (error) => void report(`kinds: ${error}`)));
export const getAll = () => legend;
export const nameOf = (cat: string) => legend?.names[cat];

/** Последние карты: ходить туда и обратно можно без чтения с диска */
const recent = new Map<string, Promise<Record<string, Spot[]>>>();
export function placesOf(map: string): Promise<Record<string, Spot[]>> {
  const known = recent.get(map) ?? Promise.all([getPlaces(map), loadLegend()]).then(([raw]) => read(map, raw));
  recent.delete(map);
  recent.set(map, known);
  if (recent.size > 2) recent.delete(recent.keys().next().value!);
  return known;
}
export const read = (map: string, raw: RawPlaces, names = legend?.names) =>
  Object.fromEntries(
    Object.entries(raw).map(([kind, rows]) => [
      kind,
      rows.map(([x, y, z, s, cat, rough, t, ph, key, extra], i): Spot => ({
        id: `kind-${kind}-${i}`,
        place: { m: map, p: [x, y, z], top: y ?? 0, bottom: y ?? 0 },
        look: { ru: names?.[cat]?.ru ?? "", en: names?.[cat]?.en ?? "", s, ...(t ? { t } : {}), ...(ph ? { ph } : {}), ...(key ? { key } : {}), ...(extra ? { extra } : {}) },
        cat,
        rough: rough === 1,
      })),
    ]),
  );

const images = new Map<string, { img: HTMLImageElement; ready: boolean }>();
/** Рисунок для карты. Не прочитан: читаем и зовём drawn, когда готов */
export function pictureOf(name: string, drawn: () => void): Picture | null {
  const size = legend?.signs[name];
  if (!size) return null;
  let image = images.get(name);
  if (!image) {
    const fresh = { img: new Image(), ready: false };
    images.set(name, (image = fresh));
    fresh.img.onload = () => ((fresh.ready = true), drawn());
    fresh.img.src = signUrl(name);
  }
  return image.ready ? { img: image.img, w: size[0], h: size[1], k: size[2] } : null;
}
