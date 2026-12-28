// Дерево квестов: места узлов из базы, один canvas, рисуется только при движении и отметках.
import { iconUrl } from "../api";
import type { Camera } from "../tabs";
import { ICONS } from "./icons";
import { itemOf } from "./items.svelte";
import { countKey, type Progress, type Quest, type State } from "./book";
import { ABOUT_FONT, BADGE_FONT, FONT, HOW_FONT, type Item, type Labels, type Layout, layoutNode, NAME_FONT, OX, OY, PAD, PIC, type TreeData, type TreeNode, W, type Words, type Zone } from "./treeLayout";

/** Цвета образца */
const COLORS = ["#5c613b", "#a7a377", "#72839f", "#2b4f6c", "#594739", "#cbb888", "#9e6c4d", "#313538", "#75aac9", "#8e8e8e"];
const LIGHT = [1, 5, 8, 9];
const TRADER_COLORS: Record<string, number> = { prapor: 0, therapist: 1, skier: 2, peacekeeper: 3, mechanic: 4, ragman: 5, jaeger: 6, fence: 7, lightkeeper: 8 };
const traderColor = (id: string) => TRADER_COLORS[id] ?? 9;
const MIN = 0.015;
const MAX = 1.6;
const GREEN = "#0fa67c";
const NOW = "#ffd83a";
const RED = "#ef5b5b";

const center = (node: TreeNode) => node.x + OX + W / 2;
const BOOK = new Path2D("M108 62c-20-16-46-18-68-14v106c22-4 48-2 68 14 20-16 46-18 68-14V48c-22-4-48-2-68 14zv106");
const PEOPLE = new Path2D("M3.3 6a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0M10.3 6.5a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0M1 15c0-3.5 2-5 5-5s5 1.5 5 5zM12 15c0-2-.4-3.4-1.3-4.5 3.3-.8 6.3.6 6.3 4.5z");
const NO_K = [new Path2D("M6 4v10M12 4 7 9l5 5"), new Path2D("M2.5 15.5l13-13")];
const CHECK = new Path2D("M15 7.5A6.7 6.7 0 1 1 11 2.3M5.5 8l2.5 2.5L15 3.5");

const NEW_TAB = new Path2D(ICONS.tab);

export interface TreeView {
  book: { get: (id: string) => Quest };
  state: (id: string) => State;
  progress: Progress;
  words: (node: TreeNode) => Words;
  labels: Labels;
  traderName: (id: string) => string;
}

export class TreeEngine {
  /** aside: средняя кнопка или Ctrl, то есть в новой вкладке */
  onPress: (node: TreeNode, zone: Zone | null, aside: boolean) => void = () => {};
  onMenu: (node: TreeNode, x: number, y: number) => void = () => {};
  /** подсказка у значка: где она и о чём. null: спрятать */
  onTip: (tip: { node: TreeNode; zone: Zone; x: number; y: number; h: number } | null) => void = () => {};
  onMove: () => void = () => {};

  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private z = 0.05;
  private x = 0;
  private y = 0;
  private placed = false;
  private frame = 0;
  private flight = 0;
  private view: TreeView | null = null;
  private layouts = new Map<string, Layout>();
  private byId: Map<string, TreeNode>;
  private links: { path: Path2D; box: [number, number, number, number]; id: string; p: string }[] = [];
  private found: string | null = null;
  private route = new Set<string>();
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private pictures = new Map<string, HTMLImageElement>();
  private over = "";
  private observer: ResizeObserver;
  private listeners = new AbortController();
  private timer = 0;
  /** ширины слов не меняются, а мерить их дорого */
  private widths = new Map<string, number>();

