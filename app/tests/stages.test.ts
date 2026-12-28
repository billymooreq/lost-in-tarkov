// Этапы квестов: данные целы, глава проходится от начала до конца по каждому пути, старые отметки не теряются.
import { describe, expect, it } from "vitest";
import {
  activeWork, apply, backStage, Book, EMPTY, goStage, keyOf, nowLeft, nowStages, nowTasks, passStage, pickWay, plan, type Progress, type Quest, type QuestData, readProgress, spotsOf, stageAt, stepsOf, tasksOf, toggleGoal,
} from "../src/lib/quests/book";
import { MAPS, read } from "./maps";

const book = new Book(read("quests.json") as QuestData);
const staged = book.quests.filter((q) => q.stages);
const chapters = book.quests.filter((q) => q.story);
const max: Progress = EMPTY;
const start = (q: Quest) => apply(book, max, plan(book, max, q, "active"), false);
const spotGoals = (p: Progress, q: Quest, look = {}) => new Set(MAPS.flatMap((m) => spotsOf(book, { ...p, quests: { [q.id]: "active" } }, m.id, ["active"], look).flatMap((s) => s.tasks.filter((t) => t.quest === q).flatMap((t) => t.goals.map((g) => g.id)))));

describe("данные", () => {
  it("у каждой цели квеста с этапами есть этап или пометка, у этапов разные названия", () => {
    expect(staged.length).toBeGreaterThan(40);
    for (const q of staged) {
      const ids = tasksOf(q).map((g) => g.id);
      const used = [...q.stages!.flatMap((s) => s.goals), ...(q.unsure ?? [])];
      expect(new Set(used), q.ru).toEqual(new Set(ids));
      expect(new Set(q.stages!.map(keyOf)).size, q.ru).toBe(q.stages!.length);
      expect(q.stages!.every(keyOf), q.ru).toBe(true);
      expect(q.stages!.length, q.ru).toBeGreaterThan(1);
      for (const s of q.stages!) for (const w of s.only ?? []) expect(q.ways?.map((x) => x.id), q.ru).toContain(w);
      for (const w of q.ways ?? []) expect(q.stages!.some((s) => s.only?.includes(w.id)), `${q.ru}: ${w.id}`).toBe(true);
    }
  });
  it("у глав с местами на двух и больше этапах есть этапы", () => {
    const without = chapters.filter((q) => !q.stages && tasksOf(q).filter((g) => g.places).length > 1).map((q) => q.id);
    expect(without).toEqual([]);
    // Разделы этой карточки это карты, а не шаги: порядок любой, этапов нет
    expect(book.get("chto-to-mne-eto-napominaet").stages).toBeUndefined();
  });
});

