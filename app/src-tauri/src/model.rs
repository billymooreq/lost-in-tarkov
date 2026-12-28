//! Компактная модель карт и её сборка из полного ответа API.
//! Список карт, названия и координаты берутся только из данных.

use crate::log;
use crate::mapset::MapConfig;
use crate::translate::{self, readable, Dictionaries, Text};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeMap;

/// Увеличивать при любом изменении структур ниже и запускать `npm run data:update`.
pub const SCHEMA: u32 = 5;

/// Карты, которые не показываем. Всё остальное появляется в списке само.
const HIDDEN: [&str; 2] = ["ground-zero-tutorial", "the-lab-dark"];
/// Куда вести переходы на скрытые карты.
const ALIASES: [(&str, &str); 1] = [("the-lab-dark", "the-lab")];
/// Привычный порядок в списке. Карты, которых здесь нет, встают в конец.
const ORDER: [&str; 13] = [
    "customs", "factory", "woods", "shoreline", "interchange", "reserve", "lighthouse",
    "streets-of-tarkov", "ground-zero", "the-lab", "the-labyrinth", "terminal", "icebreaker",
];

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Compact {
    pub schema: u32,
    pub maps: BTreeMap<String, MapData>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MapData {
    pub name: Text,
    pub extracts: Vec<Extract>,
    pub transits: Vec<Transit>,
    /// Выходы, которые источник по ошибке приписал этой карте
    pub foreign: Vec<Text>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Extract {
    pub id: String,
    pub name: Text,
    /// pmc / scav / shared / unknown
    pub faction: String,
    #[serde(flatten)]
    pub place: Place,
    pub item: Option<Item>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Transit {
    pub id: String,
    pub name: Text,
    /// id карты, куда ведёт переход (None, если такой карты у нас нет)
    pub target: Option<String>,
    #[serde(flatten)]
    pub place: Place,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Place {
    /// x, y (высота), z
    pub pos: [f64; 3],
    /// Верх и низ зоны: по ним определяется этаж
    pub top: f64,
    pub bottom: f64,
    /// Контур зоны: пары x, z
    pub outline: Vec<[f64; 2]>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Item {
    /// None, если словарь предметов недоступен
    pub name: Option<Text>,
    pub count: u64,
}

/// Строка в списке карт
#[derive(Serialize, Clone, Debug)]
pub struct CatalogEntry {
    pub id: String,
    pub name: Text,
    pub variants: Vec<VariantEntry>,
    /// None: карта новая, подложки для неё ещё нет
    pub config: Option<MapConfig>,
}

#[derive(Serialize, Clone, Debug)]
pub struct VariantEntry {
    pub id: String,
    pub name: Text,
}

/// Сырые ответы API
pub struct Source {
    pub maps: Value,
    pub maps_ru: Value,
    pub maps_en: Value,
    pub items_ru: Option<Value>,
    pub items_en: Option<Value>,
}

fn array(value: &Value) -> &[Value] {
    value.as_array().map(Vec::as_slice).unwrap_or_default()
}

fn text(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

fn place(value: &Value) -> Option<Place> {
    let axis = |v: &Value, key: &str| v[key].as_f64();
    let position = &value["position"];
    let y = axis(position, "y").unwrap_or(0.0);
    Some(Place {
        pos: [axis(position, "x")?, y, axis(position, "z")?],
        top: axis(value, "top").unwrap_or(y),
        bottom: axis(value, "bottom").unwrap_or(y),
        outline: array(&value["outline"])
            .iter()
            .filter_map(|p| Some([axis(p, "x")?, axis(p, "z")?]))
            .collect(),
    })
}

fn dictionary<'a>(root: &'a Value, what: &str) -> Result<&'a Map<String, Value>, String> {
    root["data"]
        .as_object()
        .filter(|dict| !dict.is_empty())
        .ok_or_else(|| format!("в ответе нет словаря {what}"))
}

/// Собирает компактные данные. Ошибка означает, что ответ неполный и кеш трогать нельзя.
/// `previous`: прошлые данные. Если одна карта пришла испорченной, она остаётся прежней.
pub fn build(source: Source, configs: &[MapConfig], previous: Option<&Compact>) -> Result<Compact, String> {
    let Source { mut maps, maps_ru, maps_en, items_ru, items_en } = source;
    let dicts = Dictionaries { ru: dictionary(&maps_ru, "maps_ru")?, en: dictionary(&maps_en, "maps_en")? };
    // Переводим только то, что показываем
    translate::apply(
        &mut maps,
        &dicts,
        &["$.data.maps.*.name", "$.data.maps.*.extracts", "$.data.maps.*.transits"],
    );
    let empty = Map::new();
    let items = |root: &Option<Value>| root.as_ref().and_then(|r| r["data"].as_object().cloned());
    let (items_ru, items_en) = (items(&items_ru), items(&items_en));
    let items = Dictionaries { ru: items_ru.as_ref().unwrap_or(&empty), en: items_en.as_ref().unwrap_or(&empty) };

    let raw_maps = maps["data"]["maps"].as_object().ok_or("в ответе нет списка карт")?;
    let id_to_name: BTreeMap<&str, &str> = raw_maps
        .iter()
        .filter_map(|(id, m)| Some((id.as_str(), m["normalizedName"].as_str()?)))
        .collect();
    let resolve = |id: &str| {
        let name = *id_to_name.get(id)?;
        let name = ALIASES.iter().find(|(from, _)| *from == name).map_or(name, |(_, to)| to);
        let known = id_to_name.values().any(|n| *n == name) && !HIDDEN.contains(&name);
        known.then(|| name.to_owned())
    };

    let mut result = BTreeMap::new();
    for (id, raw) in raw_maps {
        let Some(name) = raw["normalizedName"].as_str() else {
            log::write(format!("карта {id} без normalizedName пропущена"));
            continue;
        };
        if HIDDEN.contains(&name) {
            continue;
        }
        if raw["extracts"].is_array() && raw["transits"].is_array() {
            result.insert(name.to_owned(), build_map(name, raw, &items, resolve));
        } else if let Some(old) = previous.and_then(|p| p.maps.get(name)) {
            log::write(format!("карта {name} пришла без выходов или переходов, оставлены прежние данные"));
            result.insert(name.to_owned(), old.clone());
        } else {
            log::write(format!("карта {name} без выходов или переходов пропущена"));
        }
    }

    // Проверяем до правок ниже: неполный ответ не должен заменить рабочие данные
    let total = |maps: &BTreeMap<String, MapData>| {
        maps.values().map(|m| m.extracts.len() + m.foreign.len()).sum::<usize>()
    };
    let extracts = total(&result);
    if extracts == 0 {
        return Err("в ответе нет ни одного выхода".into());
    }
    if let Some(previous) = previous {
        let before = total(&previous.maps);
        if extracts * 2 < before || result.len() * 2 < previous.maps.len() {
            return Err(format!("подозрительно мало данных: выходов {extracts}, было {before}"));
        }
    }

    name_transits(&mut result);
    infer_factions(configs, &mut result);
    drop_foreign(configs, &mut result);
    Ok(Compact { schema: SCHEMA, maps: result })
}

/// У новых переходов в источнике ещё нет перевода, только ключ: называем по карте, куда они ведут
fn name_transits(maps: &mut BTreeMap<String, MapData>) {
    let names: BTreeMap<String, Text> = maps.iter().map(|(id, m)| (id.clone(), m.name.clone())).collect();
    for transit in maps.values_mut().flat_map(|m| &mut m.transits) {
        let Some(target) = transit.target.as_ref().and_then(|t| names.get(t)) else { continue };
        if transit.name.en.starts_with("tr_") {
            transit.name = Text { ru: format!("Переход: {}", target.ru), en: format!("Transit to {}", target.en) };
        }
    }
}

fn build_map(
    map: &str,
    raw: &Value,
    items: &Dictionaries,
    resolve: impl Fn(&str) -> Option<String>,
) -> MapData {
    let mut extracts: Vec<Extract> = array(&raw["extracts"])
        .iter()
        .filter_map(|e| {
            let skip = |reason: String| log::write(format!("{map}: выход пропущен, {reason}: {}", e["name"]));
            let faction = match &e["faction"] {
                Value::Null => "unknown",
                Value::String(f) if f == "pmc" => "pmc",
                Value::String(f) if f == "scav" => "scav",
                Value::String(f) if f == "shared" => "shared",
                other => {
                    skip(format!("незнакомый тип {other}"));
                    return None;
                }
            };
            let Some(place) = place(e) else {
                skip("нет координат".into());
                return None;
            };
            Some(Extract {
                id: text(&e["id"]),
                name: Text::from_value(&e["name"]),
                faction: faction.to_owned(),
                place,
                item: e["transferItem"]["item"].as_str().map(|id| Item {
                    name: items.find(&format!("{id} Name")),
                    count: e["transferItem"]["count"].as_u64().unwrap_or(1),
                }),
            })
        })
        .collect();
    // Источник даёт один id выходу ЧВК и Диких с одинаковым названием
    let mut seen = BTreeMap::new();
    for extract in &mut extracts {
        let repeat = seen.entry(extract.id.clone()).or_insert(0);
        *repeat += 1;
        if *repeat > 1 {
            extract.id = format!("{}#{repeat}", extract.id);
        }
    }

    let transits = array(&raw["transits"])
        .iter()
        .filter_map(|t| {
            let Some(place) = place(t) else {
                log::write(format!("{map}: переход пропущен, нет координат: {}", t["description"]));
                return None;
            };
            Some(Transit {
                id: text(&t["id"]),
                name: Text::from_value(&t["description"]),
                target: t["map"].as_str().and_then(&resolve),
                place,
            })
        })
        .collect();

    let name = match &raw["name"] {
        // Перевода не нашлось: ключ карты содержит id, поэтому берём её понятное имя
        Value::Object(names) if names.values().all(|n| *n != readable(&text(&raw["id"]))) => {
            Text::from_value(&raw["name"])
        }
        _ => Text::same(readable(map)),
    };
    MapData { name, extracts, transits, foreign: Vec::new() }
}

/// Список карт для интерфейса. Варианты одной карты объединяются по `altMaps` из конфига.
/// Без данных (первый запуск без сети) остаются карты из конфига.
pub fn catalog(configs: &[MapConfig], data: Option<&Compact>) -> Vec<CatalogEntry> {
    let entry = |id: &str| VariantEntry {
        id: id.to_owned(),
        name: data.and_then(|d| d.maps.get(id)).map_or_else(|| Text::same(readable(id)), |m| m.name.clone()),
    };
    let exists = |id: &str| data.map_or(true, |d| d.maps.contains_key(id)) && !HIDDEN.contains(&id);
    let mut result: Vec<CatalogEntry> = configs
        .iter()
        .filter(|c| exists(&c.id))
        .map(|c| {
            let mut variants = vec![entry(&c.id)];
            // Без данных неизвестно, какие из вариантов настоящие
            if data.is_some() {
                variants.extend(c.alts.iter().filter(|a| exists(a)).map(|a| entry(a)));
            }
            CatalogEntry { id: c.id.clone(), name: entry(&c.id).name, variants, config: Some(c.clone()) }
        })
        .collect();
    for id in data.into_iter().flat_map(|d| d.maps.keys()) {
        if !result.iter().any(|m| m.variants.iter().any(|v| v.id == *id)) {
            result.push(CatalogEntry { id: id.clone(), name: entry(id).name, variants: vec![entry(id)], config: None });
        }
    }
    result.sort_by_key(|m| ORDER.iter().position(|id| *id == m.id).unwrap_or(ORDER.len()));
    result
}

fn distance(a: &Extract, b: &Extract) -> f64 {
    let (a, b) = (a.place.pos, b.place.pos);
    (a[0] - b[0]).hypot(a[2] - b[2])
}

fn variants(config: &MapConfig) -> Vec<&String> {
    std::iter::once(&config.id).chain(&config.alts).collect()
}

/// У ночного Завода и Эпицентра 21+ источник не указывает фракцию.
/// Это те же физические выходы, поэтому берём её у выхода с тем же названием и местом.
fn infer_factions(configs: &[MapConfig], maps: &mut BTreeMap<String, MapData>) {
    for config in configs.iter().filter(|c| !c.alts.is_empty()) {
        let known: Vec<Extract> = variants(config)
            .iter()
            .filter_map(|v| maps.get(*v))
            .flat_map(|m| &m.extracts)
            .filter(|e| e.faction != "unknown")
            .cloned()
            .collect();
        for variant in variants(config) {
            let Some(map) = maps.get_mut(variant) else { continue };
            for extract in map.extracts.iter_mut().filter(|e| e.faction == "unknown") {
                if let Some(twin) =
                    known.iter().find(|k| k.name == extract.name && distance(k, extract) < 1.0)
                {
                    extract.faction = twin.faction.clone();
                }
            }
        }
    }
}

/// Убирает выходы, которые лежат за границами карты и при этом есть
/// с тем же названием и местом внутри другой карты.
fn drop_foreign(configs: &[MapConfig], maps: &mut BTreeMap<String, MapData>) {
    const SAME_PLACE_M: f64 = 15.0;
    let inside = |bounds: &[[f64; 2]; 2], e: &Extract| {
        let [x, _, z] = e.place.pos;
        let within = |v: f64, a: f64, b: f64| v >= a.min(b) && v <= a.max(b);
        within(x, bounds[0][0], bounds[1][0]) && within(z, bounds[0][1], bounds[1][1])
    };
    let mut natives: Vec<(&str, Extract)> = Vec::new();
    for config in configs {
        for map in variants(config).iter().filter_map(|v| maps.get(*v)) {
            natives.extend(
                map.extracts.iter().filter(|e| inside(&config.bounds, e)).map(|e| (config.id.as_str(), e.clone())),
            );
        }
    }
    for config in configs {
        for variant in variants(config) {
            let Some(map) = maps.get_mut(variant) else { continue };
            let foreign = &mut map.foreign;
            map.extracts.retain(|e| {
                let is_foreign = !inside(&config.bounds, e)
                    && natives.iter().any(|(owner, n)| {
                        *owner != config.id && n.name == e.name && distance(n, e) < SAME_PLACE_M
                    });
                if is_foreign {
                    foreign.push(e.name.clone());
                }
                !is_foreign
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn configs() -> Vec<MapConfig> {
        let map = |id: &str, alts: &[&str], bounds: Value| {
            json!({ "normalizedName": id, "maps": [{ "projection": "interactive", "transform": [1, 0, 1, 0],
                "bounds": bounds, "altMaps": alts, "tilePath": "https://assets.tarkov.dev/{z}/{x}/{y}.png" }] })
        };
        let raw = json!([
            map("the-lab", &["the-lab-dark", "infected-lab"], json!([[0, -500], [-300, 0]])),
            map("factory", &["night-factory", "infected-factory"], json!([[100, -100], [-100, 100]])),
            map("woods", &[], json!([[700, -900], [-700, 500]])),
        ]);
        crate::mapset::parse(&raw, &crate::mapset::ASSET_PREFIXES).unwrap()
    }

    fn extract(name: &str, faction: Option<&str>, x: f64, z: f64) -> Value {
        let mut e = json!({
            "id": format!("{name}{x}"), "name": name,
            "position": { "x": x, "y": 1.0, "z": z }, "top": 3.0, "outline": [{ "x": x, "y": 0, "z": z }]
        });
        if let Some(f) = faction {
            e["faction"] = json!(f);
        }
        e
    }

    fn maps() -> Value {
        json!({
            "data": { "maps": {
                "f": { "name": "f Name", "normalizedName": "factory", "extracts": [
                        extract("gate3", Some("scav"), 58.7, 60.9),
                        extract("gate3", Some("pmc"), 58.4, 63.3),
                        extract("bunker", Some("scav"), 220.0, -700.0),
                    ],
                    "transits": [{ "id": "1", "description": "to_lab", "map": "dark", "conditions": "COND",
                        "position": { "x": 1, "y": 2, "z": 3 }, "outline": [] }] },
                "n": { "name": "n Name", "normalizedName": "night-factory", "transits": [],
                    "extracts": [extract("gate3", None, 58.4, 63.3), extract("other", None, 0.0, 0.0)] },
                "w": { "name": "w Name", "normalizedName": "woods", "transits": [],
                    "extracts": [extract("bunker", Some("scav"), 220.4, -705.8)] },
                "l": { "name": "l Name", "normalizedName": "the-lab", "transits": [], "extracts": [] },
                "dark": { "name": "d Name", "normalizedName": "the-lab-dark", "transits": [], "extracts": [] }
            }},
            "translations": ["$.data.maps.*.name", "$.data.maps.*.extracts[*].name",
                "$.data.maps.*.transits[*].description"]
        })
    }

    fn source(maps: Value) -> Source {
        Source {
            maps,
            maps_ru: json!({ "data": { "f Name": "Завод", "n Name": "Ночной Завод", "w Name": "Лес", "l Name": "Лаборатория",
                "gate3": "Ворота 3", "bunker": "Бункер", "to_lab": "Переход на Лабораторию" } }),
            maps_en: json!({ "data": { "f Name": "Factory", "n Name": "Night Factory", "w Name": "Woods", "l Name": "The Lab",
                "gate3": "Gate 3", "bunker": "Bunker", "to_lab": "Transit to The Lab" } }),
            items_ru: None,
            items_en: None,
        }
    }

    fn build_from(maps: Value) -> Compact {
        build(source(maps), &configs(), None).unwrap()
    }

    fn t(ru: &str, en: &str) -> Text {
        Text { ru: ru.into(), en: en.into() }
    }

    #[test]
    fn builds_compact_map_in_both_languages() {
        let data = build_from(maps());
        let factory = &data.maps["factory"];
        assert_eq!(factory.name, t("Завод", "Factory"));
        assert_eq!(factory.extracts[0].name, t("Ворота 3", "Gate 3"));
        assert_eq!(factory.extracts[0].place.pos, [58.7, 1.0, 60.9]);
        assert_eq!(factory.transits[0].name, t("Переход на Лабораторию", "Transit to The Lab"));
        assert_eq!(factory.transits[0].target.as_deref(), Some("the-lab"), "тёмная Лаборатория ведёт на обычную");
        assert_eq!((factory.extracts[0].place.top, factory.extracts[0].place.bottom), (3.0, 1.0), "без низа берём высоту точки");
    }

    #[test]
    fn catalog_comes_from_data() {
        let mut raw = maps();
        raw["data"]["maps"]["new"] = json!({ "name": "no translation", "normalizedName": "north-port",
            "extracts": [extract("x", Some("pmc"), 1.0, 1.0)], "transits": [] });
        let list = catalog(&configs(), Some(&build_from(raw)));
        let ids: Vec<_> = list.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["factory", "woods", "the-lab", "north-port"], "порядок привычный, новая в конце, скрытой нет");
        assert_eq!(list[0].variants.iter().map(|v| v.id.as_str()).collect::<Vec<_>>(), ["factory", "night-factory"]);
        assert_eq!(list[0].variants[1].name, t("Ночной Завод", "Night Factory"));
        assert!(list[3].config.is_none());
        let offline = catalog(&configs(), None);
        assert_eq!(offline.len(), 3);
        assert_eq!(offline[2].name, Text::same("The lab"));
    }

    #[test]
    fn unknown_types_and_fields_do_not_break_the_map() {
        let mut raw = maps();
        let extracts = raw["data"]["maps"]["w"]["extracts"].as_array_mut().unwrap();
        extracts[0]["futureField"] = json!({ "deep": [1, 2, 3] });
        extracts.push(extract("alien", Some("cultist"), 1.0, 1.0));
        extracts.push(json!({ "id": 5, "name": "no place", "faction": "pmc", "position": "here" }));
        extracts.push(json!("не объект"));
        raw["data"]["maps"]["w"]["transits"] = json!([{ "id": 1 }, null]);
        raw["data"]["maps"]["strange"] = json!([1, 2]);
        raw["data"]["newSection"] = json!({ "a": 1 });
        let data = build_from(raw);
        assert_eq!(data.maps["woods"].extracts.len(), 1);
        assert!(data.maps["woods"].transits.is_empty());
        assert_eq!(data.maps.len(), 4);
    }

    #[test]
    fn infers_faction_by_place_and_keeps_unknown_honest() {
        let night = &build_from(maps()).maps["night-factory"];
        assert_eq!(night.extracts[0].faction, "pmc");
        assert_eq!(night.extracts[1].faction, "unknown");
        assert_eq!(night.extracts[1].name, Text::same("Other"), "без перевода показываем читаемое имя");
    }

    #[test]
    fn makes_repeated_ids_unique() {
        let mut raw = maps();
        for e in raw["data"]["maps"]["f"]["extracts"].as_array_mut().unwrap() {
            e["id"] = json!("same");
        }
        let data = build_from(raw);
        let ids: Vec<_> = data.maps["factory"].extracts.iter().map(|e| e.id.as_str()).collect();
        assert_eq!(ids, ["same", "same#2"]);
    }

    #[test]
    fn drops_extracts_of_other_maps() {
        let data = build_from(maps());
        assert_eq!(data.maps["factory"].foreign, [t("Бункер", "Bunker")]);
        assert_eq!(data.maps["factory"].extracts.len(), 2);
        assert_eq!(data.maps["woods"].extracts.len(), 1);
    }

    #[test]
    fn names_required_item() {
        let mut raw = maps();
        raw["data"]["maps"]["w"]["extracts"][0]["transferItem"] = json!({ "item": "rub", "count": 20000 });
        let mut with_items = source(raw.clone());
        with_items.items_ru = Some(json!({ "data": { "rub Name": "Рубли" } }));
        with_items.items_en = Some(json!({ "data": { "rub Name": "Roubles" } }));
        let data = build(with_items, &configs(), None).unwrap();
        assert_eq!(
            data.maps["woods"].extracts[0].item,
            Some(Item { name: Some(t("Рубли", "Roubles")), count: 20000 })
        );
        assert_eq!(build_from(raw).maps["woods"].extracts[0].item, Some(Item { name: None, count: 20000 }));
    }

    #[test]
    fn rejects_incomplete_answers() {
        let previous = build_from(maps());
        let reject = |maps: Value, previous: Option<&Compact>| build(source(maps), &configs(), previous).unwrap_err();
        reject(json!({}), None);
        reject(json!({ "error": "oops" }), None);
        let mut no_dictionary = source(maps());
        no_dictionary.maps_en = json!({ "data": {} });
        assert!(build(no_dictionary, &configs(), None).is_err());
        let mut empty = maps();
        for m in empty["data"]["maps"].as_object_mut().unwrap().values_mut() {
            m["extracts"] = json!([]);
        }
        reject(empty, None);
        let mut shrunk = maps();
        for id in ["f", "n", "l"] {
            shrunk["data"]["maps"].as_object_mut().unwrap().remove(id);
        }
        reject(shrunk, Some(&previous));
    }

    #[test]
    fn keeps_previous_version_of_damaged_map() {
        let previous = build_from(maps());
        let mut damaged = maps();
        damaged["data"]["maps"]["w"].as_object_mut().unwrap().remove("extracts");
        let data = build(source(damaged), &configs(), Some(&previous)).unwrap();
        assert_eq!(data.maps["woods"], previous.maps["woods"]);
    }
}
