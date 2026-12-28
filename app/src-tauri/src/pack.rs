//! Пакет больших карт: один файл с кусками рисунков (`npm run maps:pack`). Формат описан в `scripts/pack.mjs`.
//! В память читается только указатель, сами куски берутся прямо из файла.

use serde::Deserialize;
use std::fs::File;
use std::io::{self, Read};
use std::os::windows::fs::FileExt;
use std::path::{Path, PathBuf};

pub const NAME: &str = "tarkov-info-maps.pack";
const RECORD: usize = 24;
const MAX_HEAD: u32 = 1 << 20;
const MAX_TILES: usize = 1 << 21;

#[derive(Deserialize)]
struct Layer {
    map: String,
    /// None: основной этаж
    floor: Option<String>,
    /// Самый крупный масштаб в пакете
    max: u8,
}

#[derive(Deserialize)]
struct Head {
    built: String,
    layers: Vec<Layer>,
    count: usize,
}

pub struct Pack {
    pub path: PathBuf,
    pub built: String,
    pub bytes: u64,
    file: File,
    layers: Vec<Layer>,
    /// Записи как в файле: отсортированы по слою, масштабу, x, y
    index: Vec<u8>,
}

pub enum Tile {
    Found(Vec<u8>),
    /// Кусок пустой или такого слоя в пакете нет
    Missing,
}

fn bad(why: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, why)
}

impl Pack {
    pub fn open(path: &Path) -> io::Result<Pack> {
        let mut file = File::open(path)?;
        let bytes = file.metadata()?.len();
        let mut start = [0u8; 12];
        file.read_exact(&mut start)?;
        if &start[..8] != b"TIPACK1\n" {
            return Err(bad("это не пакет карт"));
        }
        let size = u32::from_le_bytes(start[8..].try_into().unwrap());
        if size > MAX_HEAD {
            return Err(bad("слишком большой заголовок"));
        }
        let mut head = vec![0u8; size as usize];
        file.read_exact(&mut head)?;
        let head: Head = serde_json::from_slice(&head)?;
        if head.count > MAX_TILES {
            return Err(bad("слишком много кусков"));
        }
        let mut index = vec![0u8; head.count * RECORD];
        file.read_exact(&mut index)?;
        let pack = Pack { path: path.to_owned(), built: head.built, bytes, file, layers: head.layers, index };
        // Файл могли скопировать не до конца
        let end = (0..head.count).map(|i| pack.place(i)).map(|(from, len)| from + len as u64).max().unwrap_or(0);
        if end > bytes {
            return Err(bad("файл неполный"));
        }
        Ok(pack)
    }

    fn key(&self, i: usize) -> (u16, u16, u32, u32) {
        let r = &self.index[i * RECORD..];
        let short = |at: usize| u16::from_le_bytes(r[at..at + 2].try_into().unwrap());
        let long = |at: usize| u32::from_le_bytes(r[at..at + 4].try_into().unwrap());
        (short(0), short(2), long(4), long(8))
    }

    fn place(&self, i: usize) -> (u64, u32) {
        let r = &self.index[i * RECORD + 12..];
        (u64::from_le_bytes(r[..8].try_into().unwrap()), u32::from_le_bytes(r[8..12].try_into().unwrap()))
    }

    /// Какие слои есть: (карта, этаж, самый крупный масштаб)
    pub fn layers(&self) -> impl Iterator<Item = (&str, Option<&str>, u8)> {
        self.layers.iter().map(|l| (l.map.as_str(), l.floor.as_deref(), l.max))
    }

    pub fn tile(&self, map: &str, floor: Option<&str>, z: u8, x: u32, y: u32) -> io::Result<Tile> {
        let Some(layer) = self.layers.iter().position(|l| l.map == map && l.floor.as_deref() == floor) else {
            return Ok(Tile::Missing);
        };
        let wanted = (layer as u16, u16::from(z), x, y);
        let (mut low, mut high) = (0, self.index.len() / RECORD);
        while low < high {
            let middle = (low + high) / 2;
            match self.key(middle).cmp(&wanted) {
                std::cmp::Ordering::Less => low = middle + 1,
                std::cmp::Ordering::Greater => high = middle,
                std::cmp::Ordering::Equal => {
                    let (from, len) = self.place(middle);
                    let mut body = vec![0u8; len as usize];
                    let mut done = 0;
                    while done < body.len() {
                        match self.file.seek_read(&mut body[done..], from + done as u64)? {
                            0 => return Err(bad("файл обрезан")),
                            n => done += n,
                        }
                    }
                    return Ok(Tile::Found(body));
                }
            }
        }
        Ok(Tile::Missing)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(cut: usize) -> PathBuf {
        let head = br#"{"built":"2026-12-25","layers":[{"map":"a","floor":null,"max":3},{"map":"a","floor":"2nd","max":3}],"count":3}"#;
        let start = 12 + head.len() + 3 * RECORD;
        let mut out = b"TIPACK1\n".to_vec();
        out.extend((head.len() as u32).to_le_bytes());
        out.extend(head);
        for (layer, z, x, y, from, len) in [(0u16, 1u16, 0u32, 0u32, 0usize, 3u32), (0, 1, 0, 1, 3, 2), (1, 2, 5, 6, 0, 3)] {
            out.extend(layer.to_le_bytes());
            out.extend(z.to_le_bytes());
            out.extend(x.to_le_bytes());
            out.extend(y.to_le_bytes());
            out.extend(((start + from) as u64).to_le_bytes());
            out.extend(len.to_le_bytes());
        }
        out.extend(b"onetw");
        out.truncate(out.len() - cut);
        let path = std::env::temp_dir().join(format!("tarkov-info-{}-{cut}.pack", std::process::id()));
        std::fs::write(&path, out).unwrap();
        path
    }

    #[test]
    fn finds_tiles() {
        let path = sample(0);
        let pack = Pack::open(&path).unwrap();
        let get = |floor, z, x, y| match pack.tile("a", floor, z, x, y).unwrap() {
            Tile::Found(b) => String::from_utf8(b).unwrap(),
            Tile::Missing => "-".into(),
        };
        assert_eq!([get(None, 1, 0, 0), get(None, 1, 0, 1), get(Some("2nd"), 2, 5, 6)], ["one", "tw", "one"]);
        assert_eq!([get(None, 1, 1, 0), get(Some("3rd"), 2, 5, 6)], ["-", "-"]);
        drop(pack);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn refuses_broken_files() {
        for cut in [1, 40] {
            let path = sample(cut);
            assert!(Pack::open(&path).is_err());
            std::fs::remove_file(path).unwrap();
        }
    }

    /// Настоящий пакет есть только на компьютере автора
    #[test]
    fn real_pack_covers_floors() {
        let Ok(pack) = Pack::open(Path::new("../..").join(NAME).as_path()) else { return };
        // Остальные карты нарисованы целиком, картинками остались только эти этажи
        for (map, floor) in [("customs", "4th Floor"), ("reserve", "2nd Floor"), ("reserve", "5th Floor")] {
            assert!(pack.layers().any(|(m, f, max)| m == map && f == Some(floor) && max >= 5), "{map} {floor}");
        }
        assert!(pack.bytes < 150 << 20);
    }
}
