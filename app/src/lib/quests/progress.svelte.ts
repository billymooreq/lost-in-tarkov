// Прогресс игрока: одно состояние на все экраны и оба окна, запись на диск после каждой отметки, отмена.
import { getQuests, progressLoad, progressSave, report } from "../api";
import {
  activeWork, addCount, apply, backStage, Book, EMPTY, type Goal, goStage, type Mark, passStage, pickWay, plan, type Plan, type Progress, type Quest, readProgress, stateOf, toggleGoal,
} from "./book";
import { addToStock } from "./stock";

const UNDO = 50;

let progress = $state.raw<Progress>(EMPTY);
let book = $state.raw<Book | null>(null);
let history = $state.raw<Progress[]>([]);
/** квест, о котором надо спросить: после него провалятся другие */
let question = $state.raw<Plan | null>(null);
/** последнее действие для полоски «Отменить» */
let notice = $state.raw<{ quest: Quest; mark: Mark | null } | null>(null);
let trouble = $state.raw<"recovered" | "save" | null>(null);

const work = $derived(book ? activeWork(book, progress) : null);

export const store = {
  get progress() {
    return progress;
  },
  get book() {
    return book;
  },
  get work() {
    return work;
  },
  get question() {
    return question;
  },
  get notice() {
    return notice;
  },
  get trouble() {
    return trouble;
  },
  get canUndo() {
    return history.length > 0;
  },
};

let loading: Promise<void> | undefined;
/** Номер состояния, которое мы видели последним: источник один, он в Rust */
let rev = 0;
const readState = (text: string | null) => (text === null ? EMPTY : (readProgress(text, book!) ?? EMPTY));
/** Квесты и отметки читаются один раз, когда впервые понадобились */
export const loadBook = () =>
  (loading ??= Promise.all([getQuests(), progressLoad()]).then(([data, saved]) => {
    const next = new Book(data);
    const read = saved.text === null ? null : readProgress(saved.text, next);
    if (read) progress = read;
    rev = saved.rev;
    if (saved.recovered) trouble = "recovered";
    book = next;
  }));

/** Отметка: как из прежнего состояния получить новое. Отстали от другого окна: повторим её на свежем */
type Step = (p: Progress) => Progress;
let waiting: Step[] = [];
let writing = false;
async function flush() {
  if (writing) return;
  writing = true;
  while (waiting.length) {
    const sent = waiting.length;
    try {
      const reply = await progressSave(JSON.stringify(progress), rev);
      rev = reply.rev;
      if (reply.newer !== null) {
        progress = waiting.reduce((p, step) => step(p), readState(reply.newer));
        continue;
      }
      if (reply.failed) trouble = "save";
      else if (trouble === "save") trouble = null;
    } catch (error) {
      trouble = "save";
      void report(`progress: ${error}`);
    }
    waiting = waiting.slice(sent);
  }
  writing = false;
}
function change(step: Step, remember = true) {
  if (remember) history = [...history.slice(1 - UNDO), progress];
  progress = step(progress);
  waiting.push(step);
  void flush();
}
/** Отметку поставили в другом окне */
export async function refresh() {
  if (!book || writing) return;
  const saved = await progressLoad();
  if (writing || saved.rev <= rev) return;
  rev = saved.rev;
  const next = readState(saved.text);
  // Там нажали «Отменить»: шаг назад и у нас, иначе вторая отмена вернула бы отметку
  const marks = (p?: Progress) => p && JSON.stringify([p.quests, p.goals, p.counts, p.stages, p.ways]);
  const undone = marks(history.at(-1)) === marks(next);
  history = undone ? history.slice(0, -1) : [...history.slice(1 - UNDO), progress];
  progress = next;
  notice = null;
}

let timer = 0;
function announce(quest: Quest, mark: Mark | null) {
  notice = { quest, mark };
  clearTimeout(timer);
  timer = window.setTimeout(() => (notice = null), 8000);
}

export function setMark(quest: Quest, mark: Mark | null) {
  if (!book || (progress.quests[quest.id] ?? null) === mark) return;
  const next = plan(book, progress, quest, mark);
  // Предыдущие не трогаем и о них не спрашиваем: игрок отмечает их сам
  if (next.fails.length) question = next;
  else commit(next);
}
function commit(next: Plan) {
  change((p) => apply(book!, p, next, false));
  announce(next.quest, next.mark);
}
/** Ответ на вопрос. false: передумал */
export function answer(yes: boolean) {
  const asked = question;
  question = null;
  if (asked && yes) commit(asked);
}

/** Нажатие на значок состояния: взял → выполнил → снял отметку */
export function advance(quest: Quest) {
  const state = stateOf(book!, progress, quest);
  setMark(quest, state === "active" ? "done" : state === "done" || progress.quests[quest.id] === "failed" ? null : "active");
}

export const tick = (quest: Quest, goal: Goal) => change((p) => toggleGoal(p, quest, goal));
export const pass = (quest: Quest) => change((p) => passStage(p, quest));
export const stepBack = (quest: Quest) => change((p) => backStage(p, quest));
export const goTo = (quest: Quest, stage: number) => change((p) => goStage(p, quest, stage));
export const choose = (quest: Quest, way: string | null) => change((p) => pickWay(p, quest, way));
export const count = (quest: Quest, i: number, by: number) => change((p) => addCount(p, quest, i, by));
/** «+» и «−» в «Предметах»: собранное раздаётся квестам по очереди */
export const addStock = (id: string, fir: boolean, by: number) => change((p) => addToStock(book!, p, id, fir, by));

export function undo() {
  const last = history.at(-1);
  if (!last) return;
  history = history.slice(0, -1);
  change(() => last, false);
  notice = null;
}
export function replace(next: Progress) {
  change(() => next);
  notice = null;
}
export const dismiss = () => {
  notice = null;
  trouble = null;
};
