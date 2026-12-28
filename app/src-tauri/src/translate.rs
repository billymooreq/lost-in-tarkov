//! Подстановка переводов: в ответе API вместо текста стоят ключи, а поле
//! `translations` перечисляет JSON-пути строк, которые надо заменить по словарю.
//! Ключ заменяется сразу на оба языка, поэтому интерфейс переключается мгновенно.

use crate::log;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Text {
    pub ru: String,
    pub en: String,
}

impl Text {
    pub fn same(text: impl Into<String>) -> Self {
        let text = text.into();
        Text { ru: text.clone(), en: text }
    }

    /// Уже переведённое значение. Если источник не перечислил путь в `translations`,
    /// здесь останется строка: показываем её в читаемом виде.
    pub fn from_value(value: &Value) -> Self {
        serde_json::from_value(value.clone())
            .unwrap_or_else(|_| Text::same(readable(value.as_str().unwrap_or_default())))
    }
}

pub struct Dictionaries<'a> {
    pub ru: &'a Map<String, Value>,
    pub en: &'a Map<String, Value>,
}

impl Dictionaries<'_> {
    /// Русский, если его нет, английский. None: нет ни в одном словаре.
    pub fn find(&self, key: &str) -> Option<Text> {
        let get = |dict: &Map<String, Value>| {
            dict.get(key).and_then(Value::as_str).filter(|s| !s.trim().is_empty()).map(str::to_owned)
        };
        match (get(self.ru), get(self.en)) {
            (Some(ru), Some(en)) => Some(Text { ru, en }),
            (None, Some(en)) => Some(Text::same(en)),
            // Английского нет: показывать русский в английском интерфейсе не просили
            (Some(ru), None) => {
                log::write(format!("нет английского текста: {key}"));
                Some(Text { ru, en: readable(key) })
            }
            (None, None) => None,
        }
    }

    fn text(&self, key: &str) -> Text {
        self.find(key).unwrap_or_else(|| {
            log::write(format!("нет перевода: {key}"));
            Text::same(readable(key))
        })
    }
}

/// Читаемое имя из ключа: `ex_customs_new-gate` → `Ex customs new gate`.
pub fn readable(key: &str) -> String {
    let key = ["_DESC", "_NAME", " Name", " ShortName"]
        .iter()
        .find_map(|suffix| key.strip_suffix(suffix))
        .unwrap_or(key);
    let words: Vec<&str> = key.split(['_', '-', ' ']).filter(|w| !w.is_empty()).collect();
    let text = words.join(" ");
    let mut chars = text.chars();
    chars.next().map_or_else(String::new, |c| c.to_uppercase().chain(chars).collect())
}

#[derive(Debug, PartialEq)]
enum Segment {
    Key(String),
    /// `*` для объекта и `[*]` для массива
    Any,
}

fn parse_path(path: &str) -> Vec<Segment> {
    let mut segments = Vec::new();
    for part in path.trim_start_matches('$').split('.') {
        let mut rest = part;
        if let Some(bracket) = part.find('[') {
            push_key(&mut segments, &part[..bracket]);
            rest = &part[bracket..];
            while let Some(end) = rest.find(']') {
                push_key(&mut segments, rest[1..end].trim_matches(['\'', '"']));
                rest = &rest[end + 1..];
            }
        } else {
            push_key(&mut segments, rest);
        }
    }
    segments
}

fn push_key(segments: &mut Vec<Segment>, key: &str) {
    match key {
        "" => {}
        "*" => segments.push(Segment::Any),
        key => segments.push(Segment::Key(key.to_owned())),
    }
}

fn walk(value: &mut Value, path: &[Segment], dicts: &Dictionaries) {
    let Some((head, tail)) = path.split_first() else {
        if let Value::String(key) = value {
            let text = dicts.text(key);
            *value = json!(text);
        }
        return;
    };
    match (head, value) {
        (Segment::Key(key), Value::Object(object)) => {
            if let Some(child) = object.get_mut(key) {
                walk(child, tail, dicts);
            }
        }
        (Segment::Key(key), Value::Array(items)) => {
            if let Some(child) = key.parse::<usize>().ok().and_then(|i| items.get_mut(i)) {
                walk(child, tail, dicts);
            }
        }
        (Segment::Any, Value::Object(object)) => {
            object.values_mut().for_each(|child| walk(child, tail, dicts));
        }
        (Segment::Any, Value::Array(items)) => {
            items.iter_mut().for_each(|child| walk(child, tail, dicts));
        }
        _ => {}
    }
}

