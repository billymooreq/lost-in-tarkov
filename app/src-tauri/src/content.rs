//! Наши собственные данные, которых нет в tarkov.dev: условия выходов (по вики) и фото.
//! Приходят вместе с программой, привязываются к выходам по карте, английскому названию и фракции.

use crate::log;
use crate::model::{Extract, MapData, Place, Transit};
use crate::translate::Text;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Extract,
    /// `name`: id карты, куда ведёт переход, или `*` для всех переходов
    Transit,
    /// Подсказка ко всей карте
    Map,
}

/// Запись `conditions.json`
#[derive(Deserialize, Debug)]
pub struct Condition {
    pub map: String,
    pub kind: Kind,
    pub name: String,
    /// Условие касается только этой фракции
    pub faction: Option<String>,
    #[serde(default)]
    pub secret: bool,
    #[serde(flatten)]
    pub note: Note,
    pub wiki: String,
    pub revid: u64,
    pub checked: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Note {
    /// Что нужно сделать
    #[serde(default)]
    pub steps: Vec<Step>,
    /// Что полезно знать
    #[serde(default)]
    pub facts: Vec<Text>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Step {
    pub icon: String,
    #[serde(flatten)]
    pub text: Text,
    /// Где это на карте: x, y, z
    pub at: Option<[f64; 3]>,
}

/// Запись `photos.json`
#[derive(Deserialize, Debug)]
pub struct Photo {
    pub map: String,
    pub kind: Kind,
    pub name: String,
    #[serde(default)]
    pub factions: Vec<String>,
    /// Имя файла без расширения
    pub file: String,
    /// Откуда снимок: файл в базе, по нему сборка узнаёт уже разобранные
    pub source: String,
    /// Снято рядом с выходом, а не у него самого
    #[serde(default)]
    pub near: bool,
}

/// Запись `hidden.json`: выхода, похоже, больше нет в игре. Убрали строку, и он вернулся
#[derive(Deserialize, Debug)]
pub struct Hidden {
    pub map: String,
    pub faction: String,
    pub name: String,
    pub reason: String,
}

/// Запись `own.json`: выход, которого нет в tarkov.dev, поставленный по нашей базе
#[derive(Deserialize, Debug, Clone)]
pub struct Own {
    pub map: String,
    #[serde(flatten)]
    pub extract: Extract,
    /// Ошибка места в метрах
    pub error: f64,
    pub note: Note,
    #[serde(default)]
    pub secret: bool,
    /// Снимок из пакета фото
    pub photo: Option<String>,
}

/// Запись `prices.json`: сколько на самом деле просят за машину. Главнее источников, обновление данных её не трогает
#[derive(Deserialize, Debug)]
pub struct Price {
    pub map: String,
    pub name: String,
    pub count: u64,
    #[serde(flatten)]
    pub text: Text,
}

/// Запись `edges.json`: место за краем рисунка карты, точку ставим на его край
#[derive(Deserialize, Debug)]
pub struct Edge {
    pub map: String,
    pub kind: Kind,
    /// У выхода «фракция|название», у перехода id карты
    pub name: String,
    pub to: [f64; 2],
}

#[derive(Deserialize, Default)]
struct Photos {
    photos: Vec<Photo>,
}

#[derive(Default)]
pub struct Content {
    pub conditions: Vec<Condition>,
    pub photos: Vec<Photo>,
    pub hidden: Vec<Hidden>,
    pub own: Vec<Own>,
    pub prices: Vec<Price>,
    pub edges: Vec<Edge>,
}

/// Карта для интерфейса: данные tarkov.dev вместе с условиями и фото
#[derive(Serialize)]
pub struct MapView {
    pub name: Text,
    pub extracts: Vec<ExtractView>,
    pub transits: Vec<TransitView>,
    /// Подсказка ко всей карте
    pub hint: Option<Note>,
    pub foreign: Vec<Text>,
}

#[derive(Serialize)]
pub struct ExtractView {
    #[serde(flatten)]
    pub extract: Extract,
    /// Категория: фракция или `secret`
    pub kind: String,
    pub note: Option<Note>,
    pub photo: Option<String>,
    pub near: bool,
    /// Место примерное, ошибка в метрах
    pub error: Option<f64>,
    /// Само место за краем рисунка
    pub edge: bool,
}

#[derive(Serialize)]
pub struct TransitView {
    #[serde(flatten)]
    pub transit: Transit,
    pub note: Option<Note>,
    pub photo: Option<String>,
    pub edge: bool,
}

/// Ставит место на край рисунка. false: оно и так на рисунке
fn to_edge(edge: Option<&Edge>, place: &mut Place) -> bool {
    let Some(edge) = edge else { return false };
    place.pos = [edge.to[0], place.pos[1], edge.to[1]];
    place.outline.clear();
    true
}

impl Content {
    pub fn load(dir: &Path) -> Self {
        fn read<T: DeserializeOwned + Default>(path: &Path) -> T {
            fs::read(path).map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice(&b).map_err(|e| e.to_string())).unwrap_or_else(|e| {
                log::write(format!("{}: {e}", path.display()));
                T::default()
            })
        }
        Content {
            conditions: read(&dir.join("conditions.json")),
            photos: read::<Photos>(&dir.join("photos.json")).photos,
            hidden: read(&dir.join("hidden.json")),
            own: read(&dir.join("own.json")),
            prices: read(&dir.join("prices.json")),
            edges: read(&dir.join("edges.json")),
        }
    }

    /// `base`: основная карта, если `map` это её вариант (ночь, уровни): выходы там те же.
    pub fn view(&self, base: &str, data: MapData) -> MapView {
        let photo = |kind: Kind, name: &str, faction: &str| {
            self.photos
                .iter()
                .find(|p| p.map == base && p.kind == kind && p.name == name && (kind != Kind::Extract || p.factions.iter().any(|f| f == faction)))
        };
        let find = |map: &str, kind: Kind, name: &str| {
            self.conditions.iter().find(move |c| c.map == map && c.kind == kind && c.name == name)
        };
        let edge = |kind: Kind, name: &str| self.edges.iter().find(|e| e.map == base && e.kind == kind && e.name == name);
        let common = find("*", Kind::Transit, "*");
        MapView {
            extracts: data
                .extracts
                .into_iter()
                .filter(|e| !self.hidden.iter().any(|h| h.map == base && h.faction == e.faction && h.name == e.name.en))
                .map(|mut extract| {
                    let photo = photo(Kind::Extract, &extract.name.en, &extract.faction);
                    let found = self.conditions.iter().find(|c| c.is_for(base, &extract));
                    let mut note = found.map(|c| c.note.clone());
                    if let Some(price) = self.prices.iter().find(|p| p.map == base && p.name == extract.name.en) {
                        if let Some(item) = &mut extract.item {
                            item.count = price.count;
                        }
                        for step in note.iter_mut().flat_map(|n| &mut n.steps).filter(|s| s.icon == "money") {
                            step.text = price.text.clone();
                        }
                    }
                    let edge = to_edge(edge(Kind::Extract, &format!("{}|{}", extract.faction, extract.name.en)), &mut extract.place);
                    ExtractView {
                        edge,
                        kind: if found.is_some_and(|c| c.secret) { "secret".into() } else { extract.faction.clone() },
                        note,
                        photo: photo.map(|p| p.file.clone()),
                        near: photo.is_some_and(|p| p.near),
                        error: None,
                        extract,
                    }
                })
                .chain(self.own.iter().filter(|o| o.map == base).cloned().map(|o| ExtractView {
                    kind: if o.secret { "secret".into() } else { o.extract.faction.clone() },
                    note: Some(o.note),
                    photo: o.photo,
                    near: false,
                    error: Some(o.error),
                    edge: false,
                    extract: o.extract,
                }))
                .collect(),
            transits: data
                .transits
                .into_iter()
                .map(|mut transit| {
                    let target = transit.target.clone().unwrap_or_default();
                    let target = target.as_str();
                    let photo = photo(Kind::Transit, target, "");
                    let notes: Vec<&Note> =
                        find(base, Kind::Transit, target).into_iter().chain(common).map(|c| &c.note).collect();
                    let edge = to_edge(edge(Kind::Transit, target), &mut transit.place);
                    TransitView {
                        edge,
                        note: (!notes.is_empty()).then(|| Note {
                            steps: notes.iter().flat_map(|n| n.steps.clone()).collect(),
                            facts: notes.iter().flat_map(|n| n.facts.clone()).collect(),
                        }),
                        photo: photo.map(|p| p.file.clone()),
                        transit,
                    }
                })
                .collect(),
            hint: self.conditions.iter().find(|c| c.map == base && c.kind == Kind::Map).map(|c| c.note.clone()),
            name: data.name,
            foreign: data.foreign,
        }
    }
}

impl Condition {
    pub fn is_for(&self, map: &str, extract: &Extract) -> bool {
        self.kind == Kind::Extract
            && self.map == map
            && self.name == extract.name.en
            && self.faction.as_ref().is_none_or(|f| *f == extract.faction)
    }
}

/// Проверка вшитого набора: всё, что лежит в `data`, цело и подходит друг к другу.
#[cfg(test)]
mod tests {
    use super::*;
    use crate::mapset::{check_svg, MapConfig};
    use crate::model::{Compact, SCHEMA};
    use serde_json::Value;
    use std::collections::BTreeSet;

