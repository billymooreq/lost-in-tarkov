<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { getMap, type MapData, report, reportDrawn } from "./api";
  import { apart, app, inNewTab, live, raid, settings, touch } from "./app.svelte";
  import { MapBase } from "./base";
  import { mapOfVariant } from "./config";
  import { MapEngine, type Marker } from "./engine";
  import { getAll, loadLegend, nameOf, pictureOf, placesOf, type Spot as KindSpot } from "./marks.svelte";
  import { Twins } from "./twins";
  import { type Elsewhere, type FloorId, floorFor, floorName, floorOrder, floorsOf, isKnownFloor, levelOf, type Zone } from "./floors";
  import { project, type Point } from "./geo";
  import { pick, t } from "./i18n.svelte";
  import { menu } from "./contextmenu.svelte";
  import { images, packedShot } from "./images.svelte";
  import { KIND_ORDER, type Kind } from "./kinds";
  import { floorForPlace, perMeter, placeFloors, placeMarker, placeStorey, pointOf, workByFloor } from "./places";
  import { type Place, type Quest, type SpotGroup, spotsOf, stateOf, withoutSpot } from "./quests/book";
  import Icon from "./quests/Icon.svelte";
  import { type ItemPoint, layerPlace, type LayerPoint } from "./quests/finds";
  import { itemPoints, pointsOf } from "./quests/items.svelte";
  import PointCard from "./quests/PointCard.svelte";
  import { store } from "./quests/progress.svelte";
  import SpotCard from "./quests/SpotCard.svelte";
  import { viewer } from "./lightbox.svelte";
  import Card from "./Card.svelte";
  import Floors from "./Floors.svelte";
  import Panel from "./Panel.svelte";
  import PlaceCard from "./PlaceCard.svelte";
  import MapName from "./raid/MapName.svelte";

  let { onfullscreen }: { onfullscreen: () => void } = $props();

  let data = $state.raw<MapData | null>(null);
  /** вариант карты, которому принадлежит data */
  let dataFor = $state("");
  let selectedId = $state<string | null>(null);
  let anchor = $state.raw<Point | null>(null);
  let baseError = $state(false);
  /** рисунок лежит в пакете карт, а пакета нет */
  let baseBlank = $state(false);
  let floor = $state<FloorId>(null);
  let floorsWidth = $state(0);
  /** шаг условия, место которого показано на карте */
  let shownStep = $state<number | null>(null);

  let canvas: HTMLCanvasElement;
  let engine: MapEngine | undefined;

  // Сохранённой карты в новых данных может не быть
  const map = $derived(app.catalog.find((m) => m.id === app.map) ?? app.catalog[0]);
  const mapId = $derived(map.id);
  const config = $derived(map.config);
  const variant = $derived(
    (map.variants.find((v) => v.id === settings.variants[map.id]) ?? map.variants[0]).id,
  );
  /** Меняется, только когда подложку действительно надо загрузить заново */
  const baseKey = $derived(JSON.stringify(config));

  // В новых данных этажей может стать меньше
  const floorId = $derived(floor !== null && config?.floors[floor] ? floor : null);
  /** Этаж под курсором в списке этажей или этаж точки под курсором: показываем его, но выбранным он не становится */
  let peek = $state.raw<{ floor: FloorId; marker?: boolean } | null>(null);
  const viewFloor = $derived(peek ? peek.floor : floorId);
  function pin(id: FloorId) {
    floor = id;
    peek = null;
  }

  const markers = $derived.by<Marker[]>(() => {
    if (!data || dataFor !== variant || !config) return [];
    const place = (p: Zone & { outline: [number, number][]; note: { steps: unknown[] } | null; error?: number | null }) => ({
      at: project(config, p.pos[0], p.pos[2]),
      outline: p.outline.map(([x, z]) => project(config, x, z)),
      badge: !!p.note?.steps.length,
      level: levelOf(p, config, viewFloor),
      radius: p.error ? p.error * perMeter(config) : undefined,
    });
    return [
      ...data.extracts.map((e) => ({ id: e.id, kind: e.kind, name: pick(e.name), ...place(e) })),
      ...data.transits.map((tr) => ({
        id: `transit-${tr.id}`,
        kind: "transit" as const,
        name: pick(tr.name),
        ...place(tr),
      })),
    ];
  });
  /** Нагрузочная проверка в режиме разработки: localStorage.stress = число маркеров */
  function stress(): Marker[] {
    const count = import.meta.env.DEV ? Number(localStorage.getItem("stress") ?? 0) : 0;
    if (!count || !config) return [];
    const [[x0, z0], [x1, z1]] = config.bounds;
    return Array.from({ length: count }, (_, i) => ({
      id: `stress-${i}`,
      kind: KIND_ORDER[i % KIND_ORDER.length],
      name: "",
      at: project(config, x0 + (x1 - x0) * Math.random(), z0 + (z1 - z0) * Math.random()),
      outline: [],
    }));
  }
  const counts = $derived.by(() => {
    const kinds: Kind[] =
      data && dataFor === variant
        ? [...data.extracts.map((e) => e.kind), ...data.transits.map(() => "transit" as const)]
        : [];
    return KIND_ORDER.map((kind) => ({ kind, count: kinds.filter((k) => k === kind).length }));
  });

  // ---------- Квесты на карте ----------
  /** Квест, который попросили показать, виден, даже если его группа выключена */
  const wanted = $derived(app.request?.map === mapId ? app.request : null);
  const wantedQuest = $derived((wanted?.quest && store.book?.byId.get(wanted.quest)) || null);
  const spots = $derived.by(() => {
    if (!store.book || !config) return [];
    const groups: SpotGroup[] = ["active", ...(settings.spots.open ? (["open"] as const) : []), ...(settings.spots.other ? (["other"] as const) : [])];
    const also = wantedQuest && banner ? { quest: wantedQuest, places: banner.places } : undefined;
    return spotsOf(store.book, store.progress, mapId, groups, { floor: (p) => placeFloors(config, p).join(), all: (q) => settings.allStages.includes(q.id), also });
  });
  const spotMarkers = $derived(
    spots.map((s) => {
      const [first, ...rest] = s.tasks;
      const others = new Set(rest.map((r) => r.quest).filter((q) => q !== first.quest)).size;
      const name = pick(first.quest) + (others ? ` +${others}` : "");
      return { ...placeMarker(config!, s.place, viewFloor, s.id, s.group, name), quiet: s.group !== "active" };
    }),
  );
  const here = $derived(store.work?.maps.get(mapId) ?? []);
  /** Что сделать на этой карте, но точного места нет */
  const noSpot = $derived(
    here.map((quest) => ({ quest, goals: withoutSpot(store.progress, quest, mapId) })).filter((x) => x.goals.length),
  );
  const floorWork = $derived(config ? new Map([...workByFloor(config, store.progress, here)].map(([id, quests]) => [id, quests.map(pick)])) : new Map<FloorId, string[]>());
  const spot = $derived(spots.find((s) => s.id === selectedId) ?? null);

  /** Точки квеста, который попросили показать */
  const askedSpots = $derived(spots.filter((s) => s.tasks.some((task) => task.quest === wantedQuest)));
  /** Точка на карте рядом с местом из ссылки: она уточнена по данным игры, поэтому прицел встаёт на неё, а не на пару метров мимо */
  const spotAt = (place: Place) =>
    askedSpots
      .map(({ place: at }) => ({ at, far: Math.hypot(at.p[0] - place.p[0], at.p[2] - place.p[2]), up: Math.abs((at.p[1] ?? 0) - (place.p[1] ?? at.p[1] ?? 0)) }))
      .filter((x) => x.far < 3 && (x.up < 3 || x.at.p[1] === null))
      .sort((a, b) => a.far - b.far)[0]?.at;
  /** Временный слой по ссылке: где появляются Дикие, босс, контейнеры */
  let layer = $state.raw<{ for: typeof app.request; points: LayerPoint[] }>({ for: null, points: [] });
  $effect(() => {
    const asked = wanted;
    if (!asked?.layer) return;
    void pointsOf(asked.map, asked.layer).then((points) => {
      if (app.request !== asked) return;
      layer = { for: asked, points };
      reveal();
    });
  });
  /** Точки слоя. Ящики стоят на тех же местах, что и в списке видов: это одна и та же метка */
  const boxes = $derived.by(() => {
    const [asked, all] = [wanted, twins];
    if (!asked || layer.for !== asked || !all) return [];
    return layer.points.map((p, i) => {
      const twin = asked.layer?.startsWith("box") ? all.ofBox(p) : null;
      return { id: `layer-${i}`, twin, place: twin?.place ?? layerPlace(asked.map, p) };
    });
  });
  const box = $derived(boxes.find((x) => x.id === selectedId && x.twin) ?? null);
  const layerMarkers = $derived.by<Marker[]>(() => {
    if (!config || !wanted || layer.for !== wanted) return [];
    return boxes.map(({ place, twin, id }) => ({ ...placeMarker(config, place, viewFloor, id, "layer", ""), ...drawnAs(twin), lit: crowded, many: true }));
  });

  /** Точки предмета */
  let goods = $state.raw<{ for: typeof app.request; points: ItemPoint[] }>({ for: null, points: [] });
  $effect(() => {
    const asked = wanted;
    if (!asked?.item) return;
    void itemPoints(asked.item, asked.map, asked.part ?? "own").then((points) => {
      if (app.request !== asked) return;
      goods = { for: asked, points };
      reveal();
    });
  });
  const goodsNow = $derived.by(() => {
    const [asked, all] = [wanted, twins];
    if (!asked?.item || goods.for !== asked || !all) return [];
    const { item } = asked;
    return goods.points.map((g) => {
      const twin = all.ofItem(g, item);
      return { ...g, was: g.place, twin, place: twin?.place ?? g.place };
    });
  });
  const goodsMarkers = $derived(
    config ? goodsNow.map((g): Marker => ({ ...placeMarker(config, g.place, viewFloor, g.id, g.kind, ""), ...(g.twin ? drawnAs(g.twin) : signOf(g)), lit: crowded, many: g.kind !== "mine" && g.kind !== "door" })) : [],
  );
  const good = $derived(goodsNow.find((g) => g.id === selectedId) ?? null);

  /** Ящик или лут в карточке предмета рисуем так же, как в списке видов */
  const signOf = (g: ItemPoint) => {
    const sign = g.cat && (g.kind === "loot" || g.kind === "box") ? nameOf(g.cat.id)?.s : undefined;
    return sign ? { sign } : {};
  };

  // ---------- Лут, ящики, двери, рычаги ----------
  let placed = $state.raw<{ map: string; kinds: Record<string, KindSpot[]> } | null>(null);
  const kindsOn = $derived(settings.kindsOff ? [] : settings.kinds);
  /** Показывают место, у которого есть своя метка в списке видов */
  const needTwins = $derived(!!wanted && (!!wanted.item || !!wanted.layer || wanted.places.some((p) => p.look)));
  const needPlaces = $derived(kindsOn.length > 0 || needTwins);
  $effect(() => {
    const id = mapId;
    if (!needPlaces || !config) return void (placed = null);
    let cancelled = false;
    const got = (kinds: Record<string, KindSpot[]>) => {
      if (cancelled) return;
      placed = { map: id, kinds };
      reveal();
    };
    placesOf(id).then(got, (error) => (void report(`places ${id}: ${error}`), got({})));
    return () => (cancelled = true);
  });
  const twins = $derived(placed?.map === mapId ? new Twins(placed.kinds) : null);
  /** Та же метка, что в списке видов: тот же рисунок и подпись */
  const drawnAs = (twin: KindSpot | null): Partial<Marker> => (twin ? { kind: "sign", sign: twin.look.s, name: pick(twin.look), quiet: true } : {});
  /** Полоска над картой: что показано и как это убрать */
  const banner = $derived(wanted && !wanted.exit && (wanted.title || wantedQuest) && (wanted.places.length || (layer.for === wanted && layer.points.length) || goodsNow.length) ? wanted : null);
  /** Место на рисунке и этажи считаем один раз: точек бывает две тысячи, а этаж под курсором меняется часто */
  const laid = $derived.by(() => {
    const [now, on] = [placed, config];
    const kinds = new Map<string, { spot: KindSpot; at: Point; floors: FloorId[]; storey: -1 | 0 | 1 }[]>();
    if (!now || !on || now.map !== mapId) return () => [];
    return (kind: string) => {
      let list = kinds.get(kind);
      if (!list) kinds.set(kind, (list = (now.kinds[kind] ?? []).map((spot) => ({ spot, at: pointOf(on, spot.place), floors: placeFloors(on, spot.place), storey: placeStorey(on, spot.place) }))));
      return list;
    };
  });
  /** Показанное место уже стоит на карте: второй раз ту же метку не рисуем */
  const doubled = $derived.by(() => new Set([...goodsNow, ...boxes, ...looks].flatMap((x) => (x.twin ? [x.twin.id] : []))));
  const kindSpots = $derived(kindsOn.flatMap((kind) => laid(kind)).filter((x) => !doubled.has(x.spot.id)));
  /** На карте есть и другое: показанное подсвечиваем */
  const crowded = $derived(kindSpots.length > 0 || spots.length > askedSpots.length);
  const kindMarkers = $derived.by<Marker[]>(() => {
    if (!config || !kindSpots.length) return [];
    const order = floorOrder(config);
    const now = order.indexOf(viewFloor);
    return kindSpots.map(({ spot, at, floors, storey }) => ({
      id: spot.id, kind: "sign", sign: spot.look.s, storey, name: storey ? `${pick(spot.look)} · ${t(storey > 0 ? "storey.up" : "storey.down")}` : pick(spot.look), at, outline: [], quiet: true, many: true,
      level: !floors.length || floors.includes(viewFloor) ? 0 : order.indexOf(floors[0]) > now ? 1 : -1,
    }));
  });
  const kindSpot = $derived(selectedId?.startsWith("kind-") ? (kindSpots.find((x) => x.spot.id === selectedId)?.spot ?? null) : null);

  /** Места из ссылки, на которых ничего не стоит: ключ, дверь, рычаг или просто нужное место. Прицела без значка не бывает */
  const looks = $derived.by(() => {
    if (!wanted || !config || wanted.exit || wanted.item || wanted.layer) return [];
    const zones = data && dataFor === variant ? [...data.extracts, ...data.transits.map((tr) => ({ ...tr, kind: "transit" as const }))].filter((e) => !settings.hidden.includes(e.kind)) : [];
    const places = wanted.places.map((place, i) => {
      const twin = twins?.ofLink(place) ?? null;
      return { twin, id: `look-${i}`, place: twin ? { ...place, p: twin.place.p, top: twin.place.top, bottom: twin.place.bottom, look: twin.look } : place };
    });
    return places.filter(({ place }) => !spotAt(place) && !zones.some((e) => Math.hypot(e.pos[0] - place.p[0], e.pos[2] - place.p[2]) < 6));
  });
  const lookMarkers = $derived(
    looks.map(({ place, id }): Marker => {
      const star = wantedQuest && store.book && stateOf(store.book, store.progress, wantedQuest) === "active" ? "active" : "open";
      return { ...placeMarker(config!, place, viewFloor, id, place.look ? "sign" : star, place.look ? pick(place.look) : (wanted?.title ?? "")), sign: place.look?.s, quiet: looks.length > 6, lit: crowded };
    }),
  );
  const look = $derived(looks.find((x) => x.id === selectedId) ?? null);

  const visible = $derived([...kindMarkers, ...layerMarkers, ...goodsMarkers, ...markers.filter((m) => !settings.hidden.includes(m.kind)), ...lookMarkers, ...spotMarkers]);
  const selected = $derived.by(() => {
    if (!data || !selectedId || !visible.some((m) => m.id === selectedId)) return null;
    const extract = data.extracts.find((e) => e.id === selectedId);
    if (extract) return { extract };
    const transit = data.transits.find((tr) => `transit-${tr.id}` === selectedId);
    return transit ? { transit } : null;
  });
  const selectedItem = $derived(selected && (selected.extract ?? selected.transit)!);
  /** Фото открытой карты, каждое один раз: у выхода ЧВК и Диких оно часто общее */
  const photos = $derived.by(() => {
    const list = new Map<string, string>();
    for (const e of data ? [...data.extracts, ...data.transits] : []) {
      if (e.photo && !list.has(e.photo)) list.set(e.photo, pick(e.name));
    }
    return [...list].map(([file, name]) => ({ file, shot: packedShot(file, name) }));
  });
  const openPhoto = () => viewer.open(photos.map((p) => p.shot), photos.findIndex((p) => p.file === selectedItem?.photo));

  function select(id: string | null) {
    selectedId = id;
    shownStep = null;
  }
  /** Выбранная точка не на открытом этаже: карточка пишет, на каком она, и умеет его открыть. Сам этаж от нажатия не меняется */
  const elsewhere = $derived.by<Elsewhere | null>(() => {
    const floors = selectedId && config && shownStep === null ? floorsAt(selectedId) : [];
    if (!config || !floors.length || floors.includes(floorId)) return null;
    return { names: floors.map((f) => floorName(config, f)), open: () => pin(floors[0]) };
  });
  /** Курсор остановился на точке другого этажа: показываем его. Этажей несколько или он не точен: ничего не меняем */
  function peekAt(id: string | null) {
    const floors = id && config ? floorsAt(id) : [];
    if (floors.length === 1 && floors[0] !== floorId) peek = { floor: floors[0], marker: true };
    else if (peek?.marker) peek = null;
  }
  function floorsAt(id: string): FloorId[] {
    const kind = id.startsWith("kind-") && kindSpots.find((x) => x.spot.id === id);
    if (kind) return kind.floors;
    const place = (spots.find((s) => s.id === id) ?? goodsNow.find((g) => g.id === id) ?? looks.find((x) => x.id === id) ?? boxes.find((x) => x.id === id))?.place;
    if (place) return placeFloors(config!, place);
    const zone = data?.extracts.find((e) => e.id === id) ?? data?.transits.find((tr) => `transit-${tr.id}` === id);
    return (zone && floorsOf(zone, config!)) ?? [];
  }

  /** Выбранное место выше или ниже входа в дом, а этого этажа на карте нет */
  const storey = $derived.by(() => {
    const place = (kindSpot ?? spot ?? good ?? look ?? box)?.place;
    return place && config ? placeStorey(config, place) : 0;
  });

  /** Этаж до того, как показали место из условия */
  let floorBefore: FloorId = null;
  /** Показывает на карте место из условия (рычаг, дверь), null: сам выход, и этаж снова прежний */
  function showStep(step: number | null) {
    if (!selectedItem || !config) return;
    const at = step === null ? selectedItem.pos : selectedItem.note?.steps[step].at;
    if (!at) return;
    if (step === null) pin(floorBefore);
    else {
      if (shownStep === null) floorBefore = floorId;
      pin(floorFor({ pos: at, top: at[1], bottom: at[1] }, config, floorId));
    }
    shownStep = step;
    const point = project(config, at[0], at[2]);
    engine?.showPoints(step === null ? [] : [point]);
    if (step === null) engine?.goTo([point]);
  }

  /** Рычаг открывает выход: показываем этот выход */
  function showExit(name: string) {
    const exit = data?.extracts.find((e) => e.name.ru === name);
    if (!exit || !config) return;
    settings.hidden = settings.hidden.filter((kind) => kind !== exit.kind);
    select(exit.id);
    engine?.goTo([project(config, exit.pos[0], exit.pos[2])]);
  }

  /** На этаж выше (1) или ниже (-1) */
  function changeFloor(by: number) {
    if (!config?.floors.length) return;
    const order = floorOrder(config);
    pin(order[Math.min(order.length - 1, Math.max(0, order.indexOf(floorId) + by))]);
  }

  onMount(() => {
    engine = new MapEngine(canvas, raid);
    engine.onSelect = (id) => {
      // Показанное остаётся, пока его не уберут полоской: мимо точек легко промахнуться
      if (!id && !banner) app.forgetRequest();
      select(id);
    };
    engine.onFrame = (point) => (anchor = point);
    engine.onRest = peekAt;
    engine.pictures = (sign) => pictureOf(sign, () => engine?.invalidate());
    engine.onSized = () => reveal();
    engine.onMove = touch;
    // Средняя кнопка: квест точки или другая карта в новой вкладке, у выхода эта же карта с ним
    engine.onAside = (id) => inNewTab(() => openPoint(id));
    engine.onMenu = (id, x, y) => {
      const quests = questsAt(id);
      if (isPlain(id)) return;
      menu.open(x, y, [
        { label: t("menu.show"), action: () => select(id) },
        ...(quests.length ? quests.map((quest) => ({ label: t("menu.questTab", { name: pick(quest) }), action: () => inNewTab(() => app.openQuest(quest)) })) : [{ label: t("menu.openTab"), action: () => inNewTab(() => openPoint(id)) }]),
      ]);
    };
    live.map = () => ({ map: mapId, floor: floorId, camera: engine?.place ?? null, picked: selectedId });
    return () => {
      live.map = null;
      engine?.destroy();
    };
  });

  /** У лута, ящиков и дверей своей страницы нет */
  const isPlain = (id: string) => goodsNow.some((g) => g.id === id) || /^(layer|kind|look)-/.test(id);
  const questsAt = (id: string): Quest[] => [...new Set((spots.find((s) => s.id === id)?.tasks ?? []).map((task) => task.quest))];
  function openPoint(id: string) {
    const [quest] = questsAt(id);
    if (isPlain(id)) return;
    if (quest) return app.openQuest(quest);
    const transit = data?.transits.find((tr) => `transit-${tr.id}` === id);
    const target = transit?.target && mapOfVariant(app.catalog, transit.target);
    const point = target ? null : (data?.extracts.find((e) => e.id === id) ?? transit);
    if (target) app.openMap(target.id);
    else if (point && !apart) app.showOnMap({ map: mapId, places: [{ m: mapId, p: point.pos, top: point.pos[1], bottom: point.pos[1] }], quest: null, title: pick(point.name), exit: id });
  }

  // Раньше остальных эффектов: иначе новая карта сначала загрузится с этажом прежней
  $effect.pre(() => {
    const id = mapId;
    untrack(() => pin(app.arrival.view.at?.map === id ? app.arrival.view.at.floor : null));
  });
  $effect(() => {
    for (const { name } of config?.floors ?? []) if (!isKnownFloor(name)) void report(`этаж без перевода: ${name}`);
  });

  // Подложка. Если это новый рисунок той же карты, старый остаётся на экране, пока новый не готов
  let baseFor = "";
  let base = $state.raw<MapBase | null>(null);
  const pack = $derived(images.status.pack);
  $effect(() => {
    void baseKey;
    const packed = pack;
    const id = mapId;
    const current = untrack(() => config);
    const same = baseFor === id;
    let cancelled = false;
    baseError = false;
    baseBlank = false;
    if (!same || !current) {
      engine?.setBase(null, 6);
      base = null;
    }
    baseFor = id;
    if (!current) return;
    const next = new MapBase(current, packed, () => {
      engine?.invalidate();
      if (!cancelled && engine) baseBlank = engine.blank;
    });
    next.load(untrack(() => viewFloor)).then(
      () => {
        if (cancelled || !engine) return next.destroy();
        engine.setBase(next, current.maxZoom, same);
        base = next;
        baseBlank = engine.blank;
        reveal();
      },
      (error) => {
        void report(`подложка ${id}: ${error}`);
        baseError = !cancelled && !same;
      },
    );
    return () => (cancelled = true);
  });
  // Этаж: готовый показываем в том же кадре, неготовый ждём. Провели по всем быстро: останется последний
  $effect(() => {
    const [now, id] = [base, viewFloor];
    if (!now || !config) return;
    let cancelled = false;
    const show = () => {
      if (cancelled) return;
      now.show(id);
      engine?.invalidate();
      baseBlank = now.blank;
    };
    if (now.ready(id)) show();
    else now.prepare(id).then(show, (error) => void report(`этаж ${mapId}/${id}: ${error}`));
    return () => (cancelled = true);
  });
  $effect(() => {
    if (base && config?.floors.length) base.prepareRest(floorOrder(config));
  });

  // Данные открытой карты
  $effect(() => {
    const id = variant;
    let cancelled = false;
    getMap(id).then((result) => {
      if (cancelled) return;
      data = result;
      dataFor = id;
      if (engine && !startReported) {
        startReported = true;
        engine.onFirstDraw = () => {
          void reportDrawn();
          // Список видов нужен не сразу: сперва карта
          void loadLegend();
        };
        engine.invalidate();
      }
    });
    return () => (cancelled = true);
  });
  let startReported = false;

  $effect(() => {
    void variant;
    selectedId = null;
    shownStep = null;
  });

  // Пришли в другую вкладку, «Назад» или «Вперёд»: всё как было. Внутри вкладки карта остаётся где стояла
  $effect(() => {
    const { view, how } = app.arrival;
    if (view.screen !== "maps") return;
    untrack(() => {
      const at = view.at?.map === mapId ? view.at : null;
      if (at) {
        pin(at.floor);
        engine!.place = at.camera;
      } else if (how === "switch") {
        pin(null);
        engine!.place = null;
      }
      if (at || how === "switch") selectedId = at?.picked ?? null;
    });
  });

  // «Показать на карте»: сперва этаж, потом, когда рисунок готов, все места сразу и короткая вспышка
  let pending: typeof app.request = null;
  /** Для проверок: сколько мест показано по последней просьбе */
  let shown = $state(0);
  $effect(() => {
    if (!wanted || !config) return;
    pending = wanted;
    shown = 0;
    // Кружки прошлой просьбы, может быть, с другой карты
    engine?.showPoints([]);
    // Вернулись к показанному раньше: место то же, а карту не двигаем
    if (untrack(() => app.arrival.view.at?.map === mapId)) return reveal();
    // Часть мест уже на открытом этаже: остаёмся. Иначе открываем этаж первого
    const first = wanted.places.find((p) => placeFloors(config, p).length);
    if (first) floor = untrack(() => (wanted.places.some((p) => placeFloors(config, p).includes(floorId)) ? floorId : floorForPlace(config, first, floorId)));
    selectedId = null;
    untrack(() => reveal());
  });
  function reveal() {
    if (!pending || !config || !engine || pending.map !== baseFor || !engine.ready || (needTwins && !twins)) return;
    const stay = app.arrival.view.at?.map === pending.map;
    if (pending.layer) {
      if (layer.for !== pending) return;
      if (layer.points.length && !stay) engine.goTo(layer.points.map(([x, , z]) => project(config, x, z)));
      shown = layer.points.length;
      pending = null;
      return;
    }
    if (pending.item) {
      if (goods.for !== pending) return;
      const asked = pending.places[0]?.p;
      const one = asked ? goodsNow.find(({ was: { p } }) => Math.hypot(p[0] - asked[0], p[2] - asked[2]) < 0.2 && p[1] === asked[1]) : undefined;
      const points = one ? [one] : goodsNow;
      if (points.length && !stay) {
        // Открываем этаж, где лежит самое верное место
        const sorted = [...points].sort((a, b) => Number(b.kind === "mine") - Number(a.kind === "mine"));
        const first = sorted.find((g) => placeFloors(config, g.place).length);
        if (first && !points.some((g) => placeFloors(config, g.place).includes(floorId))) floor = floorForPlace(config, first.place, floorId);
        engine.goTo(points.map((g) => pointOf(config, g.place)));
        if (points.length === 1) {
          selectedId = points[0].id;
          floor = floorForPlace(config, points[0].place, floorId);
        }
      }
      shown = points.length;
      pending = null;
      return;
    }
    if (pending.places.length) engine.showPoints(pending.places.map((p, i) => pointOf(config, spotAt(p) ?? looks.find((x) => x.id === `look-${i}`)?.place ?? p)), !stay, stay);
    shown = pending.places.length;
    if (stay) {
      pending = null;
      return;
    }
    if (pending.exit) selectedId = pending.exit;
    // Место одно: сразу видно, что там делать
    const target = pending.places.length === 1 && !pending.exit ? pending.places[0].p : null;
    const found = target && askedSpots.find((s) => Math.hypot(s.place.p[0] - target[0], s.place.p[2] - target[2]) < 3.5);
    if (found) selectedId = found.id;
    else if (target && looks.length) selectedId = looks[0].id;
    pending = null;
  }
  $effect(() => engine?.setMarkers([...visible, ...stress()]));
  $effect(() => engine?.select(selected || spot || good || kindSpot || look || box ? selectedId : null));
  $effect(() => {
    if ((!selected || shownStep === null) && !wanted) engine?.showPoints([]);
  });
  /** В отдельном окне панель сворачивают отдельно */
  const panel = apart ? "panelApart" : "panelOpen";
  const side = $derived(config?.floors.length ? floorsWidth + 24 : 0);
  const insets = $derived(app.bare ? { left: 12, top: 12, right: Math.max(12, side), bottom: 12 } : { left: settings[panel] ? 272 : 12, top: banner ? 64 : 12, right: Math.max(60, side), bottom: 34 });
  $effect(() => engine?.setInsets(insets));
  $effect(() => {
    if (raid) engine?.setSee(settings.seeMap / 100);
  });

  function openVariant(id: string) {
    const target = mapOfVariant(app.catalog, id);
    if (!target) return;
    settings.variants[target.id] = id;
    app.openMap(target.id);
  }

  /** true: клавиша обработана */
  export function key(name: string): boolean {
    if (name === "PageUp" || name === "PageDown") changeFloor(name === "PageUp" ? 1 : -1);
    else if (name === "Escape" && (selectedId || app.request)) {
      // Сперва закрываем карточку, со второго раза убираем и показанное
      if (!selectedId || !banner) app.forgetRequest();
      select(null);
    } else return false;
    return true;
  }
  /** Убрать только карточку: показанное место остаётся, оно выбрано в программе */
  export function closeCard(): boolean {
    if (!selectedId) return false;
    select(null);
    return true;
  }
  /** Число для проверок: сколько мест квестов сейчас на карте */
  const spotCount = $derived(spotMarkers.length);