/// Заменяет ключи на текст во всех местах, перечисленных в `root.translations`.
/// Пути, которые не начинаются ни с одного из `prefixes`, пропускаются.
pub fn apply(root: &mut Value, dicts: &Dictionaries, prefixes: &[&str]) {
    let paths: Vec<Vec<Segment>> = root["translations"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|path| prefixes.iter().any(|prefix| path.starts_with(prefix)))
        .map(parse_path)
        .collect();
    for path in &paths {
        walk(root, path, dicts);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn apply_with(root: &mut Value, prefixes: &[&str]) {
        let ru = json!({ "m1 Name": "Таможня", "gate": "Ворота", "lever": "Рычаг", "blank": " " });
        let en = json!({ "m1 Name": "Customs", "gate": "Gate", "lever": "Lever", "blank": "Blank", "new_gate": "New Gate" });
        let dicts = Dictionaries { ru: ru.as_object().unwrap(), en: en.as_object().unwrap() };
        apply(root, &dicts, prefixes);
    }

    fn both(ru: &str, en: &str) -> Value {
        json!({ "ru": ru, "en": en })
    }

    #[test]
    fn parses_wildcards_and_indexes() {
        use Segment::*;
        assert_eq!(
            parse_path("$.data.maps.*.extracts[*].name"),
            vec![
                Key("data".into()),
                Key("maps".into()),
                Any,
                Key("extracts".into()),
                Any,
                Key("name".into())
            ]
        );
        assert_eq!(parse_path("$.a[0]['b']"), vec![Key("a".into()), Key("0".into()), Key("b".into())]);
    }

    #[test]
    fn replaces_only_listed_paths_with_both_languages() {
        let mut root = json!({
            "data": { "maps": { "m1": {
                "name": "m1 Name",
                "nameId": "gate",
                "extracts": [{ "name": "gate" }, { "name": "gate" }],
                "enemies": ["lever", "gate"]
            }}},
            "translations": ["$.data.maps.*.name", "$.data.maps.*.extracts[*].name", "$.data.maps.*.enemies[*]"]
        });
        apply_with(&mut root, &["$.data.maps"]);
        let map = &root["data"]["maps"]["m1"];
        assert_eq!(map["name"], both("Таможня", "Customs"));
        assert_eq!(map["extracts"][1]["name"], both("Ворота", "Gate"));
        assert_eq!(map["enemies"], json!([both("Рычаг", "Lever"), both("Ворота", "Gate")]));
        assert_eq!(map["nameId"], "gate", "поле вне списка путей не трогаем");
    }

    #[test]
    fn falls_back_to_english_then_to_readable_name() {
        let mut root = json!({
            "names": ["new_gate", "blank", "ex_customs_pmc_new-road", "tr_customs_port_DESC", null, 5],
            "translations": ["$.names[*]"]
        });
        apply_with(&mut root, &["$"]);
        assert_eq!(root["names"][0], both("New Gate", "New Gate"), "нет русского: берём английский");
        assert_eq!(root["names"][1], both("Blank", "Blank"), "пустая строка не перевод");
        assert_eq!(root["names"][2], both("Ex customs pmc new road", "Ex customs pmc new road"));
        assert_eq!(root["names"][3], both("Tr customs port", "Tr customs port"));
        assert_eq!(root["names"][4], Value::Null);
        assert_eq!(root["names"][5], 5);
    }

    #[test]
    fn skips_paths_outside_prefixes() {
        let mut root = json!({
            "data": { "maps": { "m1": { "name": "m1 Name" } }, "mobs": { "b": { "name": "gate" } } },
            "translations": ["$.data.maps.*.name", "$.data.mobs.*.name", "$.data.maps.*.missing[*].name", 7]
        });
        apply_with(&mut root, &["$.data.maps"]);
        assert_eq!(root["data"]["maps"]["m1"]["name"], both("Таможня", "Customs"));
        assert_eq!(root["data"]["mobs"]["b"]["name"], "gate");
    }

    #[test]
    fn reads_untranslated_value_as_readable_text() {
        assert_eq!(Text::from_value(&json!("old_gate")), Text::same("Old gate"));
        assert_eq!(Text::from_value(&both("а", "b")), Text { ru: "а".into(), en: "b".into() });
    }
}
