// Подложки карты: SVG или тайлы. Обе умеют нарисовать себя в canvas для текущей камеры.
import { getSvg, type Images, tileUrl } from "./api";
import type { MapConfig } from "./config";
import { fitInside, projectBounds, type Rect } from "./geo";

/** Экранная точка = точка плоскости * s + (x, y). Единицы: CSS-пиксели. */
export interface Camera {
  s: number;
  x: number;
  y: number;
}

export interface Viewport {
  w: number;
  h: number;
  dpr: number;
}

export interface BaseLayer {
  rect: Rect;
  /** moving: камера ещё движется, можно рисовать из заготовки */
  draw(ctx: CanvasRenderingContext2D, camera: Camera, view: Viewport, moving: boolean): void;
  /** показать нечего: рисунок лежит в пакете карт, а его нет */
  readonly blank: boolean;
  destroy(): void;
}

/** Непрозрачность основного этажа, когда выбран другой */
const DIMMED = 0.2;
type Floor = number | null;

/**
 * Рисунок одной карты со всеми этажами. Этажи готовятся заранее, поэтому переключаются сразу.
 * Заготовка и грубая копия одни на всех: в памяти лежит только то, что на экране.
 */
export class MapBase implements BaseLayer {
  rect: Rect;
  floor: Floor = null;
  private vector: SvgFloors | null = null;
  private tiles = new Map<Floor, TileLayer | null>();
  private idle = 0;
  private dead = false;

  constructor(
    private map: MapConfig,
    private pack: Images["pack"],
    private onChange: () => void,
  ) {
    this.rect = projectBounds(map, map.bounds);
  }

  async load(floor: Floor): Promise<this> {
    if (this.map.svgFile) {
      this.vector = new SvgFloors(this.map, new TextDecoder().decode(await getSvg(this.map.svgFile)));
      this.rect = this.vector.rect;
      await this.vector.prepare(null);
    }
    await this.prepare(floor);
    this.show(floor);
    return this;
  }

  /** Рисунок этажа уже готов, показать можно в этом же кадре */
  ready(floor: Floor) {
    return this.vector?.ready(floor) ?? true;
  }
  async prepare(floor: Floor) {
    await this.vector?.prepare(floor);
  }
  show(floor: Floor) {
    if (this.floor !== floor && this.floor !== null) this.tiles.get(this.floor)?.rest();
    this.floor = floor;
  }

  /** Готовит остальные этажи по одному, пока программе нечего делать. Ближние первыми */
  prepareRest(order: Floor[]) {
    cancelIdleCallback(this.idle);
    const at = order.indexOf(this.floor);
    const queue = order.filter((f) => f !== this.floor).sort((a, b) => Math.abs(order.indexOf(a) - at) - Math.abs(order.indexOf(b) - at));
    const next = () => {
      const floor = queue.shift();
      if (floor === undefined || this.dead) return;
      this.idle = requestIdleCallback(async () => {
        await this.prepare(floor).catch(() => {});
        this.layer(floor)?.warm();
        next();
      });
    };
    next();
  }

  /** Тайлы этажа. null: этаж нарисован в SVG или рисунка нет */
  private layer(floor: Floor): TileLayer | null {
    if (floor === null ? this.map.svgFile : !this.map.floors[floor].tiles) return null;
    let layer = this.tiles.get(floor);
    if (layer === undefined) {
      const name = floor === null ? null : this.map.floors[floor].name;
      const packed = this.pack?.layers.find((l) => l.map === this.map.id && l.floor === name);
      layer = packed ? new TileLayer(this.map, floor, packed.max, () => !this.dead && this.onChange()) : null;
      this.tiles.set(floor, layer);
    }
    return layer;
  }

  get blank() {
    const { floor, map } = this;
    if (floor === null ? map.svgFile : !map.floors[floor].tiles) return false;
    return this.layer(floor)?.blank ?? true;
  }

  draw(ctx: CanvasRenderingContext2D, camera: Camera, view: Viewport, moving: boolean) {
    this.vector?.draw(ctx, camera, view, moving, this.floor);
    if (!this.vector) {
      // Под этажом из тайлов виден приглушённый основной, как у слоёв SVG
      ctx.globalAlpha = this.floor === null ? 1 : DIMMED;
      this.layer(null)?.draw(ctx, camera, view);
      ctx.globalAlpha = 1;
    }
    if (this.floor !== null) this.layer(this.floor)?.draw(ctx, camera, view);
  }

  destroy() {
    this.dead = true;
    cancelIdleCallback(this.idle);
    this.vector?.destroy();
    for (const layer of this.tiles.values()) layer?.destroy();
  }
}

/** Оставляет в рисунке только слой одного этажа */
function onlyLayer(svg: Element, layer: string) {
  for (const group of [...svg.children]) {
    if (group.nodeName !== "g" || !group.id) continue;
    if (group.id !== layer && group.getAttribute("data-keep-with-group") !== layer) group.remove();
  }
}

