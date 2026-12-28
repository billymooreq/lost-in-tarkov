//! Два окна: основное и отдельная карта. Здесь лежит то, что у них общее.
//!
//! Почта: окно оставляет другому записку и зовёт его. Записка одного вида заменяет прежнюю, поэтому после двадцати
//! просьб подряд выполнится последняя. Спящее окно не будим зря: проснётся и прочитает само.

use crate::log;
use crate::store::write_atomic;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const MAIN: &str = "main";
pub const MAP: &str = "map";
const MAX: usize = 4 * 1024 * 1024;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Letter {
    #[serde(skip)]
    n: u64,
    pub kind: String,
    pub body: Value,
}

#[derive(Default)]
pub struct Mail {
    last: u64,
    boxes: HashMap<(String, String), Letter>,
}

impl Mail {
    pub fn put(&mut self, to: &str, kind: &str, body: Value) {
        self.last += 1;
        self.boxes.insert((to.into(), kind.into()), Letter { n: self.last, kind: kind.into(), body });
    }
    /// Забрать всё, что пришло окну, по порядку
    pub fn take(&mut self, to: &str) -> Vec<Letter> {
        let mut found: Vec<Letter> = self.boxes.extract_if(|(who, _), _| who == to).map(|(_, l)| l).collect();
        found.sort_by_key(|l| l.n);
        found
    }
}

/// Что помним об отдельном окне карты между запусками
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Apart {
    pub open: bool,
    /// поверх всех окон
    pub pinned: bool,
    pub maximized: bool,
    /// x, y, ширина, высота в точках экрана
    pub rect: Option<[i32; 4]>,
    /// какая карта открыта и где: понимает только интерфейс
    pub view: Value,
}

/// Файлы с открытым: вкладки и окно карты. Испорченный файл просто не читаем
pub struct Session {
    tabs: PathBuf,
    window: PathBuf,
    pub mail: Mutex<Mail>,
    pub apart: Mutex<Apart>,
}

impl Session {
    pub fn open(root: &Path) -> Self {
        let _ = fs::create_dir_all(root);
        let window = root.join("window.json");
        let apart = fs::read_to_string(&window).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        Session { tabs: root.join("tabs.json"), window, mail: Mutex::default(), apart: Mutex::new(apart) }
    }

    pub fn tabs(&self) -> Option<String> {
        fs::read_to_string(&self.tabs).ok().filter(|t| t.len() <= MAX)
    }
    pub fn save_tabs(&self, text: &str) {
        if text.len() > MAX || serde_json::from_str::<serde_json::Map<String, Value>>(text).is_err() {
            return log::write("вкладки не сохранены: это не JSON");
        }
        if let Err(e) = write_atomic(&self.tabs, text.as_bytes()) {
            log::write(format!("вкладки не сохранены: {e}"));
        }
    }
    pub fn save_window(&self) {
        let text = serde_json::to_vec(&*self.apart.lock().unwrap()).unwrap();
        if let Err(e) = write_atomic(&self.window, &text) {
            log::write(format!("место окна карты не сохранено: {e}"));
        }
    }
}

/// Место на экране: если монитора больше нет или окно за краем, None
pub fn fitting(rect: [i32; 4], monitors: &[[i32; 4]]) -> Option<[i32; 4]> {
    let [x, y, w, h] = rect;
    // За полосу сверху окно таскают: она должна быть видна
    let [cx, cy] = [x + w / 2, y + 16];
    let fits = monitors.iter().any(|&[mx, my, mw, mh]| cx >= mx && cx < mx + mw && cy >= my && cy < my + mh);
    (fits && w >= 300 && h >= 200).then_some(rect)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn the_last_letter_of_a_kind_wins() {
        let mut mail = Mail::default();
        for i in 0..20 {
            mail.put(MAP, "show", json!(i));
        }
        mail.put(MAP, "follow", json!("q"));
        mail.put(MAIN, "open", json!("x"));
        let bodies = |letters: Vec<Letter>| letters.into_iter().map(|l| l.body).collect::<Vec<_>>();
        assert_eq!(bodies(mail.take(MAP)), [json!(19), json!("q")]);
        assert!(mail.take(MAP).is_empty());
        assert_eq!(bodies(mail.take(MAIN)), [json!("x")]);
    }

    #[test]
    fn a_window_on_a_missing_monitor_moves_back() {
        let one = [[0, 0, 1920, 1080]];
        let two = [[0, 0, 1920, 1080], [1920, 0, 1920, 1080]];
        assert_eq!(fitting([2000, 100, 900, 700], &two), Some([2000, 100, 900, 700]));
        assert_eq!(fitting([2000, 100, 900, 700], &one), None);
        assert_eq!(fitting([100, -400, 900, 700], &one), None);
        assert_eq!(fitting([100, 100, 10, 10], &one), None);
    }

    #[test]
    fn broken_files_do_not_stop_the_start() {
        let root = std::env::temp_dir().join(format!("tarkov-info-session-{}", std::process::id()));
        let s = Session::open(&root);
        assert_eq!(s.tabs(), None);
        s.save_tabs(r#"{"v":1}"#);
        s.save_tabs("[");
        assert_eq!(s.tabs().unwrap(), r#"{"v":1}"#);
        s.apart.lock().unwrap().pinned = true;
        s.save_window();
        assert!(Session::open(&root).apart.lock().unwrap().pinned);
        fs::write(&s.window, "{\"open\":").unwrap();
        assert_eq!(*Session::open(&root).apart.lock().unwrap(), Apart::default());
        fs::remove_dir_all(root).unwrap();
    }
}
