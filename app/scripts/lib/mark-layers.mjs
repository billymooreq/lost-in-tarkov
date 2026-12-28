// Слои карт по меткам: где Дикие, боссы, ящики. Метка главная, точка игры только уточняет её место.
import { marks } from "./base4.mjs";
import { boxKind, layerPoints, rawMaps, round } from "./layers.mjs";

/** Все метки четвёртой базы. Одни на всю сборку: места у них уточняются по ходу */
export const all = marks();
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Категория контейнеров базы → вид в игре: голосуют метки с верными координатами */
export const boxOf = {};
{
  const votes = {};
  for (const m of all) {
    if (!/^c\d/.test(m.c) || !m.p || m.trust > 1) continue;
    let best = null;
    for (const c of rawMaps[m.m]?.lootContainers ?? []) {
      const d = Math.hypot(c.position.x - m.p[0], c.position.z - m.p[2]);
      if (d < 3 && (!best || d < best.d)) best = { d, kind: boxKind(c) };
    }
    if (best) ((votes[m.c] ??= {})[best.kind] = (votes[m.c][best.kind] ?? 0) + 1);
  }
  for (const [c, v] of Object.entries(votes)) boxOf[c] = Object.entries(v).sort((a, b) => b[1] - a[1])[0][0];
}
export const markedBox = (map, kind) => all.some((m) => m.m === map && m.p && boxOf[m.c] === kind);

/** Слой → категория меток */
const LAYERS = { pmc: "s51", scav: "s52", sniper: "s56", cultist: "s63", raider: "s54", rogue: "s55", goons: "s93", stops: "s97" };
const BOSSES = {
  bossBully: /Решал/, bossTagilla: /Тагилла/, bossKilla: /Килла/, bossGluhar: /Глухар/, bossSanitar: /Санитар/, bossBoar: /Кабан/, bossKolontay: /Колл?онтай/, bossKojaniy: /Штурман/,
  bossTagillaAgro: /Shadow of Tagilla/, bossKnight: "s93", sectantPriest: "s63", PmcBot: "s54", bossWedge: "s123", blackDivision: "s119", bossBullyBlackDiv: "s119", pmcBotBlackDiv: "s119",
};
/** Место, куда приходит любой из боссов */
const ANY = /Случайный Босс/i;
/** Так подписаны места, которых в обычной игре нет */
const PVE = /пве|pve/i;
const words = (m) => `${m.name} ${m.text}`;

function marksOf(map, key) {
  const [kind, list] = key.split(":");
  const here = all.filter((m) => m.m === map && m.p);
  if (kind === "box") return here.filter((m) => list.split(",").includes(boxOf[m.c]));
  const boss = here.filter((m) => m.c === "s1" && !PVE.test(words(m)));
  if (kind === "boss" && !list) return boss;
  if (kind !== "boss") return here.filter((m) => m.c === LAYERS[kind]);
  return list.split(",").flatMap((id) => (typeof BOSSES[id] === "string" ? here.filter((m) => m.c === BOSSES[id]) : boss.filter((m) => /^boss/.test(id) && (ANY.test(words(m)) || BOSSES[id]?.test(words(m))))));
}
/** Какие метки уточнять по точкам игры. Ящики сборка уточняет сама, «места обитания» это целые районы, а места боссов уже проверены глазами */
export const MOBS = ["pmc", "raider", "rogue", "goons", "stops"];
export const mobMarks = (map, key) => ({ marks: marksOf(map, key), points: layerPoints(map, key).map((p) => ({ p })) });

/** Точки слоя по меткам, null: меток такого вида на карте нет */
export function markedLayer(map, key) {
  const found = marksOf(map, key);
  const out = [];
  for (const m of found) {
    const p = [round(m.p[0]), m.p[1] === null ? null : round(m.p[1]), round(m.p[2])];
    if (!out.some((o) => flat(o, p) < 1 && (o[1] === null || p[1] === null || Math.abs(o[1] - p[1]) < 2.5))) out.push(p);
  }
  return found.length ? out : null;
}
