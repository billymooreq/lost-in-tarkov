// Повторы: одно место, записанное несколько раз, становится одной точкой.
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Выше этого уже другой этаж. Высота неизвестна: этаж другим не считаем */
const STOREY = 2.5;
export const level = (a, b) => a[1] === null || b[1] === null || Math.abs(a[1] - b[1]) < STOREY;
/** Ближе этого точки одной вещи на карте сливаются в пятно */
export const TWIN = 2;
/** Место без фото рядом с местом, у которого фото есть: это та же комната */
const ROOM = 4;

/** Россыпь: [x, y, z][] без точек ближе двух метров друг к другу */
export function thin(points, taken = []) {
  const out = [];
  for (const p of points) if (![...taken, ...out].some((o) => flat(o, p) < TWIN && level(o, p))) out.push(p);
  return out;
}

/**
 * Места одной цели или находки. pics: имя поля с фото. Первым идёт место поточнее: оно и остаётся.
 * Примерное место (r или a) внутри своего круга с точным говорит о том же, если у него нет своего снимка.
 */
export function fuse(spots, pics) {
  const out = [];
  const vague = (s) => s.r || s.a;
  for (const s of [...spots].sort((a, b) => Number(!!vague(a)) - Number(!!vague(b)))) {
    const twin = out.find((o) => {
      if (o.m !== s.m || (o.fac ?? "") !== (s.fac ?? "")) return false;
      const d = flat(o.p, s.p);
      if (!level(o.p, s.p)) return false;
      return d < TWIN || (d < ROOM && !(o[pics] && s[pics]) && !o.o && !s.o) || (vague(s) && !vague(o) && d < 10 && !(o[pics] && s[pics]));
    });
    if (!twin) { out.push({ ...s }); continue; }
    if (s[pics]) twin[pics] = [...(twin[pics] ?? []), ...s[pics].filter((x) => !twin[pics]?.some((y) => String(y) === String(x)))];
    if (s.t && !twin.t) twin.t = s.t;
    if (s.sure) twin.sure = 1;
    if (s.o && !twin.o) Object.assign(twin, { o: s.o, top: s.top, bottom: s.bottom });
  }
  // Порядок прежний: по нему идут номера на карте
  return out.sort((a, b) => spots.findIndex((s) => s.m === a.m && String(s.p) === String(a.p)) - spots.findIndex((s) => s.m === b.m && String(s.p) === String(b.p)));
}
