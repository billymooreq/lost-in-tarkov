//! Журнал в файле: у собранной программы нет консоли. Пишем сюда всё, что пропустили или не поняли.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_BYTES: u64 = 512 * 1024;
static FILE: OnceLock<Mutex<File>> = OnceLock::new();

pub fn init(path: &Path) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    // Журнал не должен расти бесконечно: старый просто начинаем заново
    let too_big = fs::metadata(path).is_ok_and(|m| m.len() > MAX_BYTES);
    let file = OpenOptions::new().create(true).write(true).append(!too_big).truncate(too_big).open(path);
    if let Ok(file) = file {
        let _ = FILE.set(Mutex::new(file));
    }
}

pub fn write(message: impl AsRef<str>) {
    let line = format!("{} {}", timestamp(now()), message.as_ref());
    eprintln!("{line}");
    if let Some(file) = FILE.get() {
        let _ = writeln!(file.lock().unwrap(), "{line}");
    }
}

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Секунды Unix в `2026-12-24 01:35:01Z`
fn timestamp(seconds: u64) -> String {
    let (days, rest) = ((seconds / 86400) as i64, seconds % 86400);
    // Алгоритм civil_from_days Говарда Хиннанта
    let z = days + 719_468;
    let era = z / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year}-{month:02}-{day:02} {:02}:{:02}:{:02}Z", rest / 3600, rest / 60 % 60, rest % 60)
}

#[cfg(test)]
mod tests {
    #[test]
    fn formats_time() {
        assert_eq!(super::timestamp(0), "1970-01-01 00:00:00Z");
        assert_eq!(super::timestamp(1_798_076_101), "2026-12-24 01:35:01Z");
        assert_eq!(super::timestamp(1_709_208_000), "2024-02-29 12:00:00Z");
    }
}