    fn json(file: &str) -> Value {
        serde_json::from_slice(&fs::read(format!("data/{file}")).expect(file)).expect(file)
    }

    fn compact() -> Compact {
        serde_json::from_value(json("compact.json")).unwrap()
    }

    fn configs() -> Vec<MapConfig> {
        serde_json::from_value(json("mapset.json")["maps"].clone()).unwrap()
    }

    #[test]
    fn bundled_maps_are_complete() {
        let (data, configs) = (compact(), configs());
        assert_eq!((data.schema, json("mapset.json")["schema"].as_u64()), (SCHEMA, Some(SCHEMA.into())));
        assert!(configs.len() >= 13);
        for map in &configs {
            let own = data.maps.get(&map.id).unwrap_or_else(|| panic!("нет данных карты {}", map.id));
            assert!(map.id == "terminal" || !own.extracts.is_empty(), "{}", map.id);
            for name in own.extracts.iter().map(|e| &e.name).chain(own.transits.iter().map(|t| &t.name)) {
                assert!(!name.ru.is_empty() && !name.en.is_empty(), "{name:?}");
                assert!(name.ru != name.en, "нет перевода: {name:?}");
            }
            assert!(map.svg_file.is_some() && map.tiles.is_none(), "карта {} осталась картинками", map.id);
            if let Some(file) = &map.svg_file {
                check_svg(map, &fs::read(format!("data/svg/{file}")).expect(file)).unwrap();
                let svg = fs::read_to_string(format!("data/svg/{file}")).unwrap();
                for layer in map.floors.iter().filter_map(|f| f.svg_layer.as_ref()) {
                    assert!(svg.contains(&format!("id=\"{layer}\"")), "{}: нет этажа {layer}", map.id);
                }
            }
        }
        let files = fs::read_dir("data/svg").unwrap().count();
        assert_eq!(files, configs.iter().filter(|c| c.svg_file.is_some()).count(), "лишние SVG");
    }

