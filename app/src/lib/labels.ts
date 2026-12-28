// Раскладка значков и подписей на экране. Чистые функции, без canvas.

export interface Placed {
  /** экранное положение точки при сдвиге камеры (0, 0) */
  x: number;
  y: number;
  /** ширина подписи, 0 если подпись не нужна */
  labelWidth: number;
  name: string;
}

export interface Slot {
  /** сдвиг значка от истинной точки */
  dx: number;
  dy: number;
  /** левый верхний угол подписи относительно точки или null, если места нет */
  label: { x: number; y: number } | null;
  /** подпись относится ко всем значкам ряда, а не только к этому */
  common: boolean;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const hits = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * Значки, которые почти совпали (например, выход ЧВК и Диких в одном месте), встают в ряд.
 * Подписи занимают первое свободное место вокруг значка; у одинаковых соседних названий
 * подпись общая. Места внутри `view` (видимая часть окна) в приоритете.
 * Маркеры без подписи остаются на своих местах и в раскладке не участвуют.
 */
export function layout(
  items: Placed[],
  icon: number,
  labelHeight: number,
  view: Box | null = null,
  /** места, которые подписи не должны закрывать */
  busy: Box[] = [],
): Slot[] {
  const slots: Slot[] = items.map(() => ({ dx: 0, dy: 0, label: null, common: false }));

  const groups: number[][] = [];
  items.forEach((item, i) => {
    if (!item.labelWidth) return;
    const near = groups.find((g) => {
      const head = items[g[0]];
      return Math.hypot(head.x - item.x, head.y - item.y) < icon * 0.6;
    });
    if (near) near.push(i);
    else groups.push([i]);
  });

  const half = icon / 2;
  const boxes: Box[] = [...busy];
  for (const group of groups) {
    const head = items[group[0]];
    group.forEach((i, n) => {
      const x = head.x + (n - (group.length - 1) / 2) * (icon + 1);
      if (group.length > 1) {
        slots[i].dx = x - items[i].x;
        slots[i].dy = head.y - items[i].y;
      }
      const cx = items[i].x + slots[i].dx;
      const cy = items[i].y + slots[i].dy;
      boxes.push({ x0: cx - half, y0: cy - half, x1: cx + half, y1: cy + half });
    });
  }

  for (const group of groups) {
    const first = group[0];
    const last = group[group.length - 1];
    const left = items[first].x + slots[first].dx - half;
    const right = items[last].x + slots[last].dx + half;
    const cy = items[first].y + slots[first].dy;
    const seen = new Set<string>();
    // С конца: правая подпись достаётся правому значку, левая левому
    for (const i of [...group].reverse()) {
      const { labelWidth: w, name } = items[i];
      if (seen.has(name)) continue;
      const h = labelHeight;
      const gap = 3;
      const cx = items[i].x + slots[i].dx;
      const toRight: [number, number][] = [[right + gap, cy - h / 2]];
      const toLeft: [number, number][] = [[left - gap - w, cy - h / 2]];
      const around: [number, number][] = [
        [cx - w / 2, cy + half + 1],
        [cx - w / 2, cy - half - 1 - h],
        [cx + half - 2, cy + half - 4],
        [cx + half - 2, cy - half + 4 - h],
        [cx - half + 2 - w, cy + half - 4],
        [cx - half + 2 - w, cy - half + 4 - h],
      ];
      const common = group.filter((j) => items[j].name === name).length > 1;
      let spots: [number, number][];
      if (i === last) spots = [...toRight, ...(group.length === 1 || common ? toLeft : []), ...around];
      else if (i === first) spots = [...toLeft, ...around];
      else spots = around;

      const place = (inside: boolean) => {
        for (const [x, y] of spots) {
          const box = { x0: x, y0: y, x1: x + w, y1: y + h };
          const fits =
            !view || (x >= view.x0 && y >= view.y0 && box.x1 <= view.x1 && box.y1 <= view.y1);
          if ((inside && !fits) || boxes.some((b) => hits(b, box))) continue;
          boxes.push(box);
          slots[i].label = { x: x - items[i].x, y: y - items[i].y };
          slots[i].common = common;
          return true;
        }
        return false;
      };
      if (place(true) || place(false)) seen.add(name);
    }
  }
  return slots;
}
