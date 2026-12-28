// Места находки: где лежит вещь, куда её нести и что ещё показано на метках базы (вход, дом, труп с ключом).
// Место «где взять» только то, где лежит сама вещь. Роли остальных меток записаны в content/marks.json.
import { fuse } from "./fuse.mjs";

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Метка с такой точностью говорит «где-то здесь» */
const VAGUE = 2;
const ATTACH = 12;
/** Точка данных игры ближе этого к метке говорит о том же месте */
const SAME = 2;

/**
 * points: координаты базы { m, p, trust }, marks: метки базы, dress(mark) → { t, ph, sure }, spotOf(m, p, about) → точка.
 * Метки с точным местом идут первыми: у них фото и слова. Потом точки игры, которых на метках нет. Примерная метка
 * только подписывает ближайшую точку, а сама нужна, если рядом больше ничего нет.
 */
export function huntPlaces(points, marks, dress, spotOf) {
  const spots = [];
  const add = (spot, extra) => {
    if (extra.t && !spot.t) spot.t = extra.t;
    if (extra.ph) spot.ph = [...(spot.ph ?? []), ...extra.ph.filter((f) => !spot.ph?.some((o) => o[0] === f[0]))];
    if (extra.sure) spot.sure = 1;
  };
  const sure = marks.filter((m) => m.trust < VAGUE);
  for (const mark of sure) {
    const extra = dress(mark);
    const twin = spots.find((s) => s.m === mark.m && flat(s.p, mark.p) < 0.5);
    if (twin) add(twin, extra);
    else {
      const spot = spotOf(mark.m, mark.p, false);
      add(spot, extra);
      spots.push(spot);
    }
  }
  for (const x of points) {
    if (spots.some((s) => s.m === x.m && flat(s.p, x.p) < SAME)) continue;
    const about = x.trust === VAGUE;
    if (about && spots.some((s) => s.m === x.m && flat(s.p, x.p) < ATTACH)) continue;
    spots.push(spotOf(x.m, x.p, about));
  }
  for (const mark of marks.filter((m) => m.trust >= VAGUE)) {
    const near = spots.filter((s) => s.m === mark.m && flat(s.p, mark.p) < ATTACH).sort((a, b) => Number(!!a.ph) - Number(!!b.ph) || flat(a.p, mark.p) - flat(b.p, mark.p))[0];
    if (near) add(near, dress(mark));
    else {
      const spot = spotOf(mark.m, mark.p, true);
      add(spot, dress(mark));
      spots.push(spot);
    }
  }
  return fuse(spots, "ph");
}
