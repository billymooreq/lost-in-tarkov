// Слои карт: где кто и что появляется. Точки из данных игры.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drawn, edges } from "./edges.mjs";
import { DATA, RAW } from "./paths.mjs";

const json = (dir, name) => JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
export const rawData = json(RAW, "maps").data;
export const rawMaps = Object.fromEntries(Object.values(rawData.maps).map((m) => [m.normalizedName, m]));
const compact = json(DATA, "compact").maps;

export const round = (n) => Math.round(n * 10) / 10;
/** Точки мимо рисунка карты: туда не попасть, а на карте они висят в пустоте */
export const outside = [];
export function onMap(map, x, z) {
  const yes = drawn[map].at(x, z);
  if (!yes && !outside.some((o) => o === `${map} ${round(x)} ${round(z)}`)) outside.push(`${map} ${round(x)} ${round(z)}`);
  return yes;
}
/** Выходы за краем рисунка стоят на краю, как и на самой карте */
const exitsOf = (map, test) => compact[map].extracts.filter(test).map(({ faction, name, pos: [x, y, z] }) => {
  const e = edges.find((e) => e.map === map && e.kind === "extract" && e.name === `${faction}|${name.en}`);
  return e ? { x: e.to[0], y, z: e.to[1] } : { x, y, z };
});
const has = (list, value) => list.includes(value);
const isSniper = (s) => /snip/i.test(s.zoneName ?? "") || has(s.categories, "sniper");
const BOSSES = {
  customs: ["bossBully"], factory: ["bossTagilla"], woods: ["bossKojaniy"], interchange: ["bossKilla"], reserve: ["bossGluhar"], shoreline: ["bossSanitar"],
  "streets-of-tarkov": ["bossBoar", "bossKolontay"], "ground-zero": ["bossKolontay"], lighthouse: ["bossZryachiy"],
};
export const bossId = (b) => b.boss ?? b.mob ?? b.id ?? b.name;
export const boxKind = (c) => rawData.lootContainers[c.lootContainer]?.normalizedName;

export function layerPoints(map, key) {
  const raw = rawMaps[map];
  const boss = (test) => raw.bosses.filter((b) => test(bossId(b))).flatMap((b) => b.spawnLocations).flatMap((l) => l.positions);
  const spawn = (test) => raw.spawns.filter(test).map((s) => s.position);
  const [kind, list] = key.split(":");
  const found = {
    scav: () => spawn((s) => has(s.sides, "scav") && has(s.categories, "bot") && !isSniper(s)),
    sniper: () => spawn((s) => isSniper(s)),
    pmc: () => spawn((s) => has(s.categories, "player") && (has(s.sides, "pmc") || has(s.sides, "all"))),
    boss: () => boss((id) => (list ? list.split(",") : (BOSSES[map] ?? [])).includes(id)),
    goons: () => boss((id) => id === "bossKnight"),
    raider: () => boss((id) => /^PmcBot$/i.test(id)),
    rogue: () => boss((id) => /^exUsec/i.test(id)),
    cultist: () => boss((id) => id === "sectantPriest"),
    stops: () => raw.btrStops ?? [],
    exits: () => exitsOf(map, (e) => e.faction === "pmc" || e.faction === "shared"),
    coop: () => exitsOf(map, (e) => e.faction === "shared"),
    box: () => raw.lootContainers.filter((c) => list.split(",").includes(boxKind(c))).map((c) => c.position),
  }[kind]();
  const out = [];
  // Точки одного места сливаем, иначе вместо здания видна каша
  const near = kind === "box" ? 1 : 5;
  for (const { x, y, z } of found) {
    if (!onMap(map, x, z)) continue;
    if (!out.some((o) => Math.hypot(o[0] - x, o[2] - z) < near && Math.abs(o[1] - y) < 2.5)) out.push([round(x), round(y), round(z)]);
  }
  return out;
}
