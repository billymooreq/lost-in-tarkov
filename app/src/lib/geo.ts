// Преобразование координат. Повторяет getCRS / applyRotation / pos / getBounds из tarkov-dev
// (src/pages/map/index.jsx), но без Leaflet.
//
// Игра: x и z лежат в плоскости карты, y это высота.
// «Плоскость карты» ниже: пиксели Leaflet на нулевом зуме, ось y вниз.
import type { Bounds, MapConfig } from "./config";

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Projection = Pick<MapConfig, "transform" | "rotation">;

function rotate(x: number, z: number, degrees: number): [number, number] {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [x * cos - z * sin, x * sin + z * cos];
}

export function project(map: Projection, x: number, z: number): Point {
  const [scaleX, marginX, scaleY, marginY] = map.transform;
  const [rx, rz] = rotate(x, z, map.rotation);
  return { x: scaleX * rx + marginX, y: -scaleY * rz + marginY };
}

/** Обратное преобразование: точка плоскости в игровые [x, z]. */
export function unproject(map: Projection, point: Point): [number, number] {
  const [scaleX, marginX, scaleY, marginY] = map.transform;
  return rotate((point.x - marginX) / scaleX, (point.y - marginY) / -scaleY, -map.rotation);
}

export function projectBounds(map: Projection, bounds: Bounds): Rect {
  const a = project(map, bounds[0][0], bounds[0][1]);
  const b = project(map, bounds[1][0], bounds[1][1]);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

/**
 * Куда ложится SVG. Leaflet растягивает внешний <svg> на границы, но картинка внутри
 * сохраняет пропорции и встаёт по центру (preserveAspectRatio = xMidYMid meet).
 */
export function fitInside(outer: Rect, width: number, height: number): Rect {
  const scale = Math.min(outer.w / width, outer.h / height);
  const w = width * scale;
  const h = height * scale;
  return { x: outer.x + (outer.w - w) / 2, y: outer.y + (outer.h - h) / 2, w, h };
}

export function union(rect: Rect, points: Point[]): Rect {
  let { x, y } = rect;
  let right = rect.x + rect.w;
  let bottom = rect.y + rect.h;
  for (const p of points) {
    x = Math.min(x, p.x);
    y = Math.min(y, p.y);
    right = Math.max(right, p.x);
    bottom = Math.max(bottom, p.y);
  }
  return { x, y, w: right - x, h: bottom - y };
}
