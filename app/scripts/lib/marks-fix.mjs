// Правки меток после проверки глазами и этапы квестов: content/marks.json, поля fix, stages и mirror.
// Точка узнаётся по цели и координатам. Не нашлась: данные изменились, правку надо пересмотреть, сборка останавливается.
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const same = (a, b) => a[0] === b[0] && flat(a.slice(1), b.slice(1)) < HIT && (a[2] === null || b[2] === null || Math.abs(a[2] - b[2]) < 1);
const clone = (x) => JSON.parse(JSON.stringify(x));
/** Точнее этого совпадают координаты в правке и в данных */
const HIT = 0.6;
const AREA = 10;
const add = (list = [], more = []) => [...list, ...more.filter((x) => !list.some((y) => String(y) === String(x)))];

/**
 * data: { quests, cards, finds }, rules: { fix, stages }, placeOfMark(id) → место цели по метке базы 4 или null,
 * fromSpot(spot) → место цели из места находки, hasFloors(map)
 */
export function fixMarks({ quests, cards, finds }, { fix = {}, stages = {}, mirror = {} }, { placeOfMark, outlineOfMark, fromSpot, hasFloors }) {
  const problems = [];
  const report = { ops: {}, hunts: [], links: 0, stages: 0, alone: [] };
  const copies = [];
  const byId = new Map(quests.map((q) => [q.id, q]));
  for (const [id, ops] of Object.entries(fix)) {
    const quest = byId.get(id);
    if (!quest) { problems.push(`content/marks.json: нет квеста ${id}`); continue; }
    const lost = (what) => problems.push(`content/marks.json, ${id}: ${what}`);
    const goals = () => [...quest.goals, ...(quest.more ?? [])];
    const goalOf = (g) => goals().find((x) => x.id === g) ?? (lost(`нет цели ${g}`), null);
    // Место помним само, а не его координаты: правки идут подряд и могут его сдвинуть
    const known = goals().flatMap((g) => (g.places ?? []).map((place) => ({ g: g.id, at: [place.m, ...place.p], place })));
    const hunts = Object.entries(finds).flatMap(([item, f]) => (f.hunt ?? []).filter((h) => h.q === id).map((h) => ({ item, h })));
    const spots = hunts.flatMap(({ item, h }) => ["find", "put", "info"].flatMap((role) => (h[role] ?? []).map((spot) => ({ item, h, role, at: [spot.m, ...spot.p], spot }))));
    const point = ([g, ...at]) => known.find((k) => k.g === g && same(k.at, at))?.place ?? (lost(`нет точки ${g} ${at}`), null);
    const spotAt = ([item, role, ...at]) => spots.find((s) => s.item === item && s.role === role && same(s.at, at)) ?? (lost(`нет места находки ${item} ${role} ${at}`), null);
    const drop = (place) => { for (const g of goals()) if (g.places?.includes(place)) g.places = g.places.filter((p) => p !== place); };
    const leave = (s) => { s.h[s.role] = s.h[s.role].filter((x) => x !== s.spot); if (!s.h[s.role].length) delete s.h[s.role]; };
    const links = () => cards[id].links.filter((l) => l.k === "map" && l.places);
    /** Откуда взять места: метка базы, все места цели, точка цели, место находки, координаты или ссылка карточки */
    const take = (from) => {
      if (from.mark) {
        const p = placeOfMark(from.mark);
        if (!p) { lost(`нет места у метки ${from.mark}`); return []; }
        if (from.at) { Object.assign(p, { p: from.at, top: from.at[1], bottom: from.at[1] }); delete p.r; delete p.f; }
        if (from.floor === "?") { p.p = [p.p[0], null, p.p[2]]; p.f = "?"; }
        return [p];
      }
      if (from.goal) return clone(goalOf(from.goal)?.places ?? []);
      if (from.point) { const p = point(from.point); return p ? [clone(p)] : []; }
      if (from.spot) { const s = spotAt(from.spot); return s ? [fromSpot(s.spot)] : []; }
      if (from.xyz) { const [m, ...p] = from.xyz; return [{ m, p, top: p[1], bottom: p[1] }]; }
      const link = cards[id].links.find((l) => l.k === "map" && l.t === from.link);
      if (!link?.places?.length) { lost(`у ссылки «${from.link}» нет места`); return []; }
      return clone(link.places);
    };
    const move = (place, to) => {
      const old = [place.m, ...place.p];
      place.p = [...to.p];
      Object.assign(place, place.o ? {} : { top: to.top, bottom: to.bottom });
      for (const k of ["r", "f"]) if (to[k] && !(k === "r" && place.o)) place[k] = to[k]; else delete place[k];
      return old;
    };
    for (const op of ops) {
      report.ops[op.op] = (report.ops[op.op] ?? 0) + 1;
      const place = op.at && !op.spot ? point(op.at) : null;
      if (op.at && !op.spot && !place) continue;
      if (op.op === "drop" || op.op === "same") {
        const into = op.op === "same" ? point(op.into) : null;
        if (op.op === "same" && !into) continue;
        const old = [place.m, ...place.p];
        drop(place);
        if (into && !into.shots && place.shots) into.shots = place.shots;
        for (const s of spots.filter((x) => x.role !== "info" && same([x.spot.m, ...x.spot.p], old))) {
          const twin = into && s.h[s.role]?.find((x) => x !== s.spot && x.m === into.m && flat(x.p, into.p) < HIT);
          if (into && !twin) { s.spot.p = [...into.p]; delete s.spot.a; }
          else if (into || s.h[s.role]?.length > 1) leave(s);
          report.hunts.push(`${id}: ${op.op} ${old}`);
        }
        // Ссылка вела и сюда: лишнее место убираем и из неё, а единственное оставляем и сообщаем
        if (!into) for (const l of links()) if (l.places.some((p) => same([p.m, ...p.p], old))) {
          const rest = l.places.filter((p) => !same([p.m, ...p.p], old));
          if (rest.length) l.places = rest;
          else report.alone.push({ id, l, old });
        }
        if (into) for (const l of links()) for (const p of l.places) if (same([p.m, ...p.p], old)) { move(p, into); report.links++; }
      } else if (op.op === "move") {
        const [to] = op.xyz ? [{ p: op.xyz, top: op.xyz[1], bottom: op.xyz[1] }] : take(op.to);
        if (!to) continue;
        const old = move(place, to);
        if (to.shots && !place.shots) place.shots = to.shots;
        if (to.r) place.r = to.r;
        for (const s of spots.filter((x) => same([x.spot.m, ...x.spot.p], old))) { s.spot.p = [...place.p]; if (!place.r) delete s.spot.a; }
        for (const l of links()) for (const p of l.places) if (p !== place && same([p.m, ...p.p], old)) { move(p, place); report.links++; }
      } else if (op.op === "zone") {
        // Границы с метки: y это высоты зоны, если она занимает несколько этажей
        const o = outlineOfMark(op.mark);
        if (!o) { lost(`у метки ${op.mark} нет границ`); continue; }
        place.o = o;
        if (op.y) [place.bottom, place.top] = op.y;
        delete place.r;
      } else if (op.op === "goal") {
        const goal = goalOf(op.to);
        if (!goal) continue;
        drop(place);
        // Там эта точка уже есть: остаётся одна, со снимками обеих
        const twin = goal.places?.find((p) => same([p.m, ...p.p], [place.m, ...place.p]));
        if (twin) { const shots = add(twin.shots, place.shots); if (shots.length) twin.shots = shots; }
        else goal.places = [...(goal.places ?? []), place];
      } else if (op.op === "add") {
        const goal = goalOf(op.g);
        if (!goal) continue;
        const list = op.from.flatMap(take);
        if (op.shots) for (const p of list) p.shots ??= op.shots;
        goal.places = [...(goal.places ?? []), ...list.filter((p) => !goal.places?.some((x) => same([x.m, ...x.p], [p.m, ...p.p])))];
      } else if (op.op === "new") {
        let places = op.from.flatMap(take);
        // Несколько вещей на одном столе: одна точка со всеми снимками
        if (op.one) { const shots = places.flatMap((p) => p.shots ?? []); places = [{ ...places[0], ...(shots.length ? { shots } : {}) }]; }
        (quest.more ??= []).push({ id: op.id, type: "place", ru: op.ru, en: op.en, maps: [...new Set(places.map((p) => p.m))], places });
      } else if (op.op === "photo") {
        const shots = op.shots ?? (op.from ? take(op.from)[0]?.shots : null);
        if (shots) place.shots = shots; else if (op.from) lost("у источника нет фото"); else delete place.shots;
      } else if (op.op === "name") {
        const goal = goalOf(op.g);
        if (goal) Object.assign(goal, { ru: op.ru, en: op.en });
      } else if (op.op === "area") {
        const list = op.points.map(point).filter(Boolean);
        if (list.length !== op.points.length) continue;
        const [x, z] = [0, 2].map((i) => Math.round((list.reduce((n, p) => n + p.p[i], 0) / list.length) * 10) / 10);
        const heights = list.map((p) => p.p[1]).filter((y) => y !== null);
        const y = heights.length && Math.max(...heights) - Math.min(...heights) < 3 ? heights[0] : null;
        const [first] = list;
        const shots = list.reduce((a, p) => add(a, p.shots), []);
        const area = { m: first.m, p: [x, y, z], top: y ?? 0, bottom: y ?? 0, r: Math.round(Math.max(...list.map((p) => flat(p.p, [x, 0, z])))) + AREA, ...(y === null && hasFloors(first.m) ? { f: "?" } : {}), ...(shots.length ? { shots } : {}) };
        const goal = goals().find((g) => g.places?.includes(first));
        goal.places = goal.places.flatMap((p) => (p === first ? [area] : list.includes(p) ? [] : [p]));
      } else if (op.op === "link") {
        const link = cards[id].links.find((l) => l.k === "map" && l.t === op.t);
        if (!link) { lost(`нет ссылки «${op.t}»`); continue; }
        link.places = op.from.flatMap(take).map((p) => ({ ...p, ...(p.shots ? { shots: p.shots.slice(0, 1) } : {}) }));
        delete link.near;
        delete link.layer;
        report.links++;
      } else if (op.op === "hunts") {
        // Чужие места берём последними: их тоже правят
        const theirs = Object.values(finds).flatMap((f) => (f.hunt ?? []).filter((h) => h.q === op.from));
        if (hunts.length !== 1 || theirs.length !== 1 || !theirs[0].find) { lost(`находки ${op.from}: ${hunts.length} и ${theirs.length}`); continue; }
        copies.push(() => {
          hunts[0].h.find = clone(theirs[0].find);
          const places = hunts[0].h.find.map(fromSpot);
          if (op.id) (quest.more ??= []).push({ id: op.id, type: "place", ru: op.ru, en: op.en, maps: [...new Set(places.map((p) => p.m))], places });
        });
      } else if (op.op === "say") {
        const mine = hunts.find((x) => x.item === op.item);
        if (mine) mine.h.t = op.t; else lost(`нет находки ${op.item}`);
      } else if (op.op === "spot") {
        const s = spotAt(op.spot);
        if (!s) continue;
        if (op.drop) { leave(s); continue; }
        if (op.untitled) { delete s.spot.t; continue; }
        const [to] = take(op.to);
        if (!to) continue;
        const twin = s.h[s.role].find((x) => x !== s.spot && x.m === to.m && flat(x.p, to.p) < HIT);
        if (twin) { twin.t ??= s.spot.t; leave(s); continue; }
        Object.assign(s.spot, { m: to.m, p: [...to.p] });
        delete s.spot.a;
        if (to.r && !to.o) s.spot.a = 1;
      } else lost(`неизвестная правка ${op.op}`);
    }
    for (const list of [quest.goals, quest.more ?? []]) for (const g of list) if (g.places && !g.places.length) delete g.places;
    if (quest.more) {
      quest.more = quest.more.filter((g) => g.places);
      if (!quest.more.length) delete quest.more;
    }
  }
  for (const copy of copies) copy();
  for (const [id, { ways, list, unsure }] of Object.entries(stages)) {
    const quest = byId.get(id);
    if (!quest) { problems.push(`content/marks.json: нет квеста ${id}`); continue; }
    const all = [...quest.goals, ...(quest.more ?? [])];
    const used = new Set([...list.flatMap((s) => s.goals), ...(unsure ?? [])]);
    for (const g of used) if (!all.some((x) => x.id === g)) problems.push(`content/marks.json, этапы ${id}: нет цели ${g}`);
    for (const g of all) if (!used.has(g.id)) problems.push(`content/marks.json, этапы ${id}: цель «${g.ru}» (${g.id}) не разложена`);
    for (const s of list) for (const w of s.only ?? []) if (!ways?.some((x) => x.id === w)) problems.push(`content/marks.json, этапы ${id}: нет пути ${w}`);
    quest.stages = list;
    if (ways) quest.ways = ways;
    if (unsure) quest.unsure = unsure;
    report.stages++;
  }
  // Страница концовки показывает свой путь главы: те же места, но отметки у неё свои
  for (const [id, [from, way]] of Object.entries(mirror)) {
    const [quest, main] = [byId.get(id), byId.get(from)];
    if (!quest || !main?.ways?.some((w) => w.id === way)) { problems.push(`content/marks.json: нет квеста ${id} или пути ${from} ${way}`); continue; }
    const list = main.stages.filter((s) => !s.only || s.only.includes(way));
    const used = new Set(list.flatMap((s) => s.goals));
    const own = (g) => `${id}:${g}`;
    quest.more = [...main.goals, ...(main.more ?? [])].filter((g) => used.has(g.id)).map((g) => ({ ...clone(g), id: own(g.id) }));
    quest.stages = list.map(({ ru, en, goals }) => ({ ru, en, goals: goals.map(own) }));
    report.stages++;
  }
  // Ссылка вела только на убранное место, и свою правку не получила
  report.alone = report.alone.filter(({ id, l, old }) => ![...byId.get(id).goals, ...(byId.get(id).more ?? [])].some((g) => g.places?.some((p) => same([p.m, ...p.p], old))) && same([l.places?.[0].m, ...(l.places?.[0].p ?? [])], old)).map(({ id, l, old }) => `${id} «${l.t}» ${old}`);
  return { problems, report };
}