describe("прохождение", () => {
  const ways = (q: Quest) => (q.ways ? q.ways.map((w) => w.id) : [null]);
  it("кнопкой «Этап пройден»: на карте ровно текущий этап, в конце пусто, обратно тем же путём", () => {
    for (const q of staged) for (const way of ways(q)) {
      let p = start(q);
      if (way) p = pickWay(p, q, way);
      const steps = stepsOf(p, q);
      for (const [n, i] of steps.entries()) {
        const what = `${q.ru} ${way ?? ""} этап ${n + 1}`;
        expect(nowStages(p, q), what).toEqual([i]);
        const want = new Set([...q.stages![i].goals, ...(q.unsure ?? [])].filter((id) => tasksOf(q).find((g) => g.id === id)!.places?.length));
        expect(spotGoals(p, q), what).toEqual(want);
        for (const id of q.stages![i].goals) expect(nowTasks(p, q).some((g) => g.id === id), what).toBe(true);
        p = passStage(p, q);
      }
      expect(stageAt(p, q), q.ru).toBe(q.stages!.length);
      expect(spotGoals(p, q)).toEqual(new Set((q.unsure ?? []).filter((id) => tasksOf(q).find((g) => g.id === id)!.places)));
      for (const i of [...steps].reverse()) {
        p = backStage(p, q);
        expect(nowStages(p, q), q.ru).toEqual([i]);
      }
      expect(p.goals, q.ru).toEqual({});
      expect(backStage(p, q)).toBe(p);
    }
  });
  it("галочками: отметил все цели этапа, открылся следующий, снял последнюю, вернулся", () => {
    for (const q of staged.filter((x) => !x.ways)) {
      let p = start(q);
      const steps = stepsOf(p, q);
      for (const [n, i] of steps.entries()) {
        if (!q.stages![i].goals.length) { p = passStage(p, q); continue; }
        const left = q.stages![i].goals.filter((id) => !p.goals[id]).map((id) => tasksOf(q).find((g) => g.id === id)!);
        // Все цели уже отмечены раньше: такой этап не открывается
        if (!left.length) { expect(nowStages(p, q)).not.toEqual([i]); continue; }
        expect(nowStages(p, q), `${q.ru} ${n + 1}`).toEqual([i]);
        for (const g of left) { expect(stageAt(p, q)).toBe(i); p = toggleGoal(p, q, g); }
        expect(stageAt(p, q), q.ru).toBeGreaterThan(i);
        const back = toggleGoal(p, q, left.at(-1)!);
        const next = steps.find((s) => s > i);
        if (next !== undefined && !q.stages![next].goals.includes(left.at(-1)!.id) && stageAt(p, q) === next) expect(stageAt(back, q), q.ru).toBe(i);
      }
      expect(stageAt(p, q), q.ru).toBe(q.stages!.length);
    }
  });
  it("развилка не выбрана: видны соседние этапы всех путей, нажатие на этап одного пути его выбирает", () => {
    const borey = book.get("borey");
    let p = start(borey);
    for (let i = 0; i < 4; i++) p = passStage(p, borey);
    expect(nowStages(p, borey).map((i) => borey.stages![i].only)).toEqual([["btr"], ["skier"]]);
    const chosen = goStage(p, borey, 5);
    expect(chosen.ways.borey).toBe("skier");
    expect(nowStages(chosen, borey)).toEqual([5]);
    expect(stepsOf(chosen, borey)).not.toContain(4);
    expect(nowStages(passStage(p, borey), borey)).toEqual([6]);
    // Передумал: остаёмся на том же месте главы
    expect(nowStages(pickWay(chosen, borey, "btr"), borey)).toEqual([6]);
  });
  it("«Показать все этапы» и ссылка на место будущего этапа", () => {
    const q = book.get("borey");
    const p = start(q);
    expect(spotGoals(p, q, { all: () => true })).toEqual(new Set(tasksOf(q).filter((g) => g.places).map((g) => g.id)));
    const last = tasksOf(q).find((g) => g.id === q.stages!.at(-1)!.goals.find((id) => tasksOf(q).find((x) => x.id === id)!.places))!;
    const seen = spotsOf(book, p, last.places![0].m, ["active"], { also: { quest: q, places: last.places! } });
    expect(seen.some((s) => s.tasks.some((t) => t.goals.includes(last)))).toBe(true);
    // Показывают один квест: остальные включённые точки остаются на карте
    const other = book.get("rasplata") ?? staged[0];
    const both = { ...p, quests: { ...p.quests, [other.id]: "active" as const } };
    const ids = (m: string, groups: Parameters<typeof spotsOf>[3], look = {}) => new Set(spotsOf(book, both, m, groups, look).flatMap((s) => s.tasks.map((t) => t.quest.id)));
    for (const m of MAPS) expect(ids(m.id, ["active"], { also: { quest: q, places: [] } })).toEqual(ids(m.id, ["active"]));
    // Квест виден, даже если его группа выключена
    const shut = MAPS.find((m) => spotGoals(p, q).size && spotsOf(book, both, m.id, ["active"]).some((s) => s.tasks.some((t) => t.quest === q)))!;
    expect(ids(shut.id, [], { also: { quest: q, places: [] } })).toEqual(new Set([q.id]));
  });
});

describe("отметки", () => {
  it("квест не взят: первый этап, значки карт считают только текущий", () => {
    for (const q of staged) {
      expect(stageAt(max, q), q.ru).toBe(stepsOf(max, q)[0]);
      const p = start(q);
      const maps = [...activeWork(book, { ...p, quests: { [q.id]: "active" } }).maps.keys()].sort();
      expect(maps, q.ru).toEqual([...new Set(nowLeft(p, q).flatMap((g) => [...(g.maps ?? []), ...(g.places ?? []).map((x) => x.m)]))].sort());
    }
  });
  it("отметки 0.6.0: этап следует из целей, ничего не сбрасывается", () => {
    const q = book.get("borey");
    const goal = (i: number) => q.stages![i].goals[0];
    const old = JSON.stringify({ v: 2, level: 30, side: "usec", quests: { borey: "active" }, goals: { [goal(0)]: true, [q.stages![3].goals[0]]: true }, counts: { "borey|0": 1 } });
    const p = readProgress(old, book)!;
    expect(p.goals).toEqual({ [goal(0)]: true, [q.stages![3].goals[0]]: true });
    expect(p.counts).toEqual({ "borey|0": 1 });
    expect(stageAt(p, q)).toBe(q.stages![3].goals.length > 1 ? 3 : 4);
    expect(readProgress(JSON.stringify(passStage(p, q)), book)).toEqual(passStage(p, q));
  });
  it("этап в новых данных пропал: считаем заново по целям; квест закончен: этап забыт", () => {
    const q = book.get("borey");
    expect(stageAt({ ...start(q), stages: { borey: "Такого больше нет" } }, q)).toBe(0);
    const p = pickWay(passStage(start(q), q), q, "skier");
    const done = apply(book, p, plan(book, p, q, "done"), false);
    expect(done.stages.borey ?? done.ways.borey).toBeUndefined();
  });
});
