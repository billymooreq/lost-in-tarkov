//! Подложки: разбор `maps.json` из репозитория tarkov-dev в то, что нужно интерфейсу.

use crate::log;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Откуда разрешено брать картинки. Конфиг приходит из сети, поэтому адреса проверяем.
pub const ASSET_PREFIXES: [&str; 2] = ["https://assets.tarkov.dev/", "https://maps.tarkov.dev/"];

pub type Bounds = [[f64; 2]; 2];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MapConfig {
    pub id: String,
    /// Другие варианты той же карты (ночь, уровни), рисуются на той же подложке
    pub alts: Vec<String>,
    /// масштаб x, сдвиг x, масштаб y, сдвиг y
    pub transform: [f64; 4],
    pub rotation: f64,
    pub bounds: Bounds,
    pub svg_bounds: Option<Bounds>,
    pub svg_url: Option<String>,
    /// Имя файла в папке `svg` (в кеше или в данных программы)
    pub svg_file: Option<String>,
    pub svg_layer: Option<String>,
    /// Шаблон тайлов, только если нет SVG
    pub tiles: Option<String>,
    pub tile_size: f64,
    pub min_zoom: u8,
    pub max_zoom: u8,
    pub author: String,
    pub author_link: String,
    /// Высоты основного этажа. None: на нём всё, что не попало на другие
    pub height_range: Option<[f64; 2]>,
    /// Название основного этажа, если источник его даёт
    pub base_name: Option<String>,
    pub floors: Vec<Floor>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Floor {
    pub name: String,
    pub svg_layer: Option<String>,
    /// Шаблон тайлов, только если у этажа нет слоя в SVG
    pub tiles: Option<String>,
    pub extents: Vec<Extent>,
}

/// Какие высоты относятся к этажу: на всей карте или только внутри `areas` (зданий).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Extent {
    pub height: [f64; 2],
    pub areas: Vec<Bounds>,
}

impl MapConfig {
    /// Карту нарисовали мы сами: все этажи в одном SVG, картинки источника не нужны.
    /// Имена слоёв те же, что даёт `maps-draw.mjs`.
    pub fn use_drawing(&mut self) {
        self.svg_url = None;
        self.svg_bounds = None;
        self.svg_layer = Some("Main".into());
        self.tiles = None;
        for floor in &mut self.floors {
            let mut name = String::new();
            for c in floor.name.chars() {
                if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                    name.push(c);
                } else if !name.ends_with('_') {
                    name.push('_');
                }
            }
            floor.svg_layer = Some(name);
            floor.tiles = None;
        }
    }

    /// Все наборы тайлов карты: этаж (None: основной) и шаблон адреса
    pub fn tile_layers(&self) -> impl Iterator<Item = (Option<usize>, &str)> {
        let floors = self.floors.iter().enumerate().filter_map(|(i, f)| Some((Some(i), f.tiles.as_deref()?)));
        self.tiles.as_deref().map(|t| (None, t)).into_iter().chain(floors)
    }

    /// Номера тайлов, закрывающих карту на этом масштабе: [x0, y0, x1, y1] включительно.
    /// Та же проекция, что в `geo.ts`.
    pub fn tile_range(&self, z: u8) -> [u32; 4] {
        let (sin, cos) = self.rotation.to_radians().sin_cos();
        let [scale_x, margin_x, scale_y, margin_y] = self.transform;
        let project = |[x, z]: [f64; 2]| {
            [scale_x * (x * cos - z * sin) + margin_x, -scale_y * (x * sin + z * cos) + margin_y]
        };
        let (a, b) = (project(self.bounds[0]), project(self.bounds[1]));
        let step = self.tile_size / f64::from(1u32 << z);
        let first = |i: usize| (a[i].min(b[i]) / step).floor().max(0.0) as u32;
        let last = |i: usize| ((a[i].max(b[i]) / step).ceil() - 1.0).max(0.0) as u32;
        [first(0), first(1), last(0), last(1)]
    }
}

