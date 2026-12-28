// Клавиши «режима рейда»: как записаны, как подписаны и когда нажаты. Записана физическая клавиша, раскладка не важна.
export type RaidView = "map" | "app";
export const DEFAULTS = { map: "KeyM", app: "Comma" } as const;

type Press = Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

/** Эти клавиши нужны самой программе или Windows */
const TAKEN = /^(Escape|Enter|NumpadEnter|Tab|PageUp|PageDown|F11|F12|(Control|Shift|Alt|Meta|OS)(Left|Right)?|ContextMenu|PrintScreen|NumLock|Backspace|)$/;
const KNOWN = /^(Key[A-Z]|Digit\d|Numpad(\d|Multiply|Add|Subtract|Decimal|Divide)|F([1-9]|1\d|2[0-4])|Minus|Equal|Bracket(Left|Right)|Semicolon|Quote|Backquote|Backslash|Comma|Period|Slash|IntlBackslash|Space|Insert|Delete|Home|End|Arrow(Left|Up|Right|Down)|CapsLock|ScrollLock|Pause)$/;
/** С Ctrl эти клавиши уже что-то делают: поиск, вкладки, отмена, копирование */
const WITH_CTRL = /^(Key[ACKTVWXZ]|Digit\d)$/;

/** Только Ctrl, Alt или Shift: игрок ещё не договорил */
export const isHeld = (code: string) => /^(Control|Shift|Alt|Meta|OS)/.test(code);

/** Как записать нажатое. null: такую клавишу брать нельзя */
export function chordOf(e: Press): string | null {
  if (e.metaKey || TAKEN.test(e.code) || !KNOWN.test(e.code)) return null;
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.code].filter(Boolean).join("+");
}
export const codeOf = (chord: string) => chord.slice(chord.lastIndexOf("+") + 1);
const isPlain = (chord: string) => !chord.includes("+");

/** Нажата ли клавиша. typing: печатают в поле, тогда клавиша без сочетания это просто буква */
export function isPressed(chord: string, e: Press, typing: boolean): boolean {
  if (e.code !== codeOf(chord) || e.metaKey) return false;
  if (!isPlain(chord)) return chordOf(e) === chord;
  // Как и вне программы: с зажатыми Shift и Ctrl тоже
  return !typing && !e.altKey && !(e.ctrlKey && WITH_CTRL.test(e.code));
}

const SIGNS: Record<string, string> = {
  Comma: "<", Period: ">", Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\", IntlBackslash: "\\", Backquote: "`", Minus: "-", Equal: "=",
  ArrowLeft: "←", ArrowUp: "↑", ArrowRight: "→", ArrowDown: "↓", NumpadMultiply: "Num *", NumpadAdd: "Num +", NumpadSubtract: "Num -", NumpadDecimal: "Num .", NumpadDivide: "Num /",
  CapsLock: "Caps Lock", ScrollLock: "Scroll Lock",
};
export function labelOf(chord: string): string {
  const code = codeOf(chord);
  const name = SIGNS[code] ?? code.replace(/^(Key|Digit)/, "").replace(/^Numpad/, "Num ");
  return [...chord.split("+").slice(0, -1), name].join(" + ");
}
/** Это поле ввода: буквы там печатаются */
export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !["checkbox", "range", "button", "radio"].includes(target.type)) || (target instanceof HTMLElement && target.isContentEditable);
