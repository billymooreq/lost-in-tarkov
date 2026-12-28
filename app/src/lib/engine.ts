// Движок карты: один canvas, камера, ввод мышью и маркеры.
import type { BaseLayer, Camera, Viewport } from "./base";
import { type Point, type Rect, union } from "./geo";
import { INK, KINDS, type Kind } from "./kinds";
import { layout, type Slot } from "./labels";
import { Steady } from "./steady";

export interface Marker {
  id: string;
  kind: Kind;
  name: string;
  /** положение на плоскости карты */
  at: Point;
  outline: Point[];
  /** чтобы выйти, надо что-то сделать */
  badge?: boolean;
  /** 1: выше выбранного этажа, -1: ниже */
  level?: -1 | 0 | 1;
  /** 1: выше входа в дом, -1: ниже. Такой этаж на карте не нарисован, поэтому только стрелка */
  storey?: -1 | 0 | 1;
  /** подпись только при наведении */
  quiet?: boolean;
  /** место примерное: радиус круга на плоскости карты */
  radius?: number;
  /** таких точек может быть много: издалека они мельче, чтобы видно было все сразу */
  many?: boolean;
  /** то, что попросили показать: светится, чтобы не потеряться среди остальных */
  lit?: boolean;
  /** свой рисунок точки вместо значка */
  sign?: string;
}

export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Рисунок точки: ширина и высота на экране, во сколько раз файл крупнее */
export interface Picture {
  img: CanvasImageSource;
  w: number;
  h: number;
  k: number;
}

const ICON = 26;
/** Свечение того, что попросили показать */
const LIT = "#35e0a4";
const LABEL_FONT = '600 14px "Inter Variable", "Segoe UI", sans-serif';
const LABEL_H = 18;
const SETTLE_MS = 90;
const OTHER_FLOOR_ALPHA = 0.45;
const FLASH_MS = 700;
const KEEP = 8;
/** Самый мелкий масштаб: доля того, при котором карта целиком в окне */
const WHOLE = 0.6;
/** Столько мелких точек видно и в полный размер */
const CROWD = 40;
/** Издалека мелкие точки вполовину меньше, при восьмикратном приближении в свою величину. Шагами, чтобы рисунки не дрожали */
const [FAR, NEAR, STEPS] = [0.5, 8, 10];
/** Меньше этого рисунок уже не узнать */
const TINY = 11;
export const farScale = (zoom: number) => Math.min(STEPS, Math.max(FAR * STEPS, Math.round((FAR + ((1 - FAR) * Math.log2(zoom)) / Math.log2(NEAR)) * STEPS))) / STEPS;
/** Подпись точки другого этажа темнее, но не прозрачная: прозрачную на светлом полу не прочитать */
const dims = new Map<string, string>();
function dim(color: string): string {
  let out = dims.get(color);
  if (!out) {
    const mix = (at: number) => Math.round(parseInt(color.slice(at, at + 2), 16) * 0.7 + parseInt(INK.slice(at, at + 2), 16) * 0.3);
    dims.set(color, (out = `rgb(${mix(1)} ${mix(3)} ${mix(5)})`));
  }
  return out;
}
const isMinor = (kind: Kind) => kind === "layer" || kind === "loot" || kind === "box" || kind === "boss";
const isSpot = (kind: Kind) => kind === "active" || kind === "open" || kind === "other";

export class MapEngine {
  insets: Insets = { left: 0, top: 0, right: 0, bottom: 0 };
  onSelect: (id: string | null) => void = () => {};
  /** средняя кнопка или Ctrl: точку открывают в новой вкладке */
  onAside: (id: string) => void = () => {};
  onMenu: (id: string, x: number, y: number) => void = () => {};
  /** курсор остановился на точке или ушёл с неё */
  onRest: (id: string | null) => void = () => {};
  /** Холст узнал свой размер: бывает и позже, чем готов рисунок карты */
  onSized: () => void = () => {};
  /** Рисунок по имени. null: ещё не прочитан */
  pictures: (sign: string) => Picture | null = () => null;
  /** карта успокоилась на новом месте */
  onMove: () => void = () => {};
  /** экранное положение выделенного места или выбранного маркера после каждого кадра */
  onFrame: (selected: Point | null) => void = () => {};
  onFirstDraw: () => void = () => {};
  /** Насколько плотный рисунок карты поверх игры. Точки и подписи всегда плотные */
  private see = 1;

