// Места квестов на плоскости карты.
import type { Marker } from "./engine";
import type { MapConfig } from "./config";
import { type FloorId, floorFor, floorOrder, floorsOf, isOutdoors, levelOf, storeyOf } from "./floors";
import { type Point, project } from "./geo";
import type { Kind } from "./kinds";
import { type Place, placesLeft, type Progress, type Quest, zoneOf } from "./quests/book";

/** Сколько точек плоскости в одном метре */
export const perMeter = (map: MapConfig) => Math.abs(map.transform[0]);
export const pointOf = (map: MapConfig, place: Place): Point => project(map, place.p[0], place.p[2]);
/** Все этажи места, пусто: этаж не точно */
export const placeFloors = (map: MapConfig, place: Place): FloorId[] => {
  const zone = zoneOf(place);
  if (!zone) return isOutdoors(place.p[0], place.p[2], map) ? [null] : [];
  return floorsOf(zone, map) ?? [];
};
/** Выше или ниже входа в дом, если этажи этого дома на карте не нарисованы */
export const placeStorey = (map: MapConfig, place: Place): -1 | 0 | 1 => (placeFloors(map, place).some((f) => f !== null) ? 0 : storeyOf(place.p, map.id));
export const floorForPlace = (map: MapConfig, place: Place, open: FloorId): FloorId => {
  const zone = zoneOf(place);
  return zone ? floorFor(zone, map, open) : (placeFloors(map, place).length ? null : open);
};

/** У места под открытым небом высоты нет, но этаж известен: основной */
function outdoorLevel(map: MapConfig, place: Place, floor: FloorId): -1 | 0 | 1 {
  if (floor === null || !placeFloors(map, place).length) return 0;
  const order = floorOrder(map);
  return order.indexOf(null) > order.indexOf(floor) ? 1 : -1;
}

export function placeMarker(map: MapConfig, place: Place, floor: FloorId, id: string, kind: Kind, name: string): Marker {
  const zone = zoneOf(place);
  return {
    id,
    kind,
    name,
    at: pointOf(map, place),
    outline: (place.o ?? []).map(([x, z]) => project(map, x, z)),
    radius: place.r ? place.r * perMeter(map) : undefined,
    level: zone ? levelOf(zone, map, floor) : outdoorLevel(map, place, floor),
    storey: placeStorey(map, place),
  };
}

/** Этаж → квесты «делаю сейчас», у которых на нём осталось дело. Где этаж не точно, ничего не зажигаем */
export function workByFloor(map: MapConfig, progress: Progress, quests: Quest[]): Map<FloorId, Quest[]> {
  const work = new Map<FloorId, Quest[]>();
  for (const quest of quests) {
    const floors = new Set(placesLeft(progress, quest, map.id).flatMap((p) => placeFloors(map, p)));
    for (const id of floors) work.set(id, [...(work.get(id) ?? []), quest]);
  }
  return work;
}
