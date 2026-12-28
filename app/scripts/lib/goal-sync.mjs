// Цель «найти вещь» и карточка этой вещи показывают одни и те же места.
import { norm } from "./base3.mjs";

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const FIND = /найти|раздобы|забрать|достать|получить|обыскать|взять|подобрать|собрать|отыскать/i;
const PUT = /залож|остав|спрят|помест|установ|подбро|полож|замен/i;
const GIVE = /^(?:Передать|Сдать|Отдать)/;
const NEAR = 8;
const stems = (s) => norm(s).split(" ").filter((w) => w.length > 3).map((w) => w.slice(0, 5));

/** hunts: [{ quest, name, find, put, info }]; asPlace(spot) → место цели. Возвращает, что поменялось */
export function syncGoals(quests, hunts, asPlace) {
  const report = [];
  const byId = new Map(quests.map((q) => [q.id, q]));
  const taken = new Map();
  for (const h of hunts) {
    const quest = byId.get(h.quest);
    const goals = [...quest.goals, ...(quest.more ?? [])];
    for (const [kind, verb, spots] of [["find", FIND, h.find], ["put", PUT, h.put]]) {
      if (!spots.length) continue;
      const about = [...spots, ...(kind === "find" ? h.info : [])];
      const words = stems(h.name);
      const scored = goals
        .filter((g) => verb.test(g.ru) && !GIVE.test(g.ru))
        .map((g) => {
          const zone = (g.places ?? []).some((p) => p.o);
          const close = (g.places ?? []).filter((p) => about.some((s) => s.m === p.m && flat(s.p, p.p) < NEAR)).length;
          const named = stems(g.ru).filter((w) => words.includes(w)).length;
          return { g, zone, close, named, n: g.places?.length ?? 0 };
        })
        .filter((x) => (x.close && (kind === "put" || !x.zone)) || (!x.n && x.named))
        .sort((a, b) => b.close - a.close || b.named - a.named);
      const best = scored[0];
      if (!best) { report.push({ quest: quest.ru, item: h.name, kind, goal: null }); continue; }
      const places = spots.map(asPlace);
      if (kind === "put" && best.zone) {
        // Зону игры оставляем, от находки берём фото
        for (const p of best.g.places) {
          const near = places.find((s) => s.m === p.m && flat(s.p, p.p) < NEAR && s.shots);
          if (near && !p.shots) p.shots = near.shots;
        }
        continue;
      }
      const old = taken.get(best.g);
      taken.set(best.g, [...(old ?? []), ...places]);
      if (!old) report.push({ quest: quest.ru, item: h.name, kind, goal: best.g.ru, was: best.g.places ?? [] });
    }
  }
  for (const [goal, places] of taken) {
    const seen = [];
    for (const p of places) if (!seen.some((s) => s.m === p.m && flat(s.p, p.p) < 0.5)) seen.push(p);
    goal.places = seen;
  }
  for (const r of report) if (r.goal) {
    const now = [...taken].find(([g]) => g.ru === r.goal)?.[1] ?? [];
    r.lost = r.was.filter((p) => !now.some((s) => s.m === p.m && flat(s.p, p.p) < 15)).map((p) => `${p.m} ${p.p}`);
    r.was = r.was.length;
    r.now = now.length;
  }
  // То же место отдельной строкой уже не нужно
  for (const q of quests) {
    if (!q.more) continue;
    const mine = hunts.filter((h) => h.quest === q.id).flatMap((h) => [...h.find, ...h.put]);
    q.more = q.more.filter((g) => [...taken.keys()].includes(g) || !g.id.startsWith(`${q.id}.m`) || !g.places.every((p) => mine.some((s) => s.m === p.m && flat(s.p, p.p) < 1)));
    if (!q.more.length) delete q.more;
  }
  return report;
}