  private ctx: CanvasRenderingContext2D;
  private view: Viewport = { w: 0, h: 0, dpr: 1 };
  private camera: Camera = { s: 1, x: 0, y: 0 };
  private target: { s: number; px: number; py: number } | null = null;
  private limits = { min: 0.1, max: 100 };
  private base: BaseLayer | null = null;
  private markers: Marker[] = [];
  /** мелких точек много */
  private crowd = false;
  /** во сколько раз они сейчас меньше своей величины */
  private far = 1;
  private widths = new Map<string, number>();
  private labelWidths: number[] = [];
  private slots: Slot[] = [];
  private slotsFor = NaN;
  private sprites = new Map<string, HTMLCanvasElement>();
  private selected: string | null = null;
  private focus: Point[] = [];
  private flashFrom = 0;
  private hovered: string | null = null;
  private steady = new Steady((id) => this.onRest(id));
  /** где курсор сейчас, null: не над картой */
  private cursor: Point | null = null;
  private frame = 0;
  private settleTimer = 0;
  private moving = false;
  private userMoved = false;
  /** место, которое займём, когда будут рисунок и размер окна */
  private arriving: [number, number, number] | null = null;
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private observer: ResizeObserver;
  private listeners = new AbortController();

  /** glass: окно поверх игры, за картой ничего нет */
  constructor(
    private canvas: HTMLCanvasElement,
    private glass = false,
  ) {
    this.ctx = canvas.getContext("2d", { alpha: glass })!;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    const options = { signal: this.listeners.signal };
    canvas.addEventListener("wheel", (e) => this.wheel(e), { ...options, passive: false });
    canvas.addEventListener("pointerdown", (e) => this.pointerDown(e), options);
    canvas.addEventListener("pointermove", (e) => this.pointerMove(e), options);
    canvas.addEventListener("pointerup", (e) => this.pointerUp(e), options);
    canvas.addEventListener("pointercancel", () => ((this.drag = null), this.look()), options);
    canvas.addEventListener("pointerleave", () => {
      this.cursor = null;
      if (!this.drag) this.look();
    }, options);
    canvas.addEventListener("contextmenu", (e) => {
      const marker = this.hit(e.offsetX, e.offsetY);
      if (marker) e.preventDefault();
      if (marker) this.onMenu(marker.id, e.clientX, e.clientY);
    }, options);
  }

