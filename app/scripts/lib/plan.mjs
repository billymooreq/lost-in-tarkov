// План этажа из растра: пол, комнаты и проёмы между ними. Чистые функции, маска это Uint8Array из 0 и 1.

/** Поворот вокруг начала карты: дом стоит на ней под углом deg, а чертим его ровно */
export const turn = ([x, y], deg) => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [x * c - y * s, x * s + y * c];
};

/** Квадратное расширение маски на r точек: по строкам, потом по столбцам */
export function grow(mask, w, h, r) {
  const pass = (src, n, m, at) => {
    const out = new Uint8Array(src.length);
    for (let j = 0; j < m; j++) {
      let sum = 0;
      for (let i = 0; i < Math.min(r, n); i++) sum += src[at(i, j)];
      for (let i = 0; i < n; i++) {
        if (i + r < n) sum += src[at(i + r, j)];
        if (i - r - 1 >= 0) sum -= src[at(i - r - 1, j)];
        out[at(i, j)] = sum > 0 ? 1 : 0;
      }
    }
    return out;
  };
  return pass(pass(mask, w, h, (i, j) => j * w + i), h, w, (i, j) => i * w + j);
}
export const not = (mask) => mask.map((v) => v ^ 1);
/** Сужение: за краем картинки пола нет */
export function shrink(mask, w, h, r) {
  const out = not(grow(not(mask), w, h, r));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < r || y < r || x >= w - r || y >= h - r) out[y * w + x] = 0;
  return out;
}

/** Связные куски: номер куска у каждой точки (0 нет) и список { id, area, box } */
export function parts(mask, w, h) {
  const ids = new Int32Array(mask.length);
  const list = [];
  const stack = new Int32Array(mask.length);
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || ids[s]) continue;
    const id = list.length + 1;
    let [top, area, x0, y0, x1, y1] = [0, 0, w, h, 0, 0];
    stack[top++] = s;
    ids[s] = id;
    while (top) {
      const p = stack[--top];
      const [x, y] = [p % w, (p / w) | 0];
      area++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < w - 1], [p - w, y > 0], [p + w, y < h - 1]])
        if (ok && mask[q] && !ids[q]) { ids[q] = id; stack[top++] = q; }
    }
    list.push({ id, area, box: [x0, y0, x1 + 1, y1 + 1] });
  }
  return { ids, list };
}

/** Убирает крошки пола и дырки меньше заданной площади */
export function clean(mask, w, h, floor, hole) {
  const out = Uint8Array.from(mask);
  const drop = (m, min, value) => {
    const { ids, list } = parts(m, w, h);
    const small = new Set(list.filter((p) => p.area < min).map((p) => p.id));
    if (small.size) for (let i = 0; i < ids.length; i++) if (small.has(ids[i])) out[i] = value;
  };
  drop(out, floor, 0);
  drop(not(out), hole, 1);
  return out;
}

/** Комнаты: куски, которые остаются, если закрыть проёмы уже door точек. Комната дорастает до стен, но не дальше проёма */
export function rooms(mask, w, h, door, min) {
  const r = Math.ceil(door / 2);
  const core = shrink(mask, w, h, r);
  const { ids: seeds, list } = parts(core, w, h);
  const ids = new Int32Array(mask.length);
  let front = [];
  for (let i = 0; i < seeds.length; i++) if (seeds[i]) { ids[i] = seeds[i]; front.push(i); }
  // Столько шагов хватает, чтобы вернуться к стене и в углы, но не пройти сквозь проём
  const near = new Uint8Array(mask.length);
  const back = grow(core, w, h, r);
  for (let i = 0; i < near.length; i++) near[i] = mask[i] && back[i] ? 1 : 0;
  while (front.length) {
    const next = [];
    for (const p of front) {
      const x = p % w;
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < w - 1], [p - w, p >= w], [p + w, p + w < ids.length]])
        if (ok && near[q] && !ids[q]) { ids[q] = ids[p]; next.push(q); }
    }
    front = next;
  }
  const size = new Map();
  for (const id of ids) if (id) size.set(id, (size.get(id) ?? 0) + 1);
  return { ids, list: list.map((p) => ({ ...p, area: size.get(p.id) ?? 0 })).filter((p) => p.area >= min) };
}

