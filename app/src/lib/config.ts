// Описание карт. Сам список приходит из Rust и строится по данным, в коде его нет.
import type { Text } from "./i18n.svelte";

export type Bounds = [[number, number], [number, number]];

/** Высоты этажа: на всей карте или только внутри зданий `areas` */
export interface Extent {
  height: [number, number];
  areas: Bounds[];
}

export interface Floor {
  name: string;
  svgLayer: string | null;
  tiles: string | null;
  extents: Extent[];
}

export interface MapConfig {
  id: string;
  /** масштаб x, сдвиг x, масштаб y, сдвиг y */
  transform: [number, number, number, number];
  rotation: number;
  /** два противоположных угла в игровых координатах [x, z] */
  bounds: Bounds;
  svgBounds: Bounds | null;
  svgUrl: string | null;
  svgFile: string | null;
  svgLayer: string | null;
  tiles: string | null;
  tileSize: number;
  minZoom: number;
  maxZoom: number;
  author: string;
  authorLink: string;
  heightRange: [number, number] | null;
  /** название основного этажа, если источник его даёт */
  baseName: string | null;
  floors: Floor[];
}

export interface CatalogEntry {
  id: string;
  name: Text;
  variants: { id: string; name: Text }[];
  /** null: карта новая, рисунка для неё ещё нет */
  config: MapConfig | null;
}

export const mapOfVariant = (catalog: CatalogEntry[], variant: string) =>
  catalog.find((m) => m.variants.some((v) => v.id === variant));
