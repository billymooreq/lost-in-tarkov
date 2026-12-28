//! Прогресс квестов на диске: `progress.json` в папке программы. Что внутри, решает интерфейс.
//! Прежняя версия остаётся рядом: сбой при записи или испорченный файл не отнимут отметки.
//! Источник один на оба окна: у каждого состояния есть номер. Окно, которое отстало, получает свежее и повторяет отметку на нём.

use crate::log;
use crate::store::write_atomic;
use serde::Serialize;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const MAX: usize = 4 * 1024 * 1024;

pub struct Progress {
    file: PathBuf,
    now: Mutex<Now>,
}
/// Что видят окна. Диск мог подвести, а отметка уже стоит
#[derive(Default)]
struct Now {
    rev: u64,
    text: Option<String>,
    read: bool,
}

/// Ответ на запись
#[derive(Serialize, Debug, PartialEq)]
pub struct Saved {
    pub rev: u64,
    /// другое окно успело раньше: вот что стоит сейчас, ничего не записано
    pub newer: Option<String>,
    /// на диск не легло
    pub failed: bool,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Loaded {
    pub text: Option<String>,
    /// Основной файл испорчен, взята копия (или ничего, если и её нет)
    pub recovered: bool,
    pub rev: u64,
}

/// Файл должен быть JSON-объектом
fn check(text: &str) -> bool {
    text.len() <= MAX && serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(text).is_ok()
}

fn read(path: &Path) -> Option<String> {
    fs::read_to_string(path).ok().filter(|t| check(t))
}

impl Progress {
    pub fn new(root: &Path) -> Self {
        let _ = fs::create_dir_all(root);
        Progress { file: root.join("progress.json"), now: Mutex::default() }
    }

    fn copy(&self) -> PathBuf {
        self.file.with_extension("bak")
    }

    pub fn load(&self) -> Loaded {
        let mut now = self.now.lock().unwrap();
        if now.read {
            return Loaded { text: now.text.clone(), recovered: false, rev: now.rev };
        }
        let (text, recovered) = self.from_disk();
        *now = Now { rev: now.rev, text: text.clone(), read: true };
        Loaded { text, recovered, rev: now.rev }
    }

    fn from_disk(&self) -> (Option<String>, bool) {
        if let Some(text) = read(&self.file) {
            return (Some(text), false);
        }
        let broken = self.file.exists();
        let text = read(&self.copy());
        if broken {
            log::write("файл прогресса испорчен, беру копию");
            let _ = fs::rename(&self.file, self.file.with_extension("broken"));
        }
        (text, broken)
    }

    /// `base`: номер состояния, на котором окно сделало отметку
    pub fn save(&self, text: &str, base: u64) -> Saved {
        let mut now = self.now.lock().unwrap();
        if base != now.rev {
            return Saved { rev: now.rev, newer: Some(now.text.clone().unwrap_or_else(|| "{}".into())), failed: false };
        }
        if !check(text) {
            log::write("прогресс не сохранился: это не прогресс");
            return Saved { rev: now.rev, newer: None, failed: true };
        }
        *now = Now { rev: now.rev + 1, text: Some(text.into()), read: true };
        let result = self.write(text);
        if let Err(e) = &result {
            log::write(format!("прогресс не сохранился: {e}"));
        }
        Saved { rev: now.rev, newer: None, failed: result.is_err() }
    }

    fn write(&self, text: &str) -> io::Result<()> {
        if read(&self.file).is_some() {
            fs::copy(&self.file, self.copy())?;
        }
        write_atomic(&self.file, text.as_bytes())
    }
}

/// Чужой файл, который выбрал пользователь
pub fn import(path: &Path) -> Option<String> {
    read(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn survives_a_broken_file() {
        let root = std::env::temp_dir().join(format!("tarkov-info-progress-{}", std::process::id()));
        let p = Progress::new(&root);
        assert_eq!(p.load(), Loaded { text: None, recovered: false, rev: 0 });
        assert_eq!(p.save(r#"{"a":1}"#, 0), Saved { rev: 1, newer: None, failed: false });
        assert_eq!(p.save(r#"{"a":2}"#, 1).rev, 2);
        assert_eq!(p.load(), Loaded { text: Some(r#"{"a":2}"#.into()), recovered: false, rev: 2 });
        assert!(p.save("[1]", 2).failed && p.save("{", 2).failed);

        fs::write(&p.file, "{\"a\":").unwrap();
        let p = Progress::new(&root);
        assert_eq!(p.load(), Loaded { text: Some(r#"{"a":1}"#.into()), recovered: true, rev: 0 });
        // Испорченный файл не затирает копию
        fs::write(&p.file, "").unwrap();
        p.save(r#"{"a":3}"#, 0);
        assert_eq!(read(&p.copy()).unwrap(), r#"{"a":1}"#);
        assert_eq!(Progress::new(&root).load().text.unwrap(), r#"{"a":3}"#);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_window_that_fell_behind_gets_the_fresh_state() {
        let root = std::env::temp_dir().join(format!("tarkov-info-two-{}", std::process::id()));
        let p = Progress::new(&root);
        p.load();
        assert_eq!(p.save(r#"{"main":1}"#, 0).rev, 1);
        // Второе окно ещё не знает об отметке первого
        assert_eq!(p.save(r#"{"map":1}"#, 0), Saved { rev: 1, newer: Some(r#"{"main":1}"#.into()), failed: false });
        assert_eq!(p.save(r#"{"main":1,"map":1}"#, 1).rev, 2);
        assert_eq!(read(&p.file).unwrap(), r#"{"main":1,"map":1}"#);
        fs::remove_dir_all(root).unwrap();
    }
}