  /** glass: окно поверх игры, за деревом она и видна */
  constructor(private canvas: HTMLCanvasElement, private data: TreeData, camera: Camera | null, private glass = false) {
    this.ctx = canvas.getContext("2d", { alpha: glass })!;
    this.byId = new Map(data.nodes.map((n) => [n.id, n]));
    const roots = new Map(data.roots);
    for (const node of data.nodes) {
      const root = roots.get(node.p);
      const parent = this.byId.get(node.p);
      const px = root !== undefined ? root + OX + W / 2 : center(parent!);
      const py = root !== undefined ? OY - 226 : parent!.y + OY + 100;
      const [cx, cy, bend] = [center(node), node.y + OY, node.r + OY - 45];
      this.links.push({ id: node.id, p: node.p, path: new Path2D(`M${px} ${py}V${bend}H${cx}V${cy}`), box: [Math.min(px, cx), py, Math.max(px, cx), cy] });
    }
    if (camera) this.setCamera(camera);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    const options = { signal: this.listeners.signal };
    canvas.addEventListener("wheel", (e) => this.wheel(e), { ...options, passive: false });
    canvas.addEventListener("pointerdown", (e) => this.down(e), options);
    canvas.addEventListener("pointermove", (e) => this.move(e), options);
    canvas.addEventListener("pointerup", (e) => this.up(e), options);
    canvas.addEventListener("pointercancel", () => (this.drag = null), options);
    canvas.addEventListener("pointerleave", () => this.hover(null, null), options);
    canvas.addEventListener("contextmenu", (e) => {
      const hit = this.hit(e.offsetX, e.offsetY);
      if (hit) e.preventDefault();
      if (hit) this.onMenu(hit.node, e.clientX, e.clientY);
    }, options);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.flight);
    clearTimeout(this.timer);
    this.observer.disconnect();
    this.listeners.abort();
    this.pictures.clear();
  }

  /** Новые отметки. texts: сменился язык, раскладку считаем заново */
  update(view: TreeView, texts: boolean) {
    this.view = view;
    if (texts) this.layouts.clear();
    this.invalidate();
  }
  /** Найденный поиском узел и весь путь к выбранному квесту */
  highlight(found: string | null, route: Set<string>) {
    this.found = found;
    this.route = route;
    this.invalidate();
  }

  private measure = (text: string, font: string) => {
    const key = `${font}|${text}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      this.ctx.font = font;
      this.widths.set(key, (width = this.ctx.measureText(text).width));
    }
    return width;
  };
  layoutOf(node: TreeNode): Layout {
    let layout = this.layouts.get(node.id);
    if (!layout) {
      const { words, labels, book } = this.view!;
      this.layouts.set(node.id, (layout = layoutNode(node, words(node), !!book.get(node.id).section, labels, this.measure)));
    }
    return layout;
  }

  // ---------- Камера ----------
  get camera(): Camera {
    return [this.x, this.y, this.z];
  }
  /** null: общий вид */
  setCamera(camera: Camera | null) {
    cancelAnimationFrame(this.flight);
    if (!camera) {
      this.placed = false;
      if (this.w) this.start();
      return this.invalidate();
    }
    const [x, y, z] = camera;
    [this.x, this.y, this.z] = [x, y, z];
    this.placed = true;
    this.invalidate();
  }
  /** Общий вид, как в образце */
  private start() {
    this.z = Math.max(0.05, Math.min(0.107, this.w / 15000));
    this.x = -(OX - 2300) * this.z + 10;
    this.y = 80 - (OY - 500) * this.z;
    this.placed = true;
  }
  private fly(wx: number, wy: number, z: number) {
    cancelAnimationFrame(this.flight);
    const from = this.camera;
    const to: Camera = [this.w / 2 - wx * z, this.h / 2 - wy * z, z];
    const began = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, now - began) / 350);
      const s = 1 - (1 - k) ** 3;
      [this.x, this.y, this.z] = from.map((v, i) => v + (to[i] - v) * s) as Camera;
      if (k < 1) this.flight = requestAnimationFrame(step);
      this.changed();
    };
    this.flight = requestAnimationFrame(step);
  }
  toTrader(id: string) {
    const root = this.data.roots.find(([trader]) => trader === id);
    if (root) this.fly(root[1] + OX + W / 2, OY + (this.h * 0.5) / 0.45 - 560, 0.45);
  }
  toNode(id: string) {
    const node = this.byId.get(id);
    if (node && this.view) {
      const z = Math.max(0.6, Math.min(1, this.z));
      // Высокий узел показываем с начала, а не с середины
      const half = Math.min(this.layoutOf(node).h / 2, this.h / 2 / z - 90 / z);
      this.fly(center(node), node.y + OY + half, z);
    }
  }
  private zoom(factor: number, mx: number, my: number) {
    const z = Math.max(MIN, Math.min(MAX, this.z * factor));
    this.x = mx - ((mx - this.x) * z) / this.z;
    this.y = my - ((my - this.y) * z) / this.z;
    this.z = z;
    this.changed();
  }
  zoomBy(factor: number) {
    cancelAnimationFrame(this.flight);
    this.zoom(factor, this.w / 2, this.h / 2);
  }
  private changed() {
    this.onMove();
    this.onTip(null);
    this.over = "";
    this.invalidate();
  }

  // ---------- Мышь ----------
  private wheel(e: WheelEvent) {
    e.preventDefault();
    cancelAnimationFrame(this.flight);
    const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    this.zoom(Math.exp(-Math.max(-240, Math.min(240, d)) * 0.0016), e.offsetX, e.offsetY);
  }
  private down(e: PointerEvent) {
    if (e.button > 1) return;
    cancelAnimationFrame(this.flight);
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = { x: e.offsetX, y: e.offsetY, moved: false };
  }
  private move(e: PointerEvent) {
    const { offsetX: x, offsetY: y } = e;
    if (!this.drag) {
      const hit = this.hit(x, y);
      this.hover(hit?.node ?? null, hit?.zone ?? null);
      return;
    }
    const [dx, dy] = [x - this.drag.x, y - this.drag.y];
    if (!this.drag.moved && Math.hypot(dx, dy) < 5) return;
    this.drag = { x, y, moved: true };
    this.canvas.style.cursor = "grabbing";
    this.x += dx;
    this.y += dy;
    this.changed();
  }
  private up(e: PointerEvent) {
    const click = this.drag && !this.drag.moved && e.button <= 1;
    this.drag = null;
    this.canvas.style.cursor = "";
    if (!click) return;
    const hit = this.hit(e.offsetX, e.offsetY);
    if (hit) this.onPress(hit.node, hit.zone, e.button === 1 || e.ctrlKey);
  }
  private hover(node: TreeNode | null, zone: Zone | null) {
    const key = node && zone ? `${node.id}|${zone.part}|${zone.x}|${zone.y}` : "";
    this.canvas.style.cursor = node && zone?.part !== "tip" ? "pointer" : "";
    if (key === this.over) return;
    this.over = key;
    const tip = node && zone && (zone.part === "tip" || zone.part === "item" || zone.part === "tab");
    this.onTip(tip ? { node, zone, x: (node.x + OX + zone.x + zone.w / 2) * this.z + this.x, y: (node.y + OY + zone.y) * this.z + this.y, h: zone.h * this.z } : null);
  }
  private hit(px: number, py: number): { node: TreeNode; zone: Zone | null } | null {
    if (!this.view) return null;
    const x = (px - this.x) / this.z - OX;
    const y = (py - this.y) / this.z - OY;
    for (const node of this.data.nodes) {
      if (x < node.x || x > node.x + W || y < node.y) continue;
      const layout = this.layoutOf(node);
      if (y > node.y + layout.h) continue;
      // Издалека мелкие кнопки не видны, значит, и нажать их нельзя
      const zone = this.z < DETAIL ? null : layout.zones.find((v) => x >= node.x + v.x && x <= node.x + v.x + v.w && y >= node.y + v.y && y <= node.y + v.y + v.h);
      return { node, zone: zone ?? null };
    }
    return null;
  }

  // ---------- Рисование ----------
  invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.render());
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.dpr = window.devicePixelRatio || 1;
    [this.w, this.h] = [w, h];
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    if (!this.placed) this.start();
    cancelAnimationFrame(this.frame);
    this.render();
  }

  private picture(name: string): HTMLImageElement | null {
    let img = this.pictures.get(name);
    if (!img) {
      img = new Image();
      img.decoding = "async";
      img.onload = () => this.invalidate();
      img.src = iconUrl(name);
      this.pictures.set(name, img);
      if (this.pictures.size > MOST_PICTURES) this.pictures.delete(this.pictures.keys().next().value!);
    } else {
      // Недавние в конце: первыми забываем те, что давно не нужны
      this.pictures.delete(name);
      this.pictures.set(name, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }

  private render() {
    this.frame = 0;
    const { ctx, view, z } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // Поверх игры фон даёт сама страница, такой же, как у панелей
    if (this.glass) ctx.clearRect(0, 0, this.w, this.h);
    else {
      ctx.fillStyle = "#1c1c1c";
      ctx.fillRect(0, 0, this.w, this.h);
    }
    if (!view) return;
    ctx.setTransform(this.dpr * z, 0, 0, this.dpr * z, this.dpr * this.x, this.dpr * this.y);
    const [x0, y0, x1, y1] = [-this.x / z, -this.y / z, (this.w - this.x) / z, (this.h - this.y) / z];
    const seen = (a: number, b: number, c: number, d: number) => c > x0 && a < x1 && d > y0 && b < y1;

    // Связи: обычные, пройденные, потом путь к выбранному поверх всех
    ctx.lineJoin = "round";
    const lines = [0, 1, 2].map(() => new Path2D());
    for (const link of this.links) {
      if (!seen(link.box[0] - 5, link.box[1], link.box[2] + 5, link.box[3])) continue;
      lines[this.route.has(link.id) && (this.route.has(link.p) || !this.byId.has(link.p)) ? 2 : view.state(link.id) === "done" ? 1 : 0].addPath(link.path);
    }
    lines.forEach((path, i) => {
      ctx.strokeStyle = ["#cec7a6", GREEN, "#ffb95c"][i];
      // Издалека тонкая линия исчезает, поэтому не тоньше пикселя
      ctx.lineWidth = Math.max(i === 2 ? 7 : 2.5, (i === 2 ? 2 : 0.8) / z);
      ctx.stroke(path);
    });

    ctx.textBaseline = "alphabetic";
    for (const [trader, x] of this.data.roots) if (seen(x + OX, OY - 500, x + OX + W, OY - 226)) this.drawTrader(trader, x + OX, OY - 500);
    for (const node of this.data.nodes) {
      const [x, y] = [node.x + OX, node.y + OY];
      if (x + W + 12 < x0 || x - 12 > x1 || y - 12 > y1 || y + 900 < y0) continue;
      const layout = this.layoutOf(node);
      if (y + layout.h + 12 > y0) this.drawNode(node, layout, x, y);
    }
  }

  private drawTrader(trader: string, x: number, y: number) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.roundRect(0, 0, W, 274, 6);
    ctx.clip();
    ctx.fillStyle = COLORS[traderColor(trader)];
    ctx.fillRect(0, 0, W, 274);
    if (trader === "story") {
      ctx.translate(67, 0);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 9;
      ctx.stroke(BOOK);
      ctx.translate(-67, 0);
    } else {
      const img = this.picture(`trader-${trader}`);
      if (img) ctx.drawImage(img, 67, 0, 216, 216);
    }
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.fillRect(0, 216, W, 58);
    ctx.font = `700 30px ${FONT}`;
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.fillText(this.view!.traderName(trader), W / 2, 256);
    ctx.textAlign = "left";
    ctx.restore();
  }

  private drawNode(node: TreeNode, layout: Layout, x: number, y: number) {
    const { ctx, z } = this;
    const { progress, labels, state: stateOf, book } = this.view!;
    const quest = book.get(node.id);
    const state = stateOf(node.id);
    const light = LIGHT.includes(node.c);
    const middle = node.c === 2 || node.c === 6;
    ctx.save();
    ctx.translate(x, y);
    const border = state === "done" ? GREEN : state === "active" ? NOW : state === "failed" ? RED : null;
    if (border) {
      const wide = Math.max(4, 1.5 / z);
      ctx.fillStyle = border;
      ctx.beginPath();
      ctx.roundRect(-wide, -wide, W + 2 * wide, layout.h + 2 * wide, 6 + wide);
      ctx.fill();
    }
    ctx.fillStyle = COLORS[node.c];
    ctx.beginPath();
    ctx.roundRect(0, 0, W, layout.h, 6);
    ctx.fill();
    for (const [on, color, gap] of [[this.route.has(node.id), "#ffb95c", 9], [this.found === node.id, GREEN, 15]] as const) {
      if (!on) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(4, 1.5 / z);
      ctx.beginPath();
      ctx.roundRect(-gap, -gap, W + 2 * gap, layout.h + 2 * gap, 12);
      ctx.stroke();
    }
    if (z < NAMES) return ctx.restore();

    const ink = light ? "#1b1b1b" : "#fff";
    const faded = state === "done" || state === "failed" ? 0.5 : 1;
    ctx.globalAlpha = faded;
    ctx.fillStyle = ink;
    ctx.font = NAME_FONT;
    layout.name.forEach((line, i) => ctx.fillText(line, PAD, PAD + 35 + i * 24 + 19));
    if (z < DETAIL) return ctx.restore();

    ctx.font = ABOUT_FONT;
    layout.about.forEach((line, i) => ctx.fillText(line, PAD, layout.aboutY + i * 18 + 14.5));
    if (!quest.section) {
      ctx.font = HOW_FONT;
      ctx.fillStyle = light ? "#1b1b1b" : middle ? "#fff" : "#ffb95c";
      ctx.fillText(labels.how, PAD, PAD + 17);
      ctx.fillRect(PAD, PAD + 19.5, this.measure(labels.how, HOW_FONT), 1.2);
    }
    for (const zone of layout.zones) if (zone.part === "tab") {
      ctx.save();
      ctx.translate(zone.x + 4, zone.y + 4);
      ctx.scale(0.9, 0.9);
      ctx.strokeStyle = ink;
      ctx.globalAlpha = faded * 0.65;
      ctx.lineWidth = 1.7;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.stroke(NEW_TAB);
      ctx.restore();
    }
    for (const badge of layout.badges) this.drawBadge(badge);
    layout.items.forEach((item, i) => this.drawItem(item, progress.counts[countKey(quest, i)] ?? 0));
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    for (const zone of layout.zones) {
      if (zone.part !== "active" && zone.part !== "done") continue;
      const on = state === zone.part;
      ctx.fillStyle = on ? (zone.part === "done" ? "#0b8a66" : NOW) : "#424242";
      ctx.beginPath();
      ctx.roundRect(zone.x, zone.y, zone.w, zone.h, 3);
      ctx.fill();
      ctx.fillStyle = on && zone.part === "active" ? "#1b1804" : "#fff";
      ctx.font = `700 ${zone.part === "active" ? 17 : 20}px ${FONT}`;
      ctx.fillText(zone.part === "active" ? labels.active : labels.done, zone.x + zone.w / 2, zone.y + 25);
    }
    ctx.restore();
  }

  private drawBadge({ x, w, kind, text }: Layout["badges"][number]) {
    const { ctx } = this;
    ctx.fillStyle = kind === "need" ? RED : "#1a1a1a";
    ctx.beginPath();
    ctx.roundRect(x, PAD, w, 30, 5);
    ctx.fill();
    ctx.fillStyle = "#fff";
    if (kind === "need" || kind === "level") {
      ctx.font = BADGE_FONT;
      ctx.textAlign = "center";
      ctx.fillText(kind === "need" ? "!" : text!, x + w / 2, PAD + 21);
      ctx.textAlign = "left";
      return;
    }
    ctx.save();
    ctx.translate(x + 6, PAD + 6);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    if (kind === "group") {
      ctx.fillStyle = "#cfcfcf";
      ctx.fill(PEOPLE);
    } else {
      ctx.strokeStyle = "#cfcfcf";
      ctx.stroke(NO_K[0]);
      ctx.strokeStyle = RED;
      ctx.stroke(NO_K[1]);
    }
    ctx.restore();
  }

  private drawItem({ need: [id, short, n, mark], x, y, w }: Item, have: number) {
    const { ctx } = this;
    const px = x + (w - PIC) / 2;
    ctx.fillStyle = "#22272b";
    ctx.fillRect(px, y, PIC, PIC);
    // У новых предметов значка ещё нет
    const img = itemOf(id)?.icon ? this.picture(id) : null;
    if (img) {
      const k = Math.min(PIC / img.naturalWidth, PIC / img.naturalHeight);
      const [iw, ih] = [img.naturalWidth * k, img.naturalHeight * k];
      ctx.drawImage(img, px + (PIC - iw) / 2, y + (PIC - ih) / 2, iw, ih);
    }
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, y + 0.5, PIC - 1, PIC - 1);
    ctx.font = `600 13px ${FONT}`;
    const label = this.fit(short, PIC - 4);
    ctx.textAlign = "right";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#000c";
    ctx.strokeText(label, px + PIC - 2, y + 13);
    ctx.fillStyle = "#e6e6e6";
    ctx.fillText(label, px + PIC - 2, y + 13);
    if (mark) {
      ctx.save();
      ctx.translate(px + PIC - 24, y + PIC - 24);
      ctx.lineCap = "round";
      ctx.strokeStyle = "#000c";
      ctx.lineWidth = 4;
      ctx.stroke(CHECK);
      ctx.strokeStyle = mark === "G" ? "#4fd08a" : "#fff";
      ctx.lineWidth = 1.7;
      ctx.stroke(CHECK);
      ctx.restore();
    }
    if (n > 1) {
      const top = y + PIC + 4;
      const box = (bx: number, bw: number, color: string, text: string, size: number, dy: number) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(bx, top, bw, 26, 4);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = `${size > 14 ? 700 : 600} ${size}px ${FONT}`;
        ctx.textAlign = "center";
        ctx.fillText(text, bx + bw / 2, top + dy);
      };
      box(x, w - 56, "#1a1a1a", `${have} / ${n}`, 14, 18);
      box(x + w - 52, 24, "#0b8a66", "+", 19, 19.5);
      box(x + w - 24, 24, "#d94a4a", "−", 19, 19.5);
    }
    ctx.textAlign = "left";
  }
  private fit(text: string, width: number) {
    const font = `600 13px ${FONT}`;
    if (this.measure(text, font) <= width) return text;
    let cut = text;
    while (cut && this.measure(`${cut}…`, font) > width) cut = cut.slice(0, -1);
    return `${cut}…`;
  }
}

/** С такого приближения видны названия, а с такого всё остальное */
const NAMES = 0.13;
const DETAIL = 0.3;
const MOST_PICTURES = 240;
