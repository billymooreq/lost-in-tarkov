// Одна вещь, одна метка: откуда бы ни пришли к двери, ящику или ключу, на карте стоит та же метка, что в списке видов.
import type { Look, Spot } from "./marks.svelte";
import type { Place } from "./quests/book";
import type { ItemPoint } from "./quests/finds";

type At = readonly [number, number | null, number];
/** Сторона клетки. Дальше этого не ищем */
const CELL = 3;
/** Места предметов и ящиков взяты с этих же меток, поэтому совпадают почти точно */
const SAME = 0.3;
/** Этажом выше или ниже это уже другая вещь */
const STOREY = 2;

/** Сам ключ лежит здесь. Всё остальное, у чего назван ключ, им открывается: дверь, сейф, касса */
export const lies = (look: Look, cat: string | undefined) => /^s3[34]$/.test(cat ?? "") || /^(?:loot-)?key/.test(look.s);

/** Метки карты по клеткам: точек две тысячи, а искать надо для каждой показанной */
export class Twins {
  private readonly cells = new Map<string, Spot[]>();

  constructor(kinds: Record<string, Spot[]>) {
    for (const spot of Object.values(kinds).flat()) {
      const key = this.key(spot.place.p[0], spot.place.p[2]);
      const cell = this.cells.get(key);
      if (cell) cell.push(spot);
      else this.cells.set(key, [spot]);
    }
  }

  private key(x: number, z: number) {
    return `${Math.floor(x / CELL)}|${Math.floor(z / CELL)}`;
  }

  /** Метки рядом, ближние первыми */
  near([x, y, z]: At, reach: number): Spot[] {
    const found: { spot: Spot; far: number }[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const spot of this.cells.get(this.key(x + i * CELL, z + j * CELL)) ?? []) {
      const [a, b, c] = spot.place.p;
      const far = Math.hypot(a - x, c - z);
      if (far <= reach && (y === null || b === null || Math.abs(b - y) < STOREY)) found.push({ spot, far });
    }
    return found.sort((a, b) => a.far - b.far).map((x) => x.spot);
  }

  /** Метка места предмета. У квестовых вещей и закладок своей метки нет */
  ofItem(g: ItemPoint, item: string): Spot | null {
    if (g.put || g.info || g.kind === "boss") return null;
    const door = g.kind === "door";
    const score = ({ look, cat }: Spot) => {
      const own = !!look.key?.includes(item) && lies(look, cat) !== door;
      if (door || g.quest) return own ? 1 : 0;
      return 1 + (own ? 8 : 0) + (g.cat?.id === cat ? 4 : 0) + (g.t && look.t === g.t ? 2 : 0) + (g.ph && look.ph?.[0] === g.ph[0][0] ? 2 : 0);
    };
    let best: { spot: Spot; n: number } | null = null;
    for (const spot of this.near(g.place.p, SAME)) {
      const n = score(spot);
      if (n > (best?.n ?? 0)) best = { spot, n };
    }
    return best?.spot ?? null;
  }

  /** Метка места из ссылки: рисунок и слова у него уже от неё, а стоять оно может чуть в стороне */
  ofLink({ p, look }: Place): Spot | null {
    if (!look) return null;
    return this.near(p, CELL).find((s) => s.look.s === look.s && s.look.t === look.t && String(s.look.key) === String(look.key)) ?? null;
  }

  /** Ящик из слоя, о котором просит ссылка */
  ofBox(p: At): Spot | null {
    return this.near(p, SAME).find((s) => /^c\d/.test(s.cat)) ?? null;
  }
}