/// Разбирает конфиг. Карту с непонятными полями пропускает, остальные остаются.
pub fn parse(raw: &Value, prefixes: &[&str]) -> Result<Vec<MapConfig>, String> {
    let groups = raw.as_array().ok_or("конфиг карт не список")?;
    let mut maps: Vec<MapConfig> = Vec::new();
    for group in groups {
        // id становится частью имени файла
        let safe = |id: &&str| !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
        let Some(id) = group["normalizedName"].as_str().filter(safe) else {
            log::write("конфиг карт: запись без понятного normalizedName пропущена");
            continue;
        };
        let interactive = group["maps"]
            .as_array()
            .and_then(|variants| variants.iter().find(|v| v["projection"] == "interactive"));
        // Карта без интерактивного варианта это нормально, у неё просто нет подложки
        let Some(source) = interactive else { continue };
        match parse_map(id, source, prefixes) {
            Ok(map) => maps.push(map),
            Err(reason) => log::write(format!("конфиг карт: {id} пропущена, {reason}")),
        }
    }
    if maps.is_empty() {
        return Err("в конфиге нет ни одной интерактивной карты".into());
    }
    Ok(maps)
}

fn parse_map(id: &str, source: &Value, prefixes: &[&str]) -> Result<MapConfig, String> {
    let string = |v: &Value| v.as_str().map(str::to_owned);
    let url = |v: &Value| -> Result<Option<String>, String> {
        match v.as_str() {
            None => Ok(None),
            // Путь тайла повторяется в кеше на диске, поэтому лишних знаков быть не должно
            Some(u)
                if prefixes.iter().any(|p| {
                    u.strip_prefix(p).is_some_and(|path| {
                        !path.contains("..") && path.chars().all(|c| c.is_ascii_alphanumeric() || "/._-{}".contains(c))
                    })
                }) =>
            {
                Ok(Some(u.to_owned()))
            }
            Some(u) => Err(format!("неразрешённый адрес {u}")),
        }
    };
    let bounds = |v: &Value| serde_json::from_value::<Bounds>(v.clone()).ok();
    let transform = serde_json::from_value(source["transform"].clone()).map_err(|_| "непонятный transform")?;
    let svg_url = url(&source["svgPath"])?;
    let tiles = if svg_url.is_some() { None } else { url(&source["tilePath"])? };
    if svg_url.is_none() && tiles.is_none() {
        return Err("нет ни SVG, ни тайлов".into());
    }
    let zoom = |key: &str, default: u64| source[key].as_u64().unwrap_or(default).min(20) as u8;
    let floors = source["layers"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|layer| {
            // У карты с тайлами слои SVG показать не на чем
            let svg_layer = string(&layer["svgLayer"]).filter(|_| svg_url.is_some());
            let tiles = if svg_layer.is_some() { None } else { url(&layer["tilePath"]).ok()? };
            if svg_layer.is_none() && tiles.is_none() {
                return None;
            }
            let extents: Vec<Extent> = layer["extents"].as_array()?.iter().filter_map(parse_extent).collect();
            // Этаж без высот: неизвестно, какие выходы на нём
            (!extents.is_empty()).then_some(Floor { name: string(&layer["name"])?, svg_layer, tiles, extents })
        })
        .collect();
    Ok(MapConfig {
        id: id.to_owned(),
        alts: source["altMaps"].as_array().into_iter().flatten().filter_map(string).collect(),
        transform,
        rotation: source["coordinateRotation"].as_f64().unwrap_or(0.0),
        bounds: bounds(&source["bounds"]).ok_or("непонятные bounds")?,
        svg_bounds: bounds(&source["svgBounds"]),
        svg_url,
        svg_file: None,
        svg_layer: string(&source["svgLayer"]),
        tiles,
        tile_size: source["tileSize"].as_f64().filter(|s| *s > 0.0).unwrap_or(256.0),
        min_zoom: zoom("minZoom", 1),
        max_zoom: zoom("maxZoom", 6),
        author: string(&source["author"]).unwrap_or_else(|| "tarkov.dev".into()),
        author_link: string(&source["authorLink"]).unwrap_or_else(|| "https://tarkov.dev".into()),
        height_range: serde_json::from_value(source["heightRange"].clone()).ok(),
        base_name: string(&source["layerLabel"]),
        floors,
    })
}

fn parse_extent(raw: &Value) -> Option<Extent> {
    let height = serde_json::from_value(raw["height"].clone()).ok()?;
    let areas = match &raw["bounds"] {
        Value::Null => Vec::new(),
        // Третий элемент это подпись: [[x, z], [x, z], "название"]
        bounds => bounds
            .as_array()?
            .iter()
            .map(|b| serde_json::from_value(Value::Array(b.as_array()?.iter().take(2).cloned().collect())).ok())
            .collect::<Option<_>>()?,
    };
    Some(Extent { height, areas })
}

