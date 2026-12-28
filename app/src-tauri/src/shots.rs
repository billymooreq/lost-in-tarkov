//! Фото и большие карты: пакеты, поставленные вместе с программой. Пакет карт можно указать и свой.

use crate::album::{self, Album};
use crate::log;
use crate::pack::{self, Pack};
use crate::store::{read_json, write_atomic};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
struct Prefs {
    pack: Option<PathBuf>,
}

#[derive(Default, Clone)]
struct Packs {
    maps: Option<Arc<Pack>>,
    album: Option<Arc<Album>>,
}

pub struct Shots {
    /// Пакеты, поставленные вместе с программой
    own: PathBuf,
    prefs_file: PathBuf,
    prefs: RwLock<Prefs>,
    packs: RwLock<Packs>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackInfo {
    path: PathBuf,
    built: String,
    bytes: u64,
    layers: Vec<PackLayer>,
}

#[derive(Serialize)]
pub struct PackLayer {
    map: String,
    floor: Option<String>,
    max: u8,
}

#[derive(Serialize)]
pub struct Status {
    pack: Option<PackInfo>,
    /// Размер пакета фото квестов
    photos: Option<u64>,
    /// Пакеты пришли вместе с программой: выбирать ничего не надо
    complete: bool,
}

fn open_pack(path: &Path) -> Option<Arc<Pack>> {
    if !path.is_file() {
        return None;
    }
    Pack::open(path).inspect_err(|e| log::write(format!("пакет карт {}: {e}", path.display()))).ok().map(Arc::new)
}

fn open_album(path: &Path) -> Option<Arc<Album>> {
    if !path.is_file() {
        return None;
    }
    Album::open(path).inspect_err(|e| log::write(format!("пакет фото {}: {e}", path.display()))).ok().map(Arc::new)
}

/// Сначала пакет программы: он той же версии. Потом выбранный файл
fn packs(own: &Path, prefs: &Prefs) -> Packs {
    Packs { maps: open_pack(&own.join(pack::NAME)).or_else(|| prefs.pack.as_deref().and_then(open_pack)), album: open_album(&own.join(album::NAME)) }
}

impl Shots {
    pub fn open(root: &Path, own: &Path) -> Self {
        let prefs_file = root.join("prefs.json");
        let prefs: Prefs = read_json(&prefs_file).unwrap_or_default();
        Shots { own: own.to_owned(), prefs_file, packs: RwLock::new(packs(own, &prefs)), prefs: RwLock::new(prefs) }
    }

    /// false: это не пакет
    pub fn set_pack(&self, file: PathBuf) -> bool {
        if open_pack(&file).is_none() {
            return false;
        }
        let mut prefs = self.prefs.write().unwrap();
        prefs.pack = Some(file);
        *self.packs.write().unwrap() = packs(&self.own, &prefs);
        if let Err(e) = write_atomic(&self.prefs_file, &serde_json::to_vec(&*prefs).unwrap()) {
            log::write(format!("не удалось сохранить настройки: {e}"));
        }
        true
    }

    pub fn status(&self) -> Status {
        let packs = self.packs.read().unwrap();
        Status {
            photos: packs.album.as_ref().map(|a| a.bytes),
            complete: self.own.join(pack::NAME).is_file() && self.own.join(album::NAME).is_file(),
            pack: packs.maps.as_ref().map(|p| PackInfo {
                path: p.path.clone(),
                built: p.built.clone(),
                bytes: p.bytes,
                layers: p.layers().map(|(map, floor, max)| PackLayer { map: map.into(), floor: floor.map(Into::into), max }).collect(),
            }),
        }
    }

    pub fn pack(&self) -> Option<Arc<Pack>> {
        self.packs.read().unwrap().maps.clone()
    }

    /// Фото квеста `3/квест/01` или места `2/фото/…`, целиком или уменьшенное. Обложки бывают только маленькие
    pub fn photo(&self, name: &str, small: bool) -> Option<Vec<u8>> {
        let album = self.packs.read().unwrap().album.clone()?;
        if small || name.ends_with("/cover") { album.photo(&format!("{name}?s")) } else { album.photo(name) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn old_folder_setting_is_harmless() {
        let root = std::env::temp_dir().join(format!("tarkov-info-shots-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        // Настройки прежних версий с выбранной папкой
        fs::write(root.join("prefs.json"), r#"{"images":"C:/tarkov-database","pack":null}"#).unwrap();
        let shots = Shots::open(&root, &root.join("packs"));
        let status = shots.status();
        assert!(status.pack.is_none() && status.photos.is_none() && !status.complete);
        assert!(shots.photo("3/kvest/01", false).is_none() && shots.photo("3/kvest/01", true).is_none());
        fs::write(root.join("чужой.pack"), "x").unwrap();
        assert!(!shots.set_pack(root.join("нет.pack")) && !shots.set_pack(root.join("чужой.pack")));
        fs::remove_dir_all(root).unwrap();
    }
}
