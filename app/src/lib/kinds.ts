import type { SpotGroup } from "./quests/book";

// Типы маркеров: у каждого своя форма и цвет, чтобы различались и без цвета.
/** Точки предмета: его точное место, лут, контейнер, босс, дверь ключа */
export type PointKind = "mine" | "loot" | "box" | "boss" | "door" | "sign";
export type Kind = "pmc" | "scav" | "shared" | "secret" | "transit" | "unknown" | "layer" | PointKind | SpotGroup;
/** Всё, что есть в панели выходов */
export type ExitKind = Exclude<Kind, SpotGroup | PointKind | "layer">;

interface KindInfo {
  color: string;
  /** контуры в квадрате 24×24: форма и знак внутри */
  shape: string;
  glyph: string;
}

const STAR = "M12 .6l3.6 7.2 7.9 1.1-5.7 5.6 1.4 7.9-7.2-3.8-7.1 3.8 1.4-7.9L.5 8.9l8-1.1z";

export const KINDS: Record<Kind, KindInfo> = {
  pmc: {
    color: "#c3ea4d",
    shape: "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z",
    glyph: "M7.5 12h8M12.2 8.2 16 12l-3.8 3.8",
  },
  scav: {
    color: "#ffa040",
    shape: "M12 1.8 23 21.4H1z",
    glyph: "M8.2 15.6h7M12.6 12.4l3.2 3.2-3.2 3.2",
  },
  shared: {
    color: "#7cd4ff",
    shape: "M12 .8 23.2 12 12 23.2.8 12z",
    glyph: "M7.5 12h9M10 9l-3 3 3 3M14 9l3 3-3 3",
  },
  secret: {
    color: "#b8a0ff",
    shape: "M12 .8 21.8 6.4v11.2L12 23.2 2.2 17.6V6.4z",
    glyph: "M12 7.4a2.4 2.4 0 1 0 0 4.8a2.4 2.4 0 1 0 0-4.8zM12 12.4v4.4",
  },
  transit: {
    color: "#f58bd6",
    shape: "M2 4h13l7.5 8L15 20H2l4.5-8z",
    glyph: "M10 8.5 13.5 12 10 15.5",
  },
  unknown: {
    color: "#d5dadb",
    shape: "M4 3h16v18H4z",
    glyph: "M9 9.5a3 3 0 1 1 4 2.8c-.7.3-1 .8-1 1.7M12 17v.1",
  },
  // Временный слой по ссылке: появления и контейнеры
  layer: { color: "#ff7a6b", shape: "M12 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12z", glyph: "M12 12v.1" },
  // Точки предмета. Точное место крупное, остальное мельче: «может появиться»
  mine: { color: "#35e0a4", shape: "M12 1.5a10.5 10.5 0 1 0 0 21a10.5 10.5 0 1 0 0-21z", glyph: "M12 7v10M7 12h10" },
  loot: { color: "#8fd8c0", shape: "M12 5.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z", glyph: "M12 12v.1" },
  box: { color: "#8fd8c0", shape: "M5.5 6.5h13v11h-13z", glyph: "M9.5 12h5" },
  boss: { color: "#ff7a6b", shape: "M12 3.5l8.5 8.5-8.5 8.5L3.5 12z", glyph: "M9.5 9.5l5 5M14.5 9.5l-5 5" },
  door: { color: "#e8c07a", shape: "M5 2.5h14v19H5z", glyph: "M14.5 12v.1M9 7h6" },
  // Точка со своим рисунком: форма видна, только пока он не прочитан
  sign: { color: "#d5dadb", shape: "M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z", glyph: "" },
  // Места квестов: звёзды, чтобы не путать с выходами
  active: { color: "#ffd83a", shape: STAR, glyph: "M12 8.2v4.6M12 16v.1" },
  open: { color: "#f0e3b0", shape: STAR, glyph: "M12 12.3v.1" },
  other: { color: "#8f9aa0", shape: STAR, glyph: "M12 12.3v.1" },
};

/** Группы выходов в панели */
export const KIND_ORDER: ExitKind[] = ["pmc", "scav", "shared", "secret", "transit", "unknown"];
export const INK = "#12161a";