/** Запас вокруг окна в заготовке, чтобы при перетаскивании не перерисовывать SVG каждый кадр. */
const MARGIN = 0.25;
const OVERVIEW_PX = 1024;

/** Этажи одного SVG: каждый слой отдельной картинкой, на экран они ложатся через общую заготовку */
class SvgFloors {
  rect: Rect;
  private doc: Document;
  private images = new Map<string, HTMLImageElement>();
  private waiting = new Map<string, Promise<void>>();
  private snapshot = document.createElement("canvas");
  /** камера, для которой нарисована заготовка (в координатах самой заготовки) */
  private snapCamera: Camera | null = null;
  private snapFor = "";
  private overview = document.createElement("canvas");
  private overviewFor = "";

  constructor(
    private map: MapConfig,
    text: string,
  ) {
    this.doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const svg = this.doc.documentElement;
    const [, , width, height] = svg.getAttribute("viewBox")!.split(/[\s,]+/).map(Number);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    this.rect = fitInside(projectBounds(map, map.svgBounds ?? map.bounds), width, height);
  }

  private name = (floor: Floor) => (floor === null ? this.map.svgLayer : this.map.floors[floor].svgLayer);

  ready(floor: Floor) {
    const name = this.name(floor);
    return !name || this.images.has(name);
  }
  prepare(floor: Floor): Promise<void> {
    const name = this.name(floor);
    if (!name || this.images.has(name)) return Promise.resolve();
    let loading = this.waiting.get(name);
    if (!loading) this.waiting.set(name, (loading = this.load(name).finally(() => this.waiting.delete(name))));
    return loading;
  }
  private async load(name: string) {
    const svg = this.doc.documentElement.cloneNode(true) as Element;
    onlyLayer(svg, name);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
    const image = new Image();
    image.src = url;
    await image.decode().finally(() => URL.revokeObjectURL(url));
    this.images.set(name, image);
  }

  private paint(ctx: CanvasRenderingContext2D, floor: Floor, x: number, y: number, w: number, h: number) {
    const [base, over] = [this.images.get(this.map.svgLayer!), floor === null ? undefined : this.images.get(this.name(floor) ?? "")];
    ctx.globalAlpha = floor === null ? 1 : DIMMED;
    if (base) ctx.drawImage(base, x, y, w, h);
    ctx.globalAlpha = 1;
    if (over) ctx.drawImage(over, x, y, w, h);
  }

  draw(ctx: CanvasRenderingContext2D, camera: Camera, view: Viewport, moving: boolean, floor: Floor) {
    const { rect } = this;
    const mx = Math.round(view.w * MARGIN);
    const my = Math.round(view.h * MARGIN);
    const snapFor = `${view.w}x${view.h}x${view.dpr}/${floor}`;
    const snap = this.snapCamera;
    const zoomed = !snap || snap.s !== camera.s;
    const uncovered = !!snap && (Math.abs(camera.x + mx - snap.x) > mx || Math.abs(camera.y + my - snap.y) > my);

    if (this.snapFor !== snapFor || (zoomed && !moving) || (!zoomed && uncovered)) {
      this.snapshot.width = Math.round((view.w + 2 * mx) * view.dpr);
      this.snapshot.height = Math.round((view.h + 2 * my) * view.dpr);
      const sctx = this.snapshot.getContext("2d")!;
      sctx.scale(view.dpr, view.dpr);
      const c = { s: camera.s, x: camera.x + mx, y: camera.y + my };
      this.paint(sctx, floor, rect.x * c.s + c.x, rect.y * c.s + c.y, rect.w * c.s, rect.h * c.s);
      this.snapCamera = c;
      this.snapFor = snapFor;
    }

    const from = this.snapCamera!;
    const k = camera.s / from.s;
    if (k !== 1) {
      // Во время зума за краем заготовки видна грубая копия всей карты
      const { s, x, y } = camera;
      ctx.drawImage(this.rough(floor), rect.x * s + x, rect.y * s + y, rect.w * s, rect.h * s);
    }
    ctx.drawImage(
      this.snapshot,
      camera.x - from.x * k,
      camera.y - from.y * k,
      (this.snapshot.width / view.dpr) * k,
      (this.snapshot.height / view.dpr) * k,
    );
  }

  private rough(floor: Floor) {
    if (this.overviewFor !== `/${floor}`) {
      const k = OVERVIEW_PX / Math.max(this.rect.w, this.rect.h);
      this.overview.width = Math.round(this.rect.w * k);
      this.overview.height = Math.round(this.rect.h * k);
      this.paint(this.overview.getContext("2d")!, floor, 0, 0, this.overview.width, this.overview.height);
      this.overviewFor = `/${floor}`;
    }
    return this.overview;
  }

  destroy() {
    this.images.clear();
    this.snapshot.width = this.overview.width = 0;
  }
}

const MAX_TILES = 160;
const MAX_PARALLEL = 8;