/** Обводит маску по границам точек: замкнутые ломаные, у дырок обход обратный */
export function outlines(on, w, h) {
  const next = new Map();
  const key = (x, y) => y * (w + 1) + x;
  const add = (a, b) => next.has(a) ? next.get(a).push(b) : next.set(a, [b]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) add(key(x, y), key(x + 1, y));
    if (!on(x + 1, y)) add(key(x + 1, y), key(x + 1, y + 1));
    if (!on(x, y + 1)) add(key(x + 1, y + 1), key(x, y + 1));
    if (!on(x - 1, y)) add(key(x, y + 1), key(x, y));
  }
  const rings = [];
  for (const start of next.keys()) {
    while (next.get(start)?.length) {
      const ring = [];
      let at = start;
      let from = null;
      do {
        ring.push([at % (w + 1), Math.floor(at / (w + 1))]);
        const ways = next.get(at);
        // На перекрёстке поворачиваем вправо: куски, которые касаются углом, не склеиваются
        let pick = ways.length - 1;
        if (ways.length > 1 && from !== null) pick = Math.max(0, ways.findIndex((b) => b - at === (from === 1 ? w + 1 : from === w + 1 ? -1 : from === -1 ? -w - 1 : 1)));
        const [to] = ways.splice(pick, 1);
        from = to - at;
        at = to;
      } while (at !== start);
      rings.push(ring);
    }
  }
  return rings;
}

const off = ([x, y], [ax, ay], [bx, by]) => {
  const [dx, dy] = [bx - ax, by - ay];
  const d = Math.hypot(dx, dy);
  return d ? Math.abs(dy * (x - ax) - dx * (y - ay)) / d : Math.hypot(x - ax, y - ay);
};
function thin(line, eps) {
  let [far, at] = [0, 0];
  for (let i = 1; i < line.length - 1; i++) {
    const d = off(line[i], line[0], line.at(-1));
    if (d > far) [far, at] = [d, i];
  }
  return far <= eps ? [line[0], line.at(-1)] : [...thin(line.slice(0, at + 1), eps).slice(0, -1), ...thin(line.slice(at), eps)];
}
/** Спрямляет кольцо: отклонение не больше eps, почти ровные стороны становятся ровными */
export function straight(ring, eps) {
  const corners = ring.filter((p, i) => {
    const [a, b] = [ring.at(i - 1), ring[(i + 1) % ring.length]];
    return (a[0] - p[0]) * (b[1] - p[1]) !== (a[1] - p[1]) * (b[0] - p[0]);
  });
  if (corners.length < 3) return null;
  // Делим кольцо в двух самых далёких друг от друга точках
  const start = corners.reduce((m, p, i) => (p[0] + p[1] < corners[m][0] + corners[m][1] ? i : m), 0);
  const line = [...corners.slice(start), ...corners.slice(0, start)];
  const half = line.reduce((m, p, i) => (Math.hypot(p[0] - line[0][0], p[1] - line[0][1]) > Math.hypot(line[m][0] - line[0][0], line[m][1] - line[0][1]) ? i : m), 0);
  let out = [...thin(line.slice(0, half + 1), eps).slice(0, -1), ...thin([...line.slice(half), line[0]], eps).slice(0, -1)].map((p) => [...p]);
  for (const k of [0, 1]) {
    // Подряд идущие почти ровные стороны встают на одну прямую
    const flat = out.map((p, i) => { const q = out[(i + 1) % out.length]; return Math.abs(p[k] - q[k]) <= eps * 1.5 && Math.abs(p[1 - k] - q[1 - k]) > Math.abs(p[k] - q[k]) * 6; });
    if (flat.every(Boolean)) continue;
    const from = flat.findIndex((f, i) => f && !flat.at(i - 1));
    if (from < 0) continue;
    for (let i = 0; i < out.length; i++) {
      const s = (from + i) % out.length;
      if (!flat[s]) continue;
      const run = [s];
      while (flat[run.at(-1)] && run.length < out.length) { run.push((run.at(-1) + 1) % out.length); i++; }
      const all = run.map((j) => out[j][k]);
      if (Math.max(...all) - Math.min(...all) > eps * 2) continue;
      const mid = Math.round((Math.max(...all) + Math.min(...all)) / 2);
      for (const j of run) out[j][k] = mid;
    }
  }
  out = out.filter((p, i) => { const q = out.at(i - 1); return p[0] !== q[0] || p[1] !== q[1]; });
  out = out.filter((p, i) => { const [a, b] = [out.at(i - 1), out[(i + 1) % out.length]]; return (a[0] - p[0]) * (b[1] - p[1]) !== (a[1] - p[1]) * (b[0] - p[0]); });
  return out.length > 2 ? out : null;
}