/// Похоже ли скачанное на пригодную карту: SVG с viewBox и нужным слоем.
pub fn check_svg(map: &MapConfig, body: &[u8]) -> Result<(), String> {
    let text = std::str::from_utf8(body).map_err(|_| "SVG не текст")?;
    if !text.contains("<svg") || !text.contains("viewBox=") || !text.trim_end().ends_with("</svg>") {
        return Err("это не целый SVG".into());
    }
    match &map.svg_layer {
        Some(layer) if !text.contains(&format!("id=\"{layer}\"")) => Err(format!("в SVG нет слоя {layer}")),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn group(id: &str) -> Value {
        json!({ "normalizedName": id, "maps": [
            { "key": "old", "projection": "2D" },
            { "projection": "interactive", "transform": [1, 2, 3, 4], "coordinateRotation": 90,
              "bounds": [[1, 2], [3, 4]], "svgPath": "https://assets.tarkov.dev/a.svg", "svgLayer": "Ground",
              "altMaps": ["night"], "futureField": { "x": [1] },
              "heightRange": [-5, 3], "layerLabel": "Main",
              "layers": [
                { "name": "2nd", "svgLayer": "Two", "tilePath": "https://assets.tarkov.dev/2/{z}/{x}/{y}.png",
                  "extents": [{ "height": [3, 6], "bounds": [[[1, 2], [3, 4], "dorms"]] }] },
                { "name": "4th", "tilePath": "https://assets.tarkov.dev/4/{z}/{x}/{y}.png", "extents": [{ "height": [6, 9] }] },
                { "name": "no heights", "svgLayer": "Three" }, { "unknown": true }] }
        ]})
    }

    #[test]
    fn reads_floors() {
        let map = &parse(&json!([group("good")]), &ASSET_PREFIXES).unwrap()[0];
        assert_eq!((map.height_range, map.base_name.as_deref()), (Some([-5.0, 3.0]), Some("Main")));
        assert_eq!(map.floors.len(), 2, "этаж без высот и непонятный слой пропущены");
        assert_eq!(map.floors[0].extents, [Extent { height: [3.0, 6.0], areas: vec![[[1.0, 2.0], [3.0, 4.0]]] }]);
        assert!(map.floors[0].tiles.is_none(), "есть слой SVG, тайлы не нужны");
        assert_eq!(map.tile_layers().map(|(i, _)| i).collect::<Vec<_>>(), [Some(1)]);
    }

    #[test]
    fn tile_range_matches_the_page() {
        let mut map = parse(&json!([group("good")]), &ASSET_PREFIXES).unwrap().remove(0);
        (map.transform, map.rotation, map.tile_size) = ([0.5, 100.0, 0.5, 50.0], 180.0, 256.0);
        map.bounds = [[100.0, -60.0], [-100.0, 60.0]];
        // x: 50..150, y: 20..80; на z=2 тайл занимает 64
        assert_eq!(map.tile_range(2), [0, 0, 2, 1]);
        assert_eq!(map.tile_range(3), [1, 0, 4, 2]);
    }

    #[test]
    fn skips_broken_maps_and_ignores_unknown_fields() {
        let mut bad_transform = group("bad-transform");
        bad_transform["maps"][1]["transform"] = json!("matrix(…)");
        let mut foreign_host = group("foreign-host");
        foreign_host["maps"][1]["svgPath"] = json!("https://evil.example/a.svg");
        let mut escape = group("escape");
        escape["maps"][1]["svgPath"] = json!("https://assets.tarkov.dev/../../a.svg");
        let raw = json!([group("good"), bad_transform, foreign_host, escape, { "nonsense": 1 }, 5,
            { "normalizedName": "openworld", "maps": [] }]);
        let maps = parse(&raw, &ASSET_PREFIXES).unwrap();
        assert_eq!(maps.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), ["good"]);
        assert_eq!(maps[0].alts, ["night"]);
    }

    #[test]
    fn rejects_useless_config() {
        assert!(parse(&json!({}), &ASSET_PREFIXES).is_err());
        assert!(parse(&json!([]), &ASSET_PREFIXES).is_err());
    }

    #[test]
    fn checks_svg() {
        let map = &parse(&json!([group("good")]), &ASSET_PREFIXES).unwrap()[0];
        assert!(check_svg(map, br#"<svg viewBox="0 0 1 1"><g id="Ground"/></svg>"#).is_ok());
        assert!(check_svg(map, br#"<svg viewBox="0 0 1 1"><g id="Other"/></svg>"#).is_err());
        assert!(check_svg(map, br#"<svg viewBox="0 0 1 1"><g id="Ground"/>"#).is_err(), "обрезан");
        assert!(check_svg(map, b"<html>404</html>").is_err());
    }
}
