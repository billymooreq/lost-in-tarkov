//! Данные программы. Всё приходит вместе с ней (папка `data`), в сеть программа не ходит.

use crate::content::{Content, MapView};
use crate::log;
use crate::mapset::{self, MapConfig};
use crate::model::{self, CatalogEntry, Compact, Source};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// Подложки, прошедшие проверку: границы подогнаны под конкретный файл SVG
#[derive(Serialize, Deserialize, Default, Clone)]
struct Mapset {
    schema: u32,
    maps: Vec<MapConfig>,
}

pub struct Store {
    bundle: PathBuf,
    compact: Compact,
    mapset: Mapset,
    content: Content,
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    let mut file = fs::File::create(&tmp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(&tmp, path)
}

pub fn read_json<T: for<'a> Deserialize<'a>>(path: &Path) -> Option<T> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

impl Store {
    pub fn open(bundle: PathBuf) -> Self {
        let compact: Compact = read_json(&bundle.join("compact.json")).unwrap_or_else(|| {
            log::write("нет данных карт: программа установлена не полностью");
            Compact::default()
        });
        let mapset = read_json(&bundle.join("mapset.json")).unwrap_or_default();
        Store { compact, mapset, content: Content::load(&bundle), bundle }
    }

    pub fn map(&self, id: &str) -> Option<MapView> {
        let data = self.compact.maps.get(id).cloned()?;
        let base = self.mapset.maps.iter().find(|m| m.alts.iter().any(|a| a == id)).map_or(id, |m| &m.id);
        Some(self.content.view(base, data))
    }

    pub fn catalog(&self) -> Vec<CatalogEntry> {
        model::catalog(&self.mapset.maps, Some(&self.compact))
    }

    /// Имя должно быть в списке подложек, поэтому прочитать другой файл нельзя
    pub fn svg(&self, file: &str) -> Option<Vec<u8>> {
        let known = self.mapset.maps.iter().any(|m| m.svg_file.as_deref() == Some(file));
        known.then(|| fs::read(self.bundle.join("svg").join(file)).ok())?
    }

    /// Фото из данных программы: имя из `photos.json` и, для миниатюры, `.thumb`
    pub fn photo(&self, file: &str) -> Option<Vec<u8>> {
        let name = file.strip_suffix(".webp")?;
        let hash = name.strip_suffix(".thumb").unwrap_or(name);
        let known = self.content.photos.iter().any(|p| p.file == hash);
        known.then(|| fs::read(self.bundle.join("photos").join(file)).ok())?
    }

    /// Большие наборы интерфейс получает байтами и только когда они понадобились
    pub fn dataset(&self, name: &str) -> Option<Vec<u8>> {
        ["quests", "tree", "items", "layers", "kinds"].contains(&name).then(|| fs::read(self.bundle.join(format!("{name}.json"))).ok())?
    }

    /// Прохождение одного квеста. Файл целиком в памяти не держим
    pub fn card(&self, id: &str) -> Option<String> {
        self.entry("cards", id)
    }

    /// Где найти предмет, кто продаёт и меняет
    pub fn find(&self, id: &str) -> Option<String> {
        self.entry("finds", id)
    }

    /// Метки одной категории на карте. Полный набор базы, показываем только то, что просит предмет
    pub fn marks(&self, map: &str, category: &str) -> Option<String> {
        #[derive(Deserialize)]
        struct Marks<'a> {
            #[serde(borrow)]
            maps: HashMap<&'a str, HashMap<&'a str, &'a RawValue>>,
        }
        let text = fs::read_to_string(self.bundle.join("marks.json")).ok()?;
        let all: Marks = serde_json::from_str(&text).ok()?;
        all.maps.get(map)?.get(category).map(|raw| raw.get().to_owned())
    }

    /// Всё, что можно включить на карте: вид → точки
    pub fn places(&self, map: &str) -> Option<Vec<u8>> {
        let known = self.mapset.maps.iter().any(|m| m.id == map);
        known.then(|| fs::read(self.bundle.join("places").join(format!("{map}.json"))).ok())?
    }

    fn entry(&self, file: &str, id: &str) -> Option<String> {
        let text = fs::read_to_string(self.bundle.join(format!("{file}.json"))).ok()?;
        let all: HashMap<&str, &RawValue> = serde_json::from_str(&text).ok()?;
        all.get(id).map(|raw| raw.get().to_owned())
    }

    /// Значок предмета или портрет торговца
    pub fn icon(&self, name: &str) -> Option<Vec<u8>> {
        self.picture("icons", name)
    }

    /// Рисунок метки на карте
    pub fn sign(&self, name: &str) -> Option<Vec<u8>> {
        self.picture("signs", name)
    }