interface TileEntry {
  image: HTMLImageElement | null;
  state: "loading" | "ready" | "missing";
  dropped?: boolean;
}

class TileLayer {
  rect: Rect;
  private tiles = new Map<string, TileEntry>();
  private loading = 0;
  private seen = false;
  private failed = false;
  private dead = false;
  private size: number;

  constructor(
    private map: MapConfig,
    private floor: number | null,
    /** самый крупный масштаб в пакете карт */
    private max: number,
    private onChange: () => void,
  ) {
    this.rect = projectBounds(map, map.bounds);
    this.size = map.tileSize;
  }

  get blank() {
    return !this.seen && this.failed;
  }

  draw(ctx: CanvasRenderingContext2D, camera: Camera, view: Viewport) {
    const { minZoom } = this.map;
    const maxZoom = Math.min(this.map.maxZoom, this.max);
    const ideal = Math.ceil(Math.log2(camera.s * view.dpr) - 0.25);
    const zoom = Math.min(maxZoom, Math.max(minZoom, ideal));
    // Снизу вверх: пока чёткие тайлы грузятся, под ними видны грубые
    for (let z = minZoom; z <= zoom; z++) {
      const step = this.size / 2 ** z;
      const { x: rx, y: ry, w, h } = this.rect;
      const left = Math.max(rx, -camera.x / camera.s);
      const top = Math.max(ry, -camera.y / camera.s);
      const right = Math.min(rx + w, (view.w - camera.x) / camera.s);
      const bottom = Math.min(ry + h, (view.h - camera.y) / camera.s);
      for (let ty = Math.floor(top / step); ty * step < bottom; ty++) {
        for (let tx = Math.floor(left / step); tx * step < right; tx++) {
          // Грузим только самый грубый и нужный уровень, промежуточные берём, если уже есть
          const image = this.get(z, tx, ty, z === zoom || z === minZoom);
          if (!image) continue;
          // Округление по сетке экрана убирает швы между тайлами
          const x0 = Math.round((tx * step * camera.s + camera.x) * view.dpr) / view.dpr;
          const y0 = Math.round((ty * step * camera.s + camera.y) * view.dpr) / view.dpr;
          const x1 = Math.round(((tx + 1) * step * camera.s + camera.x) * view.dpr) / view.dpr;
          const y1 = Math.round(((ty + 1) * step * camera.s + camera.y) * view.dpr) / view.dpr;
          ctx.drawImage(image, x0, y0, x1 - x0, y1 - y0);
        }
      }
    }
  }

  /** Самый грубый уровень: с ним этаж появляется сразу, чёткий догрузится */
  warm() {
    const step = this.size / 2 ** this.map.minZoom;
    const { x, y, w, h } = this.rect;
    for (let ty = Math.floor(y / step); ty * step < y + h; ty++) {
      for (let tx = Math.floor(x / step); tx * step < x + w; tx++) this.get(this.map.minZoom, tx, ty, true);
    }
  }

  /** Этаж скрыт: чёткие тайлы не нужны, начатые загрузки отменяем */
  rest() {
    for (const [key, entry] of this.tiles) {
      if (Number(key.split("/")[0]) <= this.map.minZoom) continue;
      this.tiles.delete(key);
      if (entry.state !== "loading") continue;
      entry.dropped = true;
      this.loading--;
      entry.image!.src = "";
    }
  }

  private get(z: number, x: number, y: number, load: boolean): HTMLImageElement | null {
    if (x < 0 || y < 0) return null;
    const key = `${z}/${x}/${y}`;
    const entry = this.tiles.get(key);
    if (entry) {
      // Map хранит порядок вставки, поэтому свежие тайлы переносим в конец
      this.tiles.delete(key);
      this.tiles.set(key, entry);
      return entry.state === "ready" ? entry.image : null;
    }
    if (load && this.loading < MAX_PARALLEL) this.load(key, z, x, y);
    return null;
  }

  private load(key: string, z: number, x: number, y: number) {
    const image = new Image();
    const entry: TileEntry = { image, state: "loading" };
    this.tiles.set(key, entry);
    this.loading++;
    const done = (state: "ready" | "missing") => {
      if (entry.dropped) return;
      this.loading--;
      entry.state = state;
      if (state === "ready") {
        // Точкой 1×1 программа отвечает там, где у карты ничего не нарисовано
        if (image.naturalWidth > 1) this.seen = true;
        else entry.image = null;
      } else {
        this.failed = true;
        entry.image = null;
      }
      for (const old of this.tiles.keys()) {
        if (this.tiles.size <= MAX_TILES) break;
        this.tiles.delete(old);
      }
      if (!this.dead) this.onChange();
    };
    image.src = tileUrl(this.map.id, this.floor, z, x, y);
    image.decode().then(
      () => done("ready"),
      () => done("missing"),
    );
  }

  destroy() {
    this.dead = true;
    this.tiles.clear();
  }
}
