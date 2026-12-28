import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { MapConfig } from "../src/lib/config";
import rulings from "../content/floors.json";
import storeys from "../content/storeys.json";
import { floorName, floorOrder, floorsOf, homeFloor, isDoubtful, isKnownFloor, levelOf, storeyOf } from "../src/lib/floors";
import { floorForPlace, placeFloors, placeMarker, placeStorey, workByFloor } from "../src/lib/places";
import { activeWork, apply, Book, type CardData, EMPTY, type Item, placesLeft, plan, type Place as Spot, type QuestData, spotsOf, tasksLeft, toggleGoal, zoneOf } from "../src/lib/quests/book";
import { STEP_ICONS } from "../src/lib/steps";
import { DATA, MAPS } from "./maps";

type Place = { pos: [number, number, number]; top: number; bottom: number; name: { ru: string; en: string } };
const read = (file: string) => JSON.parse(readFileSync(`${DATA}/${file}`, "utf8"));
const data = read("compact.json").maps as Record<string, { extracts: Place[]; transits: Place[] }>;
const map = (id: string) => MAPS.find((m) => m.id === id)!;
const order = (id: string) => floorOrder(map(id)).map((f) => floorName(map(id), f).en);
const zone = (y: number, x = 0, z = 0) => ({ pos: [x, y, z] as [number, number, number], top: y + 1, bottom: y - 1 });
const home = (id: string, name: string) => {
  const place = data[id].extracts.find((e) => e.name.en === name)!;
  return floorName(map(id), homeFloor(place, map(id))!).en;
};