  setSee(see: number) {
    this.see = see;
    this.invalidate();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settleTimer);
    this.steady.forget();
    this.observer.disconnect();
    this.listeners.abort();
    this.base?.destroy();
  }

  get ready() {
    return !!this.base && this.view.w > 0;
  }

  /** Рисунка нет: он лежит в пакете карт */
  get blank() {
    return this.base?.blank ?? false;
  }

  /** keepView: та же карта с обновлённой подложкой, положение не сбиваем */
  setBase(base: BaseLayer | null, maxZoom: number, keepView = false) {
    keepView &&= !!this.base && this.userMoved;
    this.base?.destroy();
    this.base = base;
    this.limits.max = 2 ** (maxZoom + 1.5);
    if (keepView) this.invalidate();
    else this.fit();
    this.settle();
  }

  /** Масштаб и точка карты посередине окна. null: карту не двигали, она вписана в окно */
  get place(): [number, number, number] | null {
    if (this.arriving) return this.arriving;
    const { camera: c, view } = this;
    return this.userMoved && view.w ? [(view.w / 2 - c.x) / c.s, (view.h / 2 - c.y) / c.s, c.s] : null;
  }
  set place(place: [number, number, number] | null) {
    this.arriving = null;
    this.target = null;
    this.fit();
    this.arriving = place;
    this.settle();
  }
  private settle() {
    if (!this.arriving || !this.base || !this.view.w) return;
    const [x, y, s] = this.arriving;
    this.arriving = null;
    this.camera = { s, x: this.view.w / 2 - x * s, y: this.view.h / 2 - y * s };
    this.userMoved = true;
    this.slotsFor = NaN;
    this.invalidate();
  }

  setMarkers(markers: Marker[]) {
    // Выходы рисуются после мест квестов, значит, поверх них. Точные места предмета поверх всего
    // Среди мелких точек верхние те, что на открытом этаже
    const rank = (m: Marker) => (m.many || isMinor(m.kind) ? (m.level ? 0 : 1) : isSpot(m.kind) ? 2 : m.kind === "mine" || m.kind === "door" ? 4 : 3);
    const ranks: Marker[][] = [[], [], [], [], []];
    for (const m of markers) ranks[rank(m)].push(m);
    this.markers = ranks.flat();
    this.crowd = markers.reduce((n, m) => n + Number(!!m.many), 0) > CROWD;
    this.ctx.font = LABEL_FONT;
    this.labelWidths = this.markers.map((m) => {
      let width = this.widths.get(m.name);
      if (width === undefined) this.widths.set(m.name, (width = Math.ceil(this.ctx.measureText(m.name).width) + 4));
      return width;
    });
    this.slotsFor = NaN;
    // Точка под курсором остаётся под ним, даже если карта показала другой этаж
    if (this.hovered && !this.markers.some((m) => m.id === this.hovered)) this.hover(null);
    this.invalidate();
  }

  select(id: string | null) {
    this.selected = id;
    this.invalidate();
  }

  /** Выделяет места на карте (рычаг, дверь, цель квеста) и показывает их все. Пусто: выделения нет. stay: карту не двигать */
  showPoints(points: Point[], flash = false, stay = false) {
    this.focus = points;
    if (points.length && !stay) {
      this.goTo(points);
      if (flash) this.flashFrom = performance.now();
    }
    this.invalidate();
  }

  /** Ставит места в середину свободной части окна, если надо, приближает. */
  goTo(points: Point[]) {
    const { left, top, right, bottom } = this.insets;
    const box = union({ ...points[0], w: 0, h: 0 }, points);
    const room = { w: Math.max(80, this.view.w - left - right - 120), h: Math.max(80, this.view.h - top - bottom - 120) };
    const closest = Math.min(this.limits.max, Math.max(this.camera.s, (this.limits.min / WHOLE) * 3));
    const s = Math.max(this.limits.min, Math.min(closest, room.w / (box.w || 1e-9), room.h / (box.h || 1e-9)));
    this.target = null;
    this.arriving = null;
    this.camera = {
      s,
      x: (left + this.view.w - right) / 2 - (box.x + box.w / 2) * s,
      y: (top + this.view.h - bottom) / 2 - (box.y + box.h / 2) * s,
    };
    this.userMoved = true;
    this.touch();
  }

  /** Вписывает карту и все маркеры в свободную от панелей часть окна. */
  fit() {
    const area = this.area();
    if (!area || !this.view.w) return;
    const { top, right, bottom } = this.insets;
    // В узком окне панель заняла бы почти всё: карта ложится во всю ширину, под панель
    const left = this.view.w - this.insets.left - right < this.view.w * 0.45 ? 12 : this.insets.left;
    const w = Math.max(100, this.view.w - left - right);
    const h = Math.max(100, this.view.h - top - bottom);
    const s = Math.min(w / area.w, h / area.h);
    this.limits.min = s * WHOLE;
    this.camera = {
      s,
      x: left + (w - area.w * s) / 2 - area.x * s,
      y: top + (h - area.h * s) / 2 - area.y * s,
    };
    this.target = null;
    this.userMoved = false;
    this.slotsFor = NaN;
    this.invalidate();
  }

  /** Панель свернули или развернули: карту переставляем, только если её ещё не двигали. */
  setInsets(insets: Insets) {
    this.insets = insets;
    if (!this.userMoved) this.fit();
  }

  zoomBy(factor: number) {
    this.zoomAt(factor, this.view.w / 2, this.view.h / 2);
  }

  invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.render());
  }

  private area(): Rect | null {
    return (
      this.base &&
      union(
        this.base.rect,
        this.markers.map((m) => m.at),
      )
    );
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    const { w: oldW, h: oldH } = this.view;
    this.view = { w, h, dpr };
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.sprites.clear();
    if (this.userMoved && oldW) {
      this.camera.x += (w - oldW) / 2;
      this.camera.y += (h - oldH) / 2;
      this.invalidate();
    } else {
      this.fit();
    }
    this.settle();
    // Очищенный resize'ом canvas иначе мигнёт до следующего кадра
    cancelAnimationFrame(this.frame);
    this.render();
    if (!oldW) this.onSized();
  }

  private zoomAt(factor: number, px: number, py: number) {
    const from = this.target?.s ?? this.camera.s;
    const s = Math.min(this.limits.max, Math.max(this.limits.min, from * factor));
    this.target = { s, px, py };
    this.userMoved = true;
    this.touch();
  }

  /** Камера движется: рисуем быстро, а когда остановится, перерисуем чётко. */
  private touch() {
    this.moving = true;
    this.steady.hold();
    clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => {
      this.moving = !!this.target;
      if (this.moving) this.touch();
      else {
        this.invalidate();
        this.onMove();
        if (!this.drag) this.look();
      }
    }, SETTLE_MS);
    this.invalidate();
  }

  private wheel(event: WheelEvent) {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 33 : 1;
    this.zoomAt(2 ** ((-event.deltaY * unit) / 240), event.offsetX, event.offsetY);
  }

  private pointerDown(event: PointerEvent) {
    if (event.button > 1) return;
    this.canvas.setPointerCapture(event.pointerId);
    this.drag = { x: event.offsetX, y: event.offsetY, moved: false };
    this.steady.hold();
  }

  private pointerMove(event: PointerEvent) {
    const { offsetX: x, offsetY: y } = event;
    this.cursor = { x, y };
    if (!this.drag) {
      this.hover(this.hit(x, y)?.id ?? null);
      return;
    }
    const dx = x - this.drag.x;
    const dy = y - this.drag.y;
    if (!this.drag.moved && Math.hypot(dx, dy) < 4) return;
    this.drag = { x, y, moved: true };
    this.canvas.style.cursor = "grabbing";
    this.target = null;
    this.camera.x += dx;
    this.camera.y += dy;
    this.keepInView();
    this.userMoved = true;
    this.touch();
  }

  private pointerUp(event: PointerEvent) {
    const click = this.drag && !this.drag.moved && event.button <= 1;
    const aside = event.button === 1 || event.ctrlKey;
    this.drag = null;
    const marker = this.hit(event.offsetX, event.offsetY);
    this.canvas.style.cursor = marker ? "pointer" : "";
    if (!click) return this.moving ? undefined : this.look();
    this.steady.release();
    if (aside) return marker && this.onAside(marker.id);
    // Нажатие этаж не выбирает: точка под курсором та же, увели курсор, и вернулся свой этаж
    this.look();
    this.onSelect(marker?.id ?? null);
  }

  /** Карта встала: что теперь под курсором */
  private look() {
    this.steady.release();
    this.hover((this.cursor && this.hit(this.cursor.x, this.cursor.y)?.id) ?? null);
  }

  private hover(id: string | null) {
    this.canvas.style.cursor = id ? "pointer" : "";
    this.steady.over(id, this.cursor?.x ?? 0, this.cursor?.y ?? 0);
    if (id === this.hovered) return;
    this.hovered = id;
    this.invalidate();
  }

  /** Карту нельзя утащить за край окна целиком. */
  private keepInView() {
    const area = this.area();
    if (!area) return;
    const { camera: c, view } = this;
    const keep = 80;
    c.x = Math.min(view.w - keep - area.x * c.s, Math.max(keep - (area.x + area.w) * c.s, c.x));
    c.y = Math.min(view.h - keep - area.y * c.s, Math.max(keep - (area.y + area.h) * c.s, c.y));
  }

  private hit(px: number, py: number): Marker | null {
    const { s, x, y } = this.camera;
    let best: Marker | null = null;
    let bestDistance = Infinity;
    for (let i = 0; i < this.markers.length; i++) {
      const { id, at, name, level, sign, many } = this.markers[i];
      const slot = this.slots[i];
      if (!slot) continue;
      const picture = sign ? this.pictures(sign) : null;
      const k = many && id !== this.hovered && id !== this.selected ? this.far : 1;
      const size = picture ? Math.min(20, Math.max(11, Math.max(picture.w, picture.h) / 2)) * k + 2 : (ICON / 2) * k + 3;
      const mx = at.x * s + x;
      const my = at.y * s + y;
      // Точка под курсором уступает соседней, только если та заметно ближе
      const reach = Math.hypot(mx + slot.dx - px, my + slot.dy - py);
      // Точка другого этажа уступает точке открытого
      const distance = reach - (id === this.hovered ? KEEP * this.far : 0) + (sign && level ? 5 * k : 0);
      if (reach < size && distance < bestDistance) {
        best = this.markers[i];
        bestDistance = distance;
      } else if (!best && name && slot.label) {
        const lx = px - mx - slot.label.x;
        const ly = py - my - slot.label.y;
        if (lx >= 0 && ly >= 0 && lx <= this.labelWidths[i] && ly <= LABEL_H) best = this.markers[i];
      }
    }
    return best;
  }

  private step() {
    if (!this.target) return;
    const { s, px, py } = this.target;
    const c = this.camera;
    const ratio = s / c.s;
    const next = Math.abs(Math.log(ratio)) < 0.004 ? s : c.s * ratio ** 0.35;
    const k = next / c.s;
    c.x = px - (px - c.x) * k;
    c.y = py - (py - c.y) * k;
    c.s = next;
    this.keepInView();
    if (next === s) this.target = null;
    else this.invalidate();
  }

  private render() {
    this.frame = 0;
    if (!this.view.w) return;
    this.step();
    const { ctx, view, camera } = this;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (this.glass) ctx.clearRect(0, 0, view.w, view.h);
    else {
      ctx.fillStyle = "#1c1c1c";
      ctx.fillRect(0, 0, view.w, view.h);
    }
    if (!this.base) {
      this.onFrame(null);
      return;
    }
    this.base.draw(ctx, camera, view, this.moving);
    if (this.see < 1) {
      // Сразу весь рисунок: слои и куски ложатся друг на друга и по отдельности просвечивали бы по-разному
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = `rgb(0 0 0 / ${this.see})`;
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.globalCompositeOperation = "source-over";
    }
    this.drawMarkers();
    this.onFirstDraw();
    this.onFirstDraw = () => {};
  }

  private drawMarkers() {
    const { ctx, camera: c, view, markers } = this;
    this.far = this.crowd ? farScale((c.s / this.limits.min) * WHOLE) : 1;
    if (this.slotsFor !== c.s) {
      this.slots = layout(
        markers.map((m, i) => ({
          x: m.at.x * c.s,
          y: m.at.y * c.s,
          name: m.name,
          labelWidth: m.name && !m.quiet ? this.labelWidths[i] : 0,
        })),
        ICON,
        LABEL_H,
        // Пока карта вписана в окно, подписи не должны уходить за его край или под панели
        this.userMoved
          ? null
          : {
              x0: this.insets.left - c.x,
              y0: -c.y,
              x1: view.w - 8 - c.x,
              y1: view.h - this.insets.bottom + 8 - c.y,
            },
      );
      this.slotsFor = c.s;
    }

    for (const m of markers) {
      const picked = m.id === this.selected;
      // Зоны активных целей видны всегда, остальные по выбору. Примерный круг честно виден всегда
      if (!picked && m.kind !== "active" && !(m.radius && m.id === this.hovered) && !(m.radius && !isSpot(m.kind))) continue;
      if (!m.outline.length && !m.radius) continue;
      ctx.beginPath();
      if (m.radius) ctx.arc(m.at.x * c.s + c.x, m.at.y * c.s + c.y, m.radius * c.s, 0, 2 * Math.PI);
      else for (const p of m.outline) ctx.lineTo(p.x * c.s + c.x, p.y * c.s + c.y);
      ctx.closePath();
      ctx.globalAlpha = m.level && !picked ? OTHER_FLOOR_ALPHA : 1;
      ctx.fillStyle = KINDS[m.kind].color + (picked ? "40" : "26");
      ctx.strokeStyle = KINDS[m.kind].color + (picked ? "" : "90");
      ctx.lineWidth = picked ? 2 : 1.2;
      ctx.setLineDash(m.radius ? [6, 5] : []);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    ctx.font = LABEL_FONT;
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    const pad = 250;
    let top = -1;
    let picked = -1;
    let anchor: Point | null = null;
    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      const x = m.at.x * c.s + c.x;
      const y = m.at.y * c.s + c.y;
      if (m.id === this.selected) {
        anchor = { x: x + this.slots[i].dx, y: y + this.slots[i].dy };
      }
      if (x < -pad || y < -pad || x > view.w + pad || y > view.h + pad) continue;
      if (m.id === this.hovered) top = i;
      else if (m.id === this.selected) picked = i;
      else this.drawMarker(m, this.slots[i], x, y, false);
    }
    // Выбранная и та, что под курсором, поверх соседних
    for (const i of [picked, top]) {
      if (i < 0) continue;
      const m = markers[i];
      this.drawMarker(m, this.slots[i], m.at.x * c.s + c.x, m.at.y * c.s + c.y, i === top);
    }
    const spots = this.focus.map((p) => ({ x: p.x * c.s + c.x, y: p.y * c.s + c.y }));
    for (const spot of spots) {
      // Прицел обводит рисунок, а не ложится на него
      const under = markers.find((m) => m.sign && Math.hypot(m.at.x * c.s + c.x - spot.x, m.at.y * c.s + c.y - spot.y) < 1);
      const size = under && this.pictures(under.sign!);
      this.drawFocus(spot, size ? Math.max(15, Math.hypot(size.w, size.h) / 2 + 3) : 15);
    }
    if (!anchor && spots.length === 1) anchor = spots[0];
    const flash = this.flashFrom ? (performance.now() - this.flashFrom) / FLASH_MS : 1;
    if (flash < 1) {
      for (const { x, y } of spots) {
        ctx.beginPath();
        ctx.arc(x, y, 18 + 60 * flash, 0, 2 * Math.PI);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * (1 - flash)})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      this.invalidate();
    } else this.flashFrom = 0;
    this.onFrame(anchor);
  }

  private drawFocus({ x, y }: Point, r: number) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(x + dx * (r - 5), y + dy * (r - 5));
      ctx.lineTo(x + dx * (r + 6), y + dy * (r + 6));
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  private drawMarker(m: Marker, slot: Slot, x: number, y: number, hovered: boolean) {
    const { ctx } = this;
    const active = hovered || m.id === this.selected;
    const level = m.level ?? 0;
    const picture = m.sign ? this.pictures(m.sign) : null;
    const small = m.many && !active ? this.far : 1;
    const k = picture && small < 1 ? Math.min(1, Math.max(small, TINY / Math.max(picture.w, picture.h))) : small;
    const half = ((picture ? picture.w : ICON) / 2) * k;
    // Подпись наведённого маркера показываем всегда, даже если ей не хватило места
    const label = slot.label ?? (active && m.name ? { x: slot.dx + half + 3, y: slot.dy - LABEL_H / 2 } : null);
    if (label) {
      const color = KINDS[m.kind].color;
      ctx.strokeText(m.name, x + label.x + 2, y + label.y + LABEL_H / 2 + 1);
      ctx.fillStyle = level && !active ? dim(slot.common ? "#ffffff" : color) : active || slot.common ? "#fff" : color;
      ctx.fillText(m.name, x + label.x + 2, y + label.y + LABEL_H / 2 + 1);
    }
    ctx.globalAlpha = level && !active ? OTHER_FLOOR_ALPHA : 1;
    const draw = (sprite: HTMLCanvasElement, dx: number, dy: number) => {
      const size = (sprite.width / this.view.dpr) * k;
      ctx.drawImage(sprite, x + slot.dx + dx - size / 2, y + slot.dy + dy - size / 2, size, size);
    };
    if (m.kind === "active") draw(this.glow(), 0, 0);
    if (m.lit) draw(this.glow(LIT), 0, 0);
    if (picture) this.drawPicture(this.picture(m.sign!, picture, active, k), x + slot.dx, y + slot.dy);
    else draw(this.sprite(m.kind, active), 0, 0);
    if (m.badge) draw(this.sign("badge"), ICON / 2 - 2, -ICON / 2 + 2);
    ctx.globalAlpha = 1;
    const way = level || m.storey;
    if (way) this.drawArrow(way, x + slot.dx - half + 2 * k, y + slot.dy, ((picture ? picture.h : ICON) / 2) * k, k);
  }

  /** Стрелка «выше» или «ниже» у левого края точки */
  private drawArrow(way: 1 | -1, x: number, y: number, low: number, k: number) {
    const sprite = this.sign(way > 0 ? "up" : "down");
    const size = (sprite.width / this.view.dpr) * k;
    this.ctx.drawImage(sprite, x - size / 2, y + (way > 0 ? 2 * k - low : low - 2 * k) - size / 2, size, size);
  }

  /** Рисунок стоит точно по точкам экрана: иначе мелкие картинки размываются */
  private drawPicture(sprite: HTMLCanvasElement, x: number, y: number) {
    const { dpr } = this.view;
    this.ctx.drawImage(sprite, Math.round(x * dpr - sprite.width / 2) / dpr, Math.round(y * dpr - sprite.height / 2) / dpr, sprite.width / dpr, sprite.height / dpr);
  }

  private picture(name: string, { img, w, h, k }: Picture, active: boolean, far: number): HTMLCanvasElement {
    const key = `${name}/${active}/${far}`;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      const { dpr } = this.view;
      // Мелкий рисунок показываем точка в точку или ровно вдвое, у остальных есть запас
      const by = (k === 1 ? Math.max(1, Math.round(dpr)) : dpr) * far;
      const [width, height] = [Math.round(w * by), Math.round(h * by)];
      const edge = Math.max(2, Math.round(2 * dpr));
      const paint = (tint: string | false) => {
        const canvas = document.createElement("canvas");
        canvas.width = width + edge * 2;
        canvas.height = height + edge * 2;
        const ctx = canvas.getContext("2d")!;
        ctx.imageSmoothingEnabled = k !== 1 || far < 1;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, edge, edge, width, height);
        if (tint) {
          ctx.globalCompositeOperation = "source-in";
          ctx.fillStyle = tint;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        return canvas;
      };
      sprite = paint(false);
      // Поверх игры у рисунка тонкий тёмный контур: белый на снегу иначе не видно
      if (active || this.glass) {
        const [glow, ctx, by] = [paint(active ? "#fff" : INK), sprite.getContext("2d")!, active ? edge : 1];
        ctx.globalCompositeOperation = "destination-over";
        for (let i = 0; i < 16; i++) ctx.drawImage(glow, Math.round(Math.cos((i * Math.PI) / 8) * by), Math.round(Math.sin((i * Math.PI) / 8) * by));
      }
      this.sprites.set(key, sprite);
    }
    return sprite;
  }

  /** Неподвижное свечение под целью, которую игрок сейчас выполняет, и под тем, что попросили показать */
  private glow(color = KINDS.active.color): HTMLCanvasElement {
    let sprite = this.sprites.get(`glow${color}`);
    if (!sprite) {
      sprite = document.createElement("canvas");
      const size = (sprite.width = sprite.height = Math.ceil(64 * this.view.dpr));
      const ctx = sprite.getContext("2d")!;
      const light = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size / 2);
      light.addColorStop(0, color + "c0");
      light.addColorStop(1, color + "00");
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, size, size);
      this.sprites.set(`glow${color}`, sprite);
    }
    return sprite;
  }

  /** Маленькие знаки у маркера: «есть условие», «выше», «ниже» */
  private sign(name: "badge" | "up" | "down"): HTMLCanvasElement {
    let sprite = this.sprites.get(name);
    if (!sprite) {
      sprite = document.createElement("canvas");
      const box = 18;
      sprite.width = sprite.height = Math.ceil(box * this.view.dpr);
      const ctx = sprite.getContext("2d")!;
      ctx.scale(sprite.width / box, sprite.width / box);
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = ctx.fillStyle = INK;
      const path = new Path2D(
        { badge: "M9 2.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z", up: "M9 3l6 8.5H3z", down: "M9 15l6-8.5H3z" }[name],
      );
      ctx.lineWidth = 4;
      ctx.stroke(path);
      ctx.fillStyle = "#fff";
      ctx.fill(path);
      if (name === "badge") {
        ctx.lineWidth = 2.2;
        ctx.stroke(new Path2D("M9 5.5v4M9 12.5v.1"));
      }
      this.sprites.set(name, sprite);
    }
    return sprite;
  }

  /** Значок рисуется один раз, дальше копируется: так тысячи маркеров стоят дёшево. */
  private sprite(kind: Kind, active: boolean): HTMLCanvasElement {
    const key = kind + active;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      const { shape, glyph, color } = KINDS[kind];
      const size = active ? ICON + 6 : ICON;
      const box = size + 6;
      sprite = document.createElement("canvas");
      sprite.width = sprite.height = Math.ceil(box * this.view.dpr);
      const ctx = sprite.getContext("2d")!;
      const k = (size / 24) * (sprite.width / box);
      ctx.translate(sprite.width / 2, sprite.height / 2);
      ctx.scale(k, k);
      ctx.translate(-12, -12);
      ctx.lineJoin = ctx.lineCap = "round";
      const path = new Path2D(shape);
      ctx.strokeStyle = active ? "#fff" : INK;
      ctx.lineWidth = 3.5;
      ctx.stroke(path);
      ctx.fillStyle = color;
      ctx.fill(path);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke(new Path2D(glyph));
      this.sprites.set(key, sprite);
    }
    return sprite;
  }
}
