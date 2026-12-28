// Точки квестов: сверяем с метками четвёртой базы, уточняем неточные, добавляем недостающие, прикладываем фото.
import { mapsIn, norm } from "./base3.mjs";
import { wordsOf } from "./base4.mjs";
import { round } from "./layers.mjs";

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** До места или до края его зоны */
function away(place, p) {
  const o = place.o;
  let d = flat(place.p, p);
  if (!o) return d;
  let inside = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    if (o[i][1] > p[2] !== o[j][1] > p[2] && p[0] < ((o[j][0] - o[i][0]) * (p[2] - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) inside = !inside;
    d = Math.min(d, Math.hypot(o[i][0] - p[0], o[i][1] - p[2]));
  }
  return inside ? 0 : d;
}
/** Дальше этого метка и точка говорят о разных местах */
const APART = [15, 30, 60];
const SAME = 15;
const ROUGH = 10;
const stems = (s) => new Set(norm(s).split(" ").filter((w) => w.length > 3).map((w) => w.slice(0, 4)).filter((w) => !/^(мест|найт|лока|спав|квес|закл|уста|кото|нужн|пред)$/.test(w)));
/** Эти цели делаются не на месте: сдать, вернуться, выжить */
const ELSEWHERE = /^(?:Передать|Сдать|Выжить|Вернуться|Перепрошить|Дать|После этого)/;
const SEARCH = /^(?:Найти|Раздобыть|Обыскать)(?! и пометить)/;
/** К какой цели относится метка. null: ни к какой, у неё будет своя строка */
function goalOf(mark, words, open, map) {
  const here = open.filter((g) => !ELSEWHERE.test(g.ru));
  if (/^Босс /.test(words)) return here.find((g) => /нейтрализ|устран|убить/i.test(g.ru)) ?? null;
  // «Третий погрузчик. Недалеко от второго»: о чём речь, сказано первым
  for (const text of [words.split(".")[0], words]) {
    const own = stems(text);
    const scored = here.map((g) => [[...stems(g.ru)].filter((w) => own.has(w)).length, g]).sort((a, b) => b[0] - a[0]);
    if (scored.length && scored[0][0] > (scored[1]?.[0] ?? 0)) return scored[0][1];
  }
  const named = here.filter((g) => g.maps?.includes(map));
  const pool = named.length ? named : here;
  if (pool.length === 1) return pool[0];
  const search = pool.filter((g) => SEARCH.test(g.ru));
  return !words && search.length === 1 ? search[0] : null;
}

/** hasFloors: на карте есть этажи, поэтому неизвестную высоту надо пометить */
export function placeOf(mark, hasFloors) {
  const y = mark.trust === 2 ? null : mark.p[1];
  return {
    m: mark.m, p: [round(mark.p[0]), y === null ? null : round(y), round(mark.p[2])], top: round(y ?? 0), bottom: round(y ?? 0),
    ...(mark.trust === 2 ? { r: ROUGH } : {}), ...(y === null && hasFloors ? { f: "?" } : {}),
  };
}

export function applyMarks(quests, all, shotOf, hasFloors) {
  const byName = new Map(quests.map((q) => [norm(q.ru), q]));
  const report = { fixed: [], far: [], added: [], other: [], photos: 0, unknown: [] };
  const groups = new Map();
  for (const mark of all) {
    if (!mark.quest || !mark.p) continue;
    const quest = byName.get(norm(mark.quest));
    if (!quest) { report.unknown.push(mark.quest); continue; }
    const key = `${quest.id}|${mark.m}`;
    groups.set(key, [...(groups.get(key) ?? []), mark]);
  }
  for (const [key, marks] of groups) {
    const [id, map] = key.split("|");
    const quest = quests.find((q) => q.id === id);
    const goals = [...quest.goals, ...(quest.more ?? [])];
    const places = goals.flatMap((g) => (g.places ?? []).filter((p) => p.m === map));
    const pairs = marks.flatMap((mark) => places.map((place) => ({ mark, place, d: away(place, mark.p) }))).filter((x) => x.d <= APART[x.mark.trust]).sort((a, b) => a.d - b.d);
    const [seen, used] = [new Set(), new Set()];
    for (const { mark, place, d } of pairs) {
      if (seen.has(mark) || used.has(place)) continue;
      seen.add(mark);
      used.add(place);
      if (d > SAME) report.far.push({ quest: quest.ru, map, id: mark.id, d: Math.round(d), what: wordsOf(mark) });
      const vague = place.r || place.f || place.p[1] === null;
      if (vague && mark.trust < 2 && mark.p[1] !== null && d <= Math.max(SAME, (place.r ?? 0) + 5)) {
        report.fixed.push({ quest: quest.ru, map, id: mark.id, d: Math.round(d), floor: !!place.f });
        Object.assign(place, placeOf(mark, hasFloors(map)));
        delete place.r;
        delete place.f;
      }
      const shot = d <= SAME && shotOf(mark);
      if (shot && !place.shots) {
        place.shots = [shot[0]];
        report.photos++;
      }
    }
    const lone = marks.filter((mark) => !seen.has(mark) && !places.some((p) => away(p, mark.p) <= SAME));
    if (!lone.length) continue;
    const said = mapsIn(quest.goals.map((g) => g.ru).join(" "));
    // Квест на эту карту не ведёт: метка старая, квест с тех пор переделали
    if (quest.maps?.length && !quest.maps.includes(map) && !said.includes(map) && quest.goals.length) {
      report.other.push({ quest: quest.ru, map, marks: lone.map((m) => m.id) });
      continue;
    }
    const open = quest.goals.filter((g) => !g.places?.length && (!g.maps || g.maps.includes(map)));
    const added = [];
    // Подписанные вперёд: безымянная метка рядом с ними ничего не добавит
    for (const mark of lone.sort((a, b) => !wordsOf(a) - !wordsOf(b))) {
      const words = wordsOf(mark);
      if (!words && added.some((p) => flat(p.p, mark.p) < 6)) continue;
      const goal = goalOf(mark, words, open, map);
      const shot = shotOf(mark);
      const place = { ...placeOf(mark, hasFloors(map)), ...(shot ? { shots: [shot[0]] } : {}) };
      added.push(place);
      if (goal) (goal.places ??= []).push(place);
      else {
        const text = words || `Место по квесту «${quest.ru}»`;
        const same = (quest.more ??= []).find((g) => g.id.startsWith(`${quest.id}.m`) && g.ru === text);
        if (same) same.places.push(place);
        else quest.more.push({ id: `${quest.id}.m${mark.id}`, ru: text, places: [place] });
      }
      report.added.push({ quest: quest.ru, map, id: mark.id, goal: goal?.ru ?? null, what: words });
    }
    if (!quest.maps?.includes(map)) quest.maps = [...(quest.maps ?? []), map];
  }
  report.unknown = [...new Set(report.unknown)];
  return report;
}