    fn picture(&self, dir: &str, name: &str) -> Option<Vec<u8>> {
        let plain = !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
        plain.then(|| fs::read(self.bundle.join(dir).join(format!("{name}.webp"))).ok())?
    }

    pub fn has_map(&self, id: &str, floor: Option<usize>) -> Option<Option<String>> {
        let map = self.mapset.maps.iter().find(|m| m.id == id)?;
        match floor {
            None => Some(None),
            Some(i) => map.floors.get(i).map(|f| Some(f.name.clone())),
        }
    }
}

/// Собирает данные карт из скачанного (`npm run data:update`) и складывает в `target`.
/// `drawn`: наши рисунки карт (`npm run maps:draw`), они важнее чужих картинок.
/// Прежний набор трогаем, только если новый целиком прошёл проверку.
pub fn bundle(raw: &Path, drawn: &Path, target: &Path) -> Result<usize, String> {
    let read = |name: &str| -> Result<Value, String> {
        let body = fs::read(raw.join(format!("{name}.json"))).map_err(|e| format!("{name}: {e}"))?;
        serde_json::from_slice(&body).map_err(|e| format!("{name}: {e}"))
    };
    let mut maps = mapset::parse(&read("mapconfig")?, &mapset::ASSET_PREFIXES)?;
    let mut svgs = Vec::new();
    for map in &mut maps {
        let path = if drawn.join(format!("{}.svg", map.id)).is_file() {
            map.use_drawing();
            drawn.join(format!("{}.svg", map.id))
        } else {
            let Some(url) = &map.svg_url else { continue };
            raw.join("svg").join(url.rsplit('/').next().unwrap_or_default())
        };
        let body = fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        mapset::check_svg(map, &body).map_err(|e| format!("подложка {}: {e}", map.id))?;
        let mut hasher = DefaultHasher::new();
        body.hash(&mut hasher);
        let file = format!("{}-{:016x}.svg", map.id, hasher.finish());
        map.svg_file = Some(file.clone());
        svgs.push((file, body));
    }
    let previous: Option<Compact> = read_json(&target.join("compact.json"));
    let source = Source {
        maps: read("maps")?,
        maps_ru: read("maps_ru")?,
        maps_en: read("maps_en")?,
        items_ru: read("items_ru").ok(),
        items_en: read("items_en").ok(),
    };
    let compact = model::build(source, &maps, previous.as_ref())?;
    let write = |name: &str, body: &[u8]| write_atomic(&target.join(name), body).map_err(|e| format!("{name}: {e}"));
    let dir = target.join("svg");
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for (file, body) in &svgs {
        write(&format!("svg/{file}"), body)?;
    }
    write("compact.json", &serde_json::to_vec(&compact).unwrap())?;
    write("mapset.json", &serde_json::to_vec(&Mapset { schema: model::SCHEMA, maps }).unwrap())?;
    Ok(compact.maps.len())
}

/// Версия 0.2.0 хранила скачанное в `cache`, а до 0.9.3 уменьшенные копии чужих фото лежали в `thumbs`. Теперь это не нужно
pub fn remove_old_cache(root: &Path) {
    for old in ["cache", "thumbs"].map(|name| root.join(name)).iter().filter(|dir| dir.is_dir()) {
        match fs::remove_dir_all(old) {
            Ok(()) => log::write("старый кеш удалён"),
            Err(e) => log::write(format!("старый кеш не удалился: {e}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serves_only_known_files() {
        let store = Store::open("data".into());
        assert!(store.svg("../compact.json").is_none());
        assert!(store.photo("../compact.json").is_none());
        assert!(store.dataset("compact").is_none() && store.dataset("../data/quests").is_none());
        assert!(store.dataset("quests").is_some() && store.dataset("tree").is_some());
        assert!(store.dataset("items").is_some() && store.dataset("layers").is_some());
        assert!(store.card("anesteziya").unwrap().contains("\"blocks\""));
        assert!(store.card("нет такого").is_none());
        assert!(store.icon("trader-prapor").is_some());
        assert!(store.icon("../quests").is_none() && store.icon("").is_none());
    }

    #[test]
    fn old_cache_goes_settings_stay() {
        let root = std::env::temp_dir().join(format!("tarkov-info-old-{}", std::process::id()));
        fs::create_dir_all(root.join("cache/tiles/maps")).unwrap();
        fs::write(root.join("cache/tiles/maps/1.png"), "x").unwrap();
        fs::create_dir_all(root.join("thumbs")).unwrap();
        fs::write(root.join("thumbs/1.jpg"), "x").unwrap();
        fs::write(root.join("prefs.json"), "{}").unwrap();
        remove_old_cache(&root);
        assert!(!root.join("cache").exists() && !root.join("thumbs").exists() && root.join("prefs.json").exists());
        fs::remove_dir_all(root).unwrap();
    }
}
