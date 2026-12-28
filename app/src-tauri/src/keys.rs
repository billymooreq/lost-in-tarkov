//! Клавиши «режима рейда»: как они записаны в настройках и как их просят у Windows.
//! В настройках физическая клавиша, как её называет страница: `KeyM`, `Ctrl+Comma`.

use windows::Win32::UI::Input::KeyboardAndMouse::{
    MapVirtualKeyW, HOT_KEY_MODIFIERS, MAPVK_VSC_TO_VK, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT,
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Chord {
    ctrl: bool,
    alt: bool,
    shift: bool,
    code: String,
}

/// Буквы, цифры и знаки: место на клавиатуре. Раскладка русская или английская, клавиша одна
const PLACES: [(&str, u32); 48] = [
    ("Digit1", 0x02), ("Digit2", 0x03), ("Digit3", 0x04), ("Digit4", 0x05), ("Digit5", 0x06), ("Digit6", 0x07), ("Digit7", 0x08), ("Digit8", 0x09),
    ("Digit9", 0x0a), ("Digit0", 0x0b), ("Minus", 0x0c), ("Equal", 0x0d), ("KeyQ", 0x10), ("KeyW", 0x11), ("KeyE", 0x12), ("KeyR", 0x13),
    ("KeyT", 0x14), ("KeyY", 0x15), ("KeyU", 0x16), ("KeyI", 0x17), ("KeyO", 0x18), ("KeyP", 0x19), ("BracketLeft", 0x1a), ("BracketRight", 0x1b),
    ("KeyA", 0x1e), ("KeyS", 0x1f), ("KeyD", 0x20), ("KeyF", 0x21), ("KeyG", 0x22), ("KeyH", 0x23), ("KeyJ", 0x24), ("KeyK", 0x25),
    ("KeyL", 0x26), ("Semicolon", 0x27), ("Quote", 0x28), ("Backquote", 0x29), ("Backslash", 0x2b), ("KeyZ", 0x2c), ("KeyX", 0x2d), ("KeyC", 0x2e),
    ("KeyV", 0x2f), ("KeyB", 0x30), ("KeyN", 0x31), ("KeyM", 0x32), ("Comma", 0x33), ("Period", 0x34), ("Slash", 0x35), ("IntlBackslash", 0x56),
];
/// Остальные от раскладки не зависят
const NAMED: [(&str, u32); 17] = [
    ("Space", 0x20), ("Insert", 0x2d), ("Delete", 0x2e), ("Home", 0x24), ("End", 0x23), ("ArrowLeft", 0x25), ("ArrowUp", 0x26), ("ArrowRight", 0x27),
    ("ArrowDown", 0x28), ("CapsLock", 0x14), ("ScrollLock", 0x91), ("Pause", 0x13), ("NumpadMultiply", 0x6a), ("NumpadAdd", 0x6b),
    ("NumpadSubtract", 0x6d), ("NumpadDecimal", 0x6e), ("NumpadDivide", 0x6f),
];

impl Chord {
    pub fn read(text: &str) -> Option<Self> {
        let mut parts: Vec<&str> = text.split('+').collect();
        let code = parts.pop()?.to_owned();
        let mut chord = Chord { ctrl: false, alt: false, shift: false, code };
        for part in parts {
            match part {
                "Ctrl" => chord.ctrl = true,
                "Alt" => chord.alt = true,
                "Shift" => chord.shift = true,
                _ => return None,
            }
        }
        chord.key().map(|_| chord)
    }

    /// Номер клавиши для Windows
    pub fn key(&self) -> Option<u32> {
        let number = |prefix: &str| self.code.strip_prefix(prefix).and_then(|n| n.parse::<u32>().ok());
        if let Some((_, place)) = PLACES.iter().find(|(name, _)| *name == self.code) {
            return Some(unsafe { MapVirtualKeyW(*place, MAPVK_VSC_TO_VK) }).filter(|key| *key != 0);
        }
        if let Some((_, key)) = NAMED.iter().find(|(name, _)| *name == self.code) {
            return Some(*key);
        }
        match (number("F"), number("Numpad")) {
            (Some(n @ 1..=24), _) => Some(0x6f + n),
            (_, Some(n @ 0..=9)) => Some(0x60 + n),
            _ => None,
        }
    }

    /// С чем просить клавишу. Первое главное. Игрок бежит и приседает, поэтому клавишу без сочетания ловим и с зажатыми Shift и Ctrl
    pub fn ways(&self) -> Vec<HOT_KEY_MODIFIERS> {
        let none = HOT_KEY_MODIFIERS(0);
        if !(self.ctrl || self.alt || self.shift) {
            return [none, MOD_SHIFT, MOD_CONTROL, MOD_CONTROL | MOD_SHIFT].map(|held| held | MOD_NOREPEAT).to_vec();
        }
        let held = |on: bool, key| if on { key } else { none };
        vec![held(self.ctrl, MOD_CONTROL) | held(self.alt, MOD_ALT) | held(self.shift, MOD_SHIFT) | MOD_NOREPEAT]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_keys_work_while_running_and_crouching() {
        let m = Chord::read("KeyM").unwrap();
        assert_eq!(m.key(), Some(0x4d));
        assert_eq!(m.ways().len(), 4);
        assert!(m.ways().iter().all(|w| w.contains(MOD_NOREPEAT) && !w.contains(MOD_ALT)));
        assert_eq!(m.ways()[0], MOD_NOREPEAT);
    }

    #[test]
    fn a_combination_is_only_itself() {
        let chord = Chord::read("Ctrl+Alt+Comma").unwrap();
        assert_eq!(chord.key(), Some(0xbc));
        assert_eq!(chord.ways(), [MOD_CONTROL | MOD_ALT | MOD_NOREPEAT]);
    }

    #[test]
    fn strange_keys_are_refused() {
        for text in ["", "Escape", "Win+KeyM", "Ctrl", "F25", "Numpad12", "KeyЯ"] {
            assert_eq!(Chord::read(text), None, "{text}");
        }
        assert_eq!(Chord::read("F6").unwrap().key(), Some(0x75));
        assert_eq!(Chord::read("Numpad5").unwrap().key(), Some(0x65));
    }
}