    #[test]
    fn hidden_and_own_extracts() {
        let (data, content) = (compact(), Content::load(Path::new("data")));
        assert_eq!(content.hidden.len(), 14);
        let has = |map: &str, faction: &str, name: &str| data.maps[map].extracts.iter().any(|e| e.faction == faction && e.name.en == name);
        for h in &content.hidden {
            assert!(has(&h.map, &h.faction, &h.name) && !h.reason.is_empty(), "нет такого выхода, строку можно убрать: {h:?}");
            assert!(!content.view(&h.map, data.maps[&h.map].clone()).extracts.iter().any(|e| e.extract.name.en == h.name && e.extract.faction == h.faction));
        }
        // Своё место нужно, пока его нет в источнике
        for o in &content.own {
            assert!(!has(&o.map, &o.extract.faction, &o.extract.name.en) && o.error > 0.0);
            assert!(content.view(&o.map, data.maps[&o.map].clone()).extracts.iter().any(|e| e.error == Some(o.error)));
        }
        assert!(content.view("customs", data.maps["customs"].clone()).extracts.iter().any(|e| e.extract.name.en == "Old Road Gate"));
        // Тёзки на других картах остаются
        let shown = |map: &str, name: &str| content.view(map, data.maps[map].clone()).extracts.iter().any(|e| e.extract.name.ru.contains(name));
        assert!(shown("woods", "Блокпост ВС РФ") && shown("ground-zero", "Блокпост Диких") && shown("reserve", "Спуск со скалы"));
    }

    /// За машину просят 5 000 ₽, цену источника не показываем нигде. Сезонные машины ООН берут евро, сколько, неизвестно. Вертолёт на Ледоколе остаётся как есть
    #[test]
    fn car_prices() {
        let (data, content) = (compact(), Content::load(Path::new("data")));
        let mut cars = 0;
        for (id, map) in &data.maps {
            let base = configs().into_iter().find(|m| m.alts.contains(id)).map_or(id.clone(), |m| m.id);
            for e in content.view(&base, map.clone()).extracts {
                let shown = serde_json::to_string(&e).unwrap();
                assert!(!["20 000", "20\u{a0}000", "20,000", "20000", "40 000", "40\u{a0}000", "40,000", "40000", "разные цены"].iter().any(|p| shown.contains(p)), "{id}: {shown}");
                if e.extract.name.en.contains("V-Ex") && !e.extract.name.en.starts_with("UN ") {
                    cars += 1;
                    assert!(shown.contains("5\u{a0}000\u{a0}₽") && e.extract.item.as_ref().is_some_and(|i| i.count == 5000), "{id}: {shown}");
                }
            }
        }
        assert_eq!(cars, 7, "шесть карт и второй Эпицентр");
        let ship = content.view("icebreaker", data.maps["icebreaker"].clone());
        assert!(ship.extracts.iter().any(|e| e.extract.item.as_ref().is_some_and(|i| i.count == 2400)));
    }