describe("этажи", () => {
  it("у всех этажей есть название на двух языках", () => {
    for (const m of MAPS) {
      for (const name of [m.baseName ?? "Main", ...m.floors.map((f) => f.name)]) expect(isKnownFloor(name), name).toBe(true);
    }
  });

  it("нарисованы все: картинок из пакета карт больше нет", () => {
    for (const m of MAPS.filter((m) => m.floors.length)) {
      const svg = readFileSync(`${DATA}/svg/${m.svgFile}`, "utf8");
      for (const f of m.floors) {
        expect(f.tiles, `${m.id} ${f.name}`).toBeNull();
        expect(svg.includes(`id="${f.svgLayer}"`), `${m.id} ${f.name}`).toBe(true);
      }
    }
  });

  it("идут снизу вверх", () => {
    expect(order("streets-of-tarkov")).toEqual(["Underground", "Main", "Level 2", "Level 3", "Level 4", "Level 5"]);
    expect(order("customs")).toEqual(["Underground", "Main", "2nd floor", "3rd floor", "4th floor"]);
    expect(order("ground-zero")).toEqual(["Garage", "Main", "Level 2", "Level 3"]);
    expect(order("factory")).toEqual(["Tunnels", "Main", "2nd floor", "3rd floor"]);
    expect(order("reserve")).toEqual(["Bunkers", "Main", "2nd floor", "3rd floor", "4th floor", "5th floor"]);
    expect(order("shoreline")).toEqual(["Underground", "Main", "2nd floor", "3rd floor"]);
    expect(order("lighthouse")).toEqual(["Floor −2", "Floor −1", "Main", "2nd floor", "3rd floor"]);
    expect(order("interchange")).toEqual(["Underground", "Parking", "1st floor", "2nd floor"]);
    expect(order("the-lab")).toEqual(["Technical", "Main", "2nd level"]);
    expect(order("icebreaker").map((n) => n.split(".")[0])).toEqual(
      ["−3", "−2", "−1", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
    );
    for (const id of ["woods", "terminal", "the-labyrinth"]) expect(map(id).floors).toEqual([]);
  });

  it("выходы стоят на своих этажах", () => {
    expect(home("the-lab", "Main Elevator")).toBe("Technical");
    expect(home("the-lab", "Hangar Gate")).toBe("Main");
    expect(home("the-lab", "Cargo Elevator")).toBe("2nd level");
    expect(home("factory", "Office Window")).toBe("3rd floor");
    expect(home("factory", "Cellars")).toBe("Tunnels");
    // Выход виден только на своём этаже, даже если его зона высокая
    expect(levelOf(data.factory.extracts.find((e) => e.name.en === "Cellars")!, map("factory"), null)).toBe(-1);
    for (const e of data.factory.extracts.filter((x) => x.name.en === "Gate 3")) expect(homeFloor(e, map("factory"))).toBe(null);
    expect(home("customs", "Old Gas Station")).toBe("Main");
    expect(home("shoreline", "Climber's Trail")).toBe("Main");
    expect(home("customs", "ZB-1013")).toBe("Underground");
    expect(home("customs", "Crossroads")).toBe("Main");
    expect(home("streets-of-tarkov", "UN Expo Checkpoint")).toBe("Main");
    expect(home("reserve", "D-2")).toBe("Bunkers");
    expect(home("icebreaker", "Helicopter")).toBe("1. Helipad");
  });

  it("маркер другого этажа выше или ниже выбранного, на своём этаже виден целиком", () => {
    const factory = map("factory");
    const [second, third, tunnels] = ["2nd Floor", "3rd Floor", "Tunnels"].map((n) => factory.floors.findIndex((f) => f.name === n));
    expect(levelOf(zone(1), factory, null)).toBe(0);
    expect(levelOf(zone(1), factory, third)).toBe(-1);
    expect(levelOf(zone(1), factory, tunnels)).toBe(1);
    expect(levelOf(zone(8), factory, second)).toBe(1);
    for (const m of MAPS) {
      for (const place of [...data[m.id].extracts, ...data[m.id].transits]) {
        expect(levelOf(place, m, homeFloor(place, m)!), `${m.id}: ${place.name.en}`).toBe(0);
      }
    }
  });

  it("внутри здания этаж определяется по зданию, а если высота не подошла, берётся основной", () => {
    const base = { heightRange: [0, 10], baseName: null };
    const floors = [{ name: "2nd Floor", svgLayer: "x", tiles: null, extents: [{ height: [5, 10], areas: [[[0, 0], [10, 10]]] }] }];
    const config = { ...base, floors } as unknown as MapConfig;
    expect(homeFloor(zone(7, 5, 5), config)).toBe(0);
    expect(homeFloor(zone(7, 50, 5), config)).toBe(null);
    expect(homeFloor(zone(100), config)).toBe(null);
    expect(levelOf(zone(100), config, null)).toBe(0);
  });
});

it("для каждого шага условия есть знак", () => {
  const steps = read("conditions.json").flatMap((c: { steps?: { icon: string }[] }) => c.steps ?? []);
  expect(steps.length).toBeGreaterThan(60);
  for (const { icon } of steps) expect(STEP_ICONS[icon], icon).toBeTruthy();
  for (const icon of Object.keys(STEP_ICONS)) expect(steps.some((s: { icon: string }) => s.icon === icon), icon).toBe(true);
});

describe("этажи квестов", () => {
  const quests = read("quests.json") as QuestData;
  const book = new Book(quests);
  const cards = read("cards.json") as Record<string, CardData>;
  const items = read("items.json") as Record<string, Item>;
  const byName = (m: MapConfig, places: Spot[]) => [...new Set(places.flatMap((p) => placeFloors(m, p)).map((f) => floorName(m, f).ru))].sort();
  const goalFloors = (quest: string, goal: RegExp, id: string) => {
    const q = book.quests.find((x) => x.ru === quest)!;
    return byName(map(id), [...q.goals, ...(q.more ?? [])].filter((g) => goal.test(g.ru)).flatMap((g) => g.places ?? []).filter((p) => p.m === id));
  };
  const VARIANTS: Record<string, string> = { "night-factory": "factory", "ground-zero-21": "ground-zero" };
  /** Все места программы, у которых есть этаж: цели, ссылки, ключи, выходы */
  const all: { m: MapConfig; zone: { pos: [number, number, number]; top: number; bottom: number }; what: string }[] = [];
  const put = (id: string, zone: ReturnType<typeof zoneOf>, what: string) => {
    const m = map(VARIANTS[id] ?? id);
    if (zone && m?.floors.length) all.push({ m, zone, what });
  };
  for (const q of book.quests) for (const g of [...q.goals, ...(q.more ?? [])]) for (const p of g.places ?? []) put(p.m, zoneOf(p), `${q.ru}: ${g.ru}`);
  for (const [id, c] of Object.entries(cards)) for (const l of c.links) if (l.k === "map") for (const p of l.places ?? []) put(p.m, zoneOf(p), `${id}: ${l.t}`);
  for (const [id, m] of Object.entries(data)) for (const e of [...m.extracts, ...m.transits]) put(id, e, `выход ${e.name.ru}`);
  const spots = (o: unknown): Spot[] =>
    Array.isArray(o) ? o.flatMap(spots) : o && typeof o === "object" ? ("m" in o && "p" in o ? [o as Spot] : Object.values(o).flatMap(spots)) : [];
  for (const [id, found] of Object.entries(read("finds.json"))) for (const p of spots(found)) put(p.m, zoneOf(p), `предмет ${items[id]?.ru ?? id}`);

  it("решения пользователя и текст базы", () => {
    expect(goalFloors("Стрельба по баночкам", /Утес/, "ground-zero")).toEqual(["Уровень 2"]);
    expect(goalFloors("Стрельба по баночкам", /АГС/, "ground-zero")).toEqual(["Уровень 3"]);
    expect(goalFloors("Отследить отправление", /листы/, "customs")).toEqual(["2 этаж"]);
    expect(goalFloors("Прикормка", /микроволновке/, "customs")).toEqual(["3 этаж"]);
    expect(goalFloors("Захват аванпоста", /./, "customs")).toEqual(["2 этаж", "Основной"]);
  });

  it("все места на границе этажей разобраны в content/floors.json, лишних записей нет", () => {
    expect(all.length).toBeGreaterThan(1500);
    const doubtful = all.filter(({ m, zone }) => isDoubtful(zone, m)).map(({ m, zone, what }) => `${m.id} [${zone.pos}] ${what}`);
    expect([...new Set(doubtful)], "добавьте решение и причину в content/floors.json").toEqual([]);
    const fits = (r: (typeof rulings)[number], pos: number[]) =>
      r.box ? pos.every((v, i) => v >= r.box![0][i] && v <= r.box![1][i]) : r.at!.some((at) => pos.every((v, i) => Math.abs(v - at[i]) < 1));
    // Решение бывает и у точек видов на карте: лут, двери
    const spots = readdirSync(`${DATA}/places`).flatMap((f) => (Object.values(read(`places/${f}`)) as number[][][]).flat().map((x) => ({ map: f.slice(0, -5), pos: [x[0], x[1], x[2]] })));
    const placed = [...all.map(({ m, zone }) => ({ map: m.id, pos: zone.pos as number[] })), ...spots.filter((x) => x.pos[1] !== null)];
    const idle: string[] = [];
    for (const r of rulings) {
      expect(r.why, r.what).toBeTruthy();
      if (!placed.some((x) => x.map === r.map && fits(r, x.pos))) idle.push(`${r.map}: ${r.what}`);
      // Точка сдвинулась после обновления данных: её решение надо сдвинуть следом
      for (const at of r.at ?? []) if (!placed.some((x) => x.map === r.map && at.every((v, i) => Math.abs(v - x.pos[i]) < 1))) idle.push(`${r.map}: ${r.what} [${at}]`);
      for (const f of [r.floor].flat()) expect(f === "main" || f === "?" || map(r.map).floors.some((x) => x.name === f), `${r.what}: ${f}`).toBe(true);
    }
    expect(idle, "ни к чему не подходят").toEqual([]);
  });

  /** Подпись называет этаж, а точка на другом: почему это верно */
  const TOLD: Record<string, string> = {
    "streets-of-tarkov 50,13,148": "дверь на крыше, над третьим этажом",
    "streets-of-tarkov -131,10,270": "комната нарисована на третьем уровне",
    "ground-zero 37,32,154": "пятый это номер этажа дома, у карты он на втором уровне",
    "ground-zero 61,32,151": "пятый это номер этажа дома, у карты он на втором уровне",
  };
  it("подпись места и показанный этаж говорят одно", () => {
    const WORDS = ["перв", "втор", "трет", "четв"];
    const captions = new Map<string, string>();
    for (const [id, c] of Object.entries(cards)) for (const b of c.blocks) if (b[0] === "i") for (const i of b[1]) captions.set(`3/${id}/${i[0]}`, i[3] ?? "");
    const wrong: string[] = [];
    let told = 0;
    const check = (p: Spot, own: string) => {
      const m = map(VARIANTS[p.m] ?? p.m);
      if (!m) return;
      const text = [own, ...(p.shots ?? []).map((s) => captions.get(s) ?? "")].join(" / ");
      const said = [...text.matchAll(/(перв|втор|трет|четв)\S* этаж|(?:^|[^\d])(\d) этаж/gi)].map((x) => (x[1] ? WORDS.indexOf(x[1].toLowerCase()) + 1 : +x[2]));
      if (!said.length) return;
      told++;
      const shown = placeFloors(m, p).map((f) => (f === null ? 1 : +(/\d/.exec(m.floors[f].name)?.[0] ?? 0)));
      // Этаж не нарисован: на него указывает стрелка
      if (placeStorey(m, p) > 0) shown.push(2, 3, 4);
      if (!shown.length && m.floors.length) return;
      const key = `${m.id} ${p.p.map((v) => Math.round(v ?? 0))}`;
      if (!shown.some((f) => said.includes(f)) && !TOLD[key]) wrong.push(`${key}: показан ${shown}, а сказано: ${text}`);
    };
    for (const q of book.quests) for (const g of [...q.goals, ...(q.more ?? [])]) for (const p of g.places ?? []) check(p, g.places!.length === 1 ? g.ru : "");
    for (const found of Object.values(read("finds.json"))) for (const p of spots(found)) check(p, "");
    for (const m of MAPS) if (existsSync(`${DATA}/places/${m.id}.json`)) for (const x of (Object.values(read(`places/${m.id}.json`)) as [number, number | null, number, string, string, number, string?][][]).flat()) check({ m: m.id, p: [x[0], x[1], x[2]], top: x[1] ?? 0, bottom: x[1] ?? 0 }, x[6] || "");
    expect(told).toBeGreaterThan(20);
    expect([...new Set(wrong)]).toEqual([]);
  });

  it("дома без нарисованных этажей: у каждого есть место выше или ниже входа, причина и верные углы", () => {
    const near = [...all.map(({ m, zone }) => ({ map: m.id, p: zone.pos as [number, number | null, number] })), ...MAPS.filter((m) => existsSync(`${DATA}/places/${m.id}.json`)).flatMap((m) => (Object.values(read(`places/${m.id}.json`)) as [number, number | null, number][][]).flat().map((x) => ({ map: m.id, p: [x[0], x[1], x[2]] as [number, number | null, number] })))];
    for (const h of storeys as { map: string; what: string; why: string; box?: number[][]; up?: number; down?: number; at?: number[][] }[]) {
      expect(h.why, h.what).toBeTruthy();
      if (h.box) expect(h.box[0][0] < h.box[1][0] && h.box[0][1] < h.box[1][1], h.what).toBe(true);
      const own = near.filter(({ map, p }) => map === h.map && ((h.box && p[0] >= h.box[0][0] && p[0] <= h.box[1][0] && p[2] >= h.box[0][1] && p[2] <= h.box[1][1]) || h.at?.some((a) => Math.hypot(a[0] - p[0], a[1] - p[2]) < 1)));
      const seen = new Set(own.map(({ p }) => storeyOf(p, h.map)));
      if (h.up !== undefined || h.at) expect(seen.has(1), h.what).toBe(true);
      if (h.down !== undefined) expect(seen.has(-1), h.what).toBe(true);
    }
  });

  it("каждое место горит только на своём этаже, стрелка ведёт к нему", () => {
    for (const { m, zone, what } of all) {
      const own = floorsOf(zone, m);
      const lit = floorOrder(m).filter((f) => !levelOf(zone, m, f));
      if (!own) expect(lit, what).toHaveLength(m.floors.length + 1);
      else {
        expect(new Set(lit), what).toEqual(new Set(own));
        const order = floorOrder(m);
        if (own.length === 1) for (const [i, f] of order.entries()) expect(levelOf(zone, m, f), what).toBe(Math.sign(order.indexOf(own[0]) - i));
      }
    }
  });

  it("все квесты на всех картах: значок этажа, точка и «Показать на карте» говорят одно, после выполнения всё гаснет", () => {
    let checked = 0;
    for (const quest of book.quests) {
      let progress = apply(book, EMPTY, plan(book, EMPTY, quest, "active"), false);
      const only = () => activeWork(book, { ...progress, quests: { [quest.id]: progress.quests[quest.id] } });
      for (const m of MAPS) {
        const badges = new Set(workByFloor(m, progress, only().maps.get(m.id) ?? []).keys());
        const spots = spotsOf(book, { ...progress, quests: { [quest.id]: "active" } }, m.id, ["active"], { floor: (p) => placeFloors(m, p).join() });
        const own = new Set(spots.flatMap((s) => placeFloors(m, s.place)));
        expect(own, `${quest.ru}, ${m.id}`).toEqual(badges);
        for (const f of floorOrder(m)) {
          const dots = spots.filter((s) => placeFloors(m, s.place).length && placeMarker(m, s.place, f, "", "active", "").level === 0);
          expect(dots.length > 0, `${quest.ru}, ${m.id}, ${floorName(m, f).ru}`).toBe(badges.has(f));
        }
        for (const p of placesLeft(progress, quest, m.id)) for (const from of floorOrder(m)) {
          const opened = floorForPlace(m, p, from);
          if (placeFloors(m, p).length) expect(badges.has(opened), `${quest.ru}: просьба с этажа ${from}`).toBe(true);
          else expect(opened).toBe(from);
          checked++;
        }
      }
      for (const g of tasksLeft(progress, quest)) progress = toggleGoal(progress, quest, g);
      for (const m of MAPS) expect(workByFloor(m, progress, only().maps.get(m.id) ?? []).size, quest.ru).toBe(0);
    }
    expect(checked).toBeGreaterThan(2500);
  });
});