</script>

<div class="map-screen" data-spots={spotCount} data-kinds={kindSpots.length} data-map={mapId} data-floor={floorId ?? "main"} data-view={viewFloor ?? "main"} data-shown={wanted ? shown : 0}>
  <canvas bind:this={canvas} aria-label={t("map.label", { name: pick(map.name) })}></canvas>

  {#if selected && anchor}
    <Card
      {...selected}
      floor={elsewhere}
      {anchor}
      {insets}
      shown={shownStep}
      onshow={showStep}
      onphoto={openPhoto}
      onclose={() => select(null)}
      onopen={openVariant}
    />
  {:else if spot && anchor}
    <SpotCard {spot} floor={elsewhere} {storey} unsure={!storey && !!config?.floors.length && !placeFloors(config, spot.place).length} {anchor} {insets} onclose={() => select(null)} />
  {:else if good?.twin && anchor}
    <PlaceCard look={good.twin.look} cat={good.twin.cat} rough={good.twin.rough} sure={good.sure} shots={good.ph?.map(([file]) => file)} floor={elsewhere} {storey} unsure={!storey && !!config?.floors.length && !placeFloors(config, good.place).length} {anchor} {insets} onexit={showExit} onclose={() => select(null)} />
  {:else if box?.twin && anchor}
    <PlaceCard look={box.twin.look} cat={box.twin.cat} rough={box.twin.rough} floor={elsewhere} {storey} unsure={!storey && !!config?.floors.length && !placeFloors(config, box.place).length} {anchor} {insets} onexit={showExit} onclose={() => select(null)} />
  {:else if good && anchor && wanted?.item}
    <PointCard point={good} item={wanted.item} floor={elsewhere} {storey} unsure={!storey && !!config?.floors.length && !placeFloors(config, good.place).length} {anchor} {insets} onclose={() => select(null)} />
  {:else if kindSpot && anchor}
    <PlaceCard look={kindSpot.look} cat={kindSpot.cat} rough={kindSpot.rough} floor={elsewhere} {storey} unsure={!storey && !!config?.floors.length && !placeFloors(config, kindSpot.place).length} {anchor} {insets} onexit={showExit} onclose={() => select(null)} />
  {:else if look && anchor}
    <PlaceCard look={look.place.look} cat={look.twin?.cat} words={wanted?.title} shots={look.place.shots} quest={wantedQuest} rough={!!look.place.r} edge={!!look.place.edge} floor={elsewhere} {storey} unsure={!storey && !!config?.floors.length && !placeFloors(config, look.place).length} {anchor} {insets} onexit={showExit} onclose={() => select(null)} />
  {/if}

  {#if app.bare}<MapName {map} catalog={app.catalog} onmap={app.openMap} />{:else}
  <Panel
    legend={config ? getAll() : null}
    catalog={app.catalog}
    {noSpot}
    spots={!!config}
    {map}
    {variant}
    {counts}
    foreign={dataFor === variant ? (data?.foreign ?? []) : []}
    hint={dataFor === variant ? (data?.hint ?? null) : null}
    ready={dataFor === variant && !!data}
    bind:open={settings[panel]}
    bind:hidden={settings.hidden}
    onmap={app.openMap}
    onvariant={(id) => (settings.variants[map.id] = id)}
  />
  {/if}

  {#if banner && !app.bare}
    <div class="banner surface" role="status" style:left="{insets.left}px" style:right="{insets.right}px">
      <span>
        {#if banner.title}{banner.title}{/if}
        {#if wantedQuest}<small>{pick(wantedQuest)}</small>{/if}
        {#if banner.near}<small class="near">{t("map.near")}</small>{/if}
      </span>
      {#if app.canBack}<button class="action" onclick={app.back}>{t("nav.back")}</button>{/if}
      <button class="action" onclick={() => (app.forgetRequest(), select(null))}>{t("map.clear")}</button>
    </div>
  {/if}

  {#if config?.floors.length}
    <Floors {config} work={floorWork} floor={floorId} peek={peek ? peek.floor : undefined} bind:width={floorsWidth} faint={app.bare} onfloor={pin} onpeek={(id) => (peek = id === undefined ? null : { floor: id })} />
  {/if}

  {#snippet control(key: "zoomIn" | "zoomOut" | "fit" | "fullscreen", icon: string, action: () => void)}
    <button title={t(`controls.${key}`)} aria-label={t(`controls.${key}`)} onclick={action}>
      <svg viewBox="0 0 20 20"><path d={icon} /></svg>
    </button>
  {/snippet}
  {#if !app.bare}
  <div class="controls surface">
    {@render control("zoomIn", "M10 4v12M4 10h12", () => engine?.zoomBy(1.6))}
    {@render control("zoomOut", "M4 10h12", () => engine?.zoomBy(1 / 1.6))}
    {@render control("fit", "M3 5h14v10H3zM7 8.5v3M13 8.5v3M7 10h6", () => engine?.fit())}
    {#if !apart && !raid}<button title={t("map.apart")} aria-label={t("map.apart")} onclick={() => void app.detach(app.strip.active, false)}><Icon name="out" size={18} width={1.6} /></button>{/if}
    {#if !raid}{@render control("fullscreen", "M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4", onfullscreen)}{/if}
  </div>
  {/if}

  {#if !config}
    <div class="empty surface" role="status">
      <h2>{pick(map.name)}</h2>
      {#if data && dataFor === variant && data.extracts.length}
        <p>{t("map.noImageExits")}</p>
        <ul>
          {#each [...data.extracts, ...data.transits] as exit (exit.id)}
            <li><b>{pick(exit.name)}</b>{#each [...(exit.note?.steps ?? []), ...(exit.note?.facts ?? [])] as line, i (i)}<span>{pick(line)}</span>{/each}</li>
          {/each}
        </ul>
      {:else}
        <p>{t("map.noImage")}</p>
      {/if}
    </div>
  {:else if baseError}
    <div class="empty surface" role="status">
      <h2>{t("map.baseError")}</h2>
      <p>{t("map.baseErrorHint")}</p>
    </div>
  {:else if baseBlank}
    <div class="blank surface" role="status">{t(config.svgFile ? "map.floorNoPack" : "map.noPack")}</div>
  {/if}
</div>

<style>
  .map-screen {
    position: absolute;
    inset: 0;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    touch-action: none;
  }
  .banner {
    position: absolute;
    top: 12px;
    width: fit-content;
    margin: 0 auto;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 6px 6px 14px;
  }
  .banner span {
    min-width: 0;
    margin-right: 8px;
    line-height: 1.3;
  }
  .banner small {
    display: block;
    font-size: 13px;
    color: var(--muted);
  }
  .banner .near {
    color: var(--orange);
  }
  .controls {
    position: absolute;
    right: 12px;
    bottom: 12px;
    display: grid;
    overflow: hidden;
  }
  .controls button {
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
  }
  .controls button + button {
    border-top: 1px solid var(--line);
  }
  /* Низкое окно карты: кнопки в ряд, над ними остаётся место этажам */
  @media (max-height: 600px) {
    .controls {
      grid-auto-flow: column;
    }
    .controls button + button {
      border-top: 0;
      border-left: 1px solid var(--line);
    }
  }
  .controls button:hover {
    background: var(--panel-2);
  }
  .controls svg {
    width: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .blank {
    position: absolute;
    left: 50%;
    bottom: 36px;
    translate: -50% 0;
    width: max-content;
    max-width: calc(100% - 120px);
    padding: 9px 16px;
  }
  .empty {
    position: absolute;
    top: 50%;
    left: 50%;
    translate: -50% -50%;
    width: 380px;
    padding: 22px 24px;
  }
  .empty h2 {
    margin: 0 0 6px;
    font-size: 20px;
    font-weight: 600;
  }
  .empty p {
    margin: 0;
    color: var(--muted);
  }
  .empty ul {
    margin: 14px 0 0;
    padding: 0;
    list-style: none;
  }
  .empty li + li {
    margin-top: 12px;
  }
  .empty li span {
    display: block;
    color: var(--muted);
  }
</style>
