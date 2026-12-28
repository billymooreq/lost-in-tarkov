//! Фото квестов: один файл `tarkov-info-photos.pack` (`npm run photos:pack`). Формат описан в `scripts/photos-pack.mjs`.
//! В памяти только указатель, сами снимки читаются из файла по одному.

use serde::Deserialize;
use std::fs::File;
use std::io::{self, Read};
use std::os::windows::fs::FileExt;
use std::path::Path;

pub const NAME: &str = "tarkov-info-photos.pack";
const RECORD: usize = 20;
const MAX_HEAD: u32 = 1 << 16;
const MAX_PHOTOS: usize = 1 << 18;

#[derive(Deserialize)]
struct Head {
    count: usize,
}

pub struct Album {
    pub bytes: u64,
    file: File,
    /// Записи по возрастанию хеша имени
    index: Vec<u8>,
}

fn bad(why: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, why)
}

/// FNV-1a: тот же способ, что в скрипте сборки
fn hash(name: &str) -> u64 {
    name.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3))
}

impl Album {
    pub fn open(path: &Path) -> io::Result<Album> {
        let mut file = File::open(path)?;
        let bytes = file.metadata()?.len();
        let mut start = [0u8; 12];
        file.read_exact(&mut start)?;
        if &start[..8] != b"TIPHOT1\n" {
            return Err(bad("это не пакет фото"));
        }
        let size = u32::from_le_bytes(start[8..].try_into().unwrap());
        if size > MAX_HEAD {
            return Err(bad("слишком большой заголовок"));
        }
        let mut head = vec![0u8; size as usize];
        file.read_exact(&mut head)?;
        let head: Head = serde_json::from_slice(&head)?;
        if head.count > MAX_PHOTOS {
            return Err(bad("слишком много фото"));
        }
        let mut index = vec![0u8; head.count * RECORD];
        file.read_exact(&mut index)?;
        let album = Album { bytes, file, index };
        // Файл могли скопировать не до конца
        let end = (0..head.count).map(|i| album.record(i)).map(|(_, from, len)| from.saturating_add(u64::from(len))).max().unwrap_or(0);
        if end > bytes {
            return Err(bad("файл неполный"));
        }
        Ok(album)
    }

    fn record(&self, i: usize) -> (u64, u64, u32) {
        let r = &self.index[i * RECORD..][..RECORD];
        (u64::from_le_bytes(r[..8].try_into().unwrap()), u64::from_le_bytes(r[8..16].try_into().unwrap()), u32::from_le_bytes(r[16..].try_into().unwrap()))
    }

    /// Снимок по имени. У уменьшенного к имени добавлено `?s`
    pub fn photo(&self, name: &str) -> Option<Vec<u8>> {
        let wanted = hash(name);
        let (mut low, mut high) = (0, self.index.len() / RECORD);
        while low < high {
            let middle = (low + high) / 2;
            let (found, from, len) = self.record(middle);
            match found.cmp(&wanted) {
                std::cmp::Ordering::Less => low = middle + 1,
                std::cmp::Ordering::Greater => high = middle,
                std::cmp::Ordering::Equal => {
                    let mut body = vec![0u8; len as usize];
                    let mut done = 0;
                    while done < body.len() {
                        match self.file.seek_read(&mut body[done..], from + done as u64) {
                            Ok(n) if n > 0 => done += n,
                            _ => return None,
                        }
                    }
                    return Some(body);
                }
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(cut: usize) -> std::path::PathBuf {
        let mut names = ["3/a/01", "3/a/01?s", "2/фото/б.webp"].map(|n| (hash(n), n));
        names.sort();
        let head = format!(r#"{{"built":"2026-12-25","digest":"x","count":{}}}"#, names.len());
        let start = 12 + head.len() + names.len() * RECORD;
        let mut out = b"TIPHOT1\n".to_vec();
        out.extend((head.len() as u32).to_le_bytes());
        out.extend(head.as_bytes());
        let mut from = start as u64;
        for (h, n) in names {
            out.extend(h.to_le_bytes());
            out.extend(from.to_le_bytes());
            out.extend((n.len() as u32).to_le_bytes());
            from += n.len() as u64;
        }
        for (_, n) in names {
            out.extend(n.as_bytes());
        }
        out.truncate(out.len() - cut);
        let path = std::env::temp_dir().join(format!("tarkov-info-album-{}-{cut}.pack", std::process::id()));
        std::fs::write(&path, out).unwrap();
        path
    }

    #[test]
    fn finds_photos_by_name() {
        let path = sample(0);
        let album = Album::open(&path).unwrap();
        for name in ["3/a/01", "3/a/01?s", "2/фото/б.webp"] {
            assert_eq!(album.photo(name).unwrap(), name.as_bytes());
        }
        assert!(album.photo("3/a/02").is_none());
        drop(album);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn refuses_broken_files() {
        for cut in [1, 60] {
            let path = sample(cut);
            assert!(Album::open(&path).is_err());
            std::fs::remove_file(path).unwrap();
        }
    }
}