    #[test]
    fn every_condition_belongs_to_an_extract() {
        let (data, content) = (compact(), Content::load(Path::new("data")));
        assert!(content.conditions.len() > 60);
        let mut seen = BTreeSet::new();
        for c in &content.conditions {
            let what = format!("{} / {}", c.map, c.name);
            assert!(seen.insert((c.map.clone(), c.name.clone(), c.faction.clone())), "повтор: {what}");
            assert!(c.wiki.starts_with("https://escapefromtarkov.fandom.com/wiki/") && c.revid > 0, "{what}");
            assert!(c.checked.len() == 10, "{what}");
            assert!(!c.note.steps.is_empty() || !c.note.facts.is_empty(), "{what}");
            assert!(c.note.steps.len() <= 3, "в карточке помещается три шага: {what}");
            for text in c.note.steps.iter().map(|s| &s.text).chain(&c.note.facts) {
                assert!(!text.ru.is_empty() && !text.en.is_empty(), "{what}");
                assert!(!text.en.chars().any(|c| ('а'..='я').contains(&c)), "{what}: {}", text.en);
            }
            let found = match c.kind {
                Kind::Extract => data.maps[&c.map].extracts.iter().any(|e| c.is_for(&c.map, e)),
                Kind::Transit => c.name == "*" || data.maps[&c.map].transits.iter().any(|t| t.target.as_ref() == Some(&c.name)),
                Kind::Map => data.maps.contains_key(&c.map),
            };
            assert!(found, "нет такого выхода: {what}");
        }
        // Предмет, который назвал источник, не должен остаться без объяснения
        for (id, map) in &data.maps {
            let base = configs().into_iter().find(|m| m.alts.contains(id)).map_or(id.clone(), |m| m.id);
            for e in map.extracts.iter().filter(|e| e.item.is_some()) {
                assert!(content.conditions.iter().any(|c| c.is_for(&base, e)), "{id}: {}", e.name.ru);
            }
        }
    }

    #[test]
    fn every_photo_is_attached_or_rejected() {
        let (data, content, raw) = (compact(), Content::load(Path::new("data")), json("photos.json"));
        assert!(content.photos.len() > 100);
        for p in &content.photos {
            let map = &data.maps[&p.map];
            let found = match p.kind {
                Kind::Extract => p.factions.iter().all(|f| map.extracts.iter().any(|e| e.name.en == p.name && e.faction == *f)),
                _ => map.transits.iter().any(|t| t.target.as_ref() == Some(&p.name)),
            };
            assert!(found, "{} / {}", p.map, p.name);
            for file in [format!("{}.webp", p.file), format!("{}.thumb.webp", p.file)] {
                assert!(fs::read(format!("data/photos/{file}")).expect(&file).starts_with(b"RIFF"), "{file}");
            }
        }
        let used: BTreeSet<_> = content.photos.iter().map(|p| &p.file).collect();
        assert_eq!(fs::read_dir("data/photos").unwrap().count(), used.len() * 2, "лишние фото");
        let rejected = raw["rejected"].as_array().unwrap();
        assert!(rejected.iter().all(|r| r["reason"].as_str().is_some_and(|s| !s.is_empty())));

        // Оригиналы есть только на компьютере автора
        let known = |id: &str| {
            [&raw["photos"], &raw["rejected"]].iter().any(|l| l.as_array().unwrap().iter().any(|p| p["source"] == id))
        };
        for folder in fs::read_dir("../../tarkov-database/extarction-image").into_iter().flatten().flatten() {
            for file in fs::read_dir(folder.path()).into_iter().flatten().flatten() {
                let name = file.file_name().into_string().unwrap();
                let id = format!("1/extarction-image/{}/{name}", folder.file_name().to_string_lossy());
                assert!(name.ends_with(".md") || known(&id), "снимок не разобран, запустите npm run photos:update: {id}");
            }
        }
    }

    #[test]
    fn variants_use_conditions_of_the_main_map() {
        let content = Content::load(Path::new("data"));
        let view = content.view("factory", compact().maps["night-factory"].clone());
        let cellars = view.extracts.iter().find(|e| e.extract.name.en == "Cellars").unwrap();
        assert!(cellars.note.as_ref().unwrap().steps[0].icon == "key" && cellars.photo.is_some());
        assert!(view.extracts.iter().any(|e| e.kind == "secret"));
        let lab = view.transits.iter().find(|t| t.transit.target.as_deref() == Some("the-lab")).unwrap();
        let note = lab.note.as_ref().unwrap();
        assert_eq!((note.steps.len(), note.facts.len()), (1, 2), "своё условие и общее для переходов");
    }
}
