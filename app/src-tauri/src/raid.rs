//! «Режим рейда»: окно поверх других программ и две клавиши, которые его открывают.
//!
//! С игрой не связано никак. Не ищем её окно и процесс, не ставим хуков, не следим за клавиатурой и не нажимаем клавиш за
//! игрока. Клавиши отдаёт сама Windows (`RegisterHotKey`), окно обычное, только поверх остальных. Список запретов
//! проверяет `npm run safety`.

use crate::{elsewhere, focused, settle, tell};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tarkov_info_lib::keys::Chord;
use tarkov_info_lib::{calm, log};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use webview2_com::Microsoft::Web::WebView2::Win32::{COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN};
use webview2_com::{AcceleratorKeyPressedEventHandler, ProcessFailedEventHandler};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_TRANSITIONS_FORCEDISABLED};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTOPRIMARY};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, VK_ESCAPE};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetForegroundWindow, GetMessageW, GetWindowLongPtrW, GetWindowRect, PeekMessageW, PostThreadMessageW, SetForegroundWindow, SetWindowLongPtrW,
    SetWindowPos, ShowWindow, GWL_EXSTYLE, GWL_STYLE, HWND_TOPMOST, MSG, PM_NOREMOVE, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE, WM_APP, WM_HOTKEY, WM_NCACTIVATE, WM_NCCALCSIZE, WM_NCPAINT,
    WS_CLIPCHILDREN, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
};

pub const RAID: &str = "raid";
/// Страница занята дольше: считаем, что она сломалась, и окно убираем
const PATIENCE: Duration = Duration::from_millis(2500);
/// То же, когда игрок уже просит закрыть клавишей Esc
const HURRY: Duration = Duration::from_millis(700);

/// Что показывает окно: только карту или всю программу
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum View {
    Map,
    App,
}
const VIEWS: [View; 2] = [View::Map, View::App];

struct Raid {
    on: bool,
    keys: [String; 2],
    /// клавиши, которые заняла другая программа
    busy: Vec<View>,
    shown: Option<View>,
    /// поток клавиш
    watch: Option<Watch>,
    /// когда страница ломалась
    falls: Vec<Instant>,
}
static RAID_NOW: Mutex<Raid> = Mutex::new(Raid { on: false, keys: [String::new(), String::new()], busy: Vec::new(), shown: None, watch: None, falls: Vec::new() });
/// Номер последнего показа и номер, на который ответила страница
static SHOWS: AtomicU64 = AtomicU64::new(0);
static SEEN: AtomicU64 = AtomicU64::new(0);
/// Окно собирается: второй раз не начинаем
static BUILDING: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone)]
pub struct Status {
    on: bool,
    busy: Vec<View>,
    view: Option<View>,
    /// страница отвечает этим номером: жива
    number: u64,
}
pub fn status() -> Status {
    let now = RAID_NOW.lock().unwrap();
    Status { on: now.on, busy: now.busy.clone(), view: now.shown, number: SHOWS.load(Ordering::Acquire) }
}
fn news(app: &AppHandle) {
    let _ = app.emit("raid", status());
}

// ---------- Клавиши ----------

enum Order {
    /// какие клавиши держать: пусто, значит, все отпустить
    Hold(Vec<Chord>),
    /// то же и сразу сказать, что вышло
    Try(Vec<Chord>, Sender<Vec<bool>>),
    Stop,
}
/// Свой поток: клавиша приходит в его очередь, даже если окна сейчас заняты
#[derive(Clone)]
struct Watch {
    thread: u32,
    orders: Sender<Order>,
}
impl Watch {
    fn start(app: AppHandle) -> Self {
        let (orders, inbox) = mpsc::channel();
        let (tell, told) = mpsc::channel();
        std::thread::spawn(move || listen(app, inbox, tell));
        Watch { thread: told.recv().expect("поток клавиш"), orders }
    }
    fn ask(&self, order: Order) {
        let _ = self.orders.send(order);
        // Записка своему же потоку, чтобы он проснулся
        let _ = unsafe { PostThreadMessageW(self.thread, WM_APP, WPARAM(0), LPARAM(0)) };
    }
}

fn hold(chords: &[Chord]) -> (Vec<i32>, Vec<bool>) {
    let (mut held, mut taken) = (Vec::new(), Vec::new());
    for (i, chord) in chords.iter().enumerate() {
        let Some(key) = chord.key() else {
            taken.push(false);
            continue;
        };
        for (j, way) in chord.ways().into_iter().enumerate() {
            let id = (i * 10 + j) as i32 + 1;
            let ok = unsafe { RegisterHotKey(None, id, way, key) }.is_ok();
            if ok {
                held.push(id);
            }
            if j == 0 {
                taken.push(ok);
            }
        }
    }
    (held, taken)
}
fn release(held: &mut Vec<i32>) {
    for id in held.drain(..) {
        let _ = unsafe { UnregisterHotKey(None, id) };
    }
}

fn listen(app: AppHandle, inbox: Receiver<Order>, ready: Sender<u32>) {
    let mut message = MSG::default();
    // Очередь потока появляется с первым обращением к ней
    let _ = unsafe { PeekMessageW(&mut message, None, WM_APP, WM_APP, PM_NOREMOVE) };
    let _ = ready.send(unsafe { GetCurrentThreadId() });
    let mut held: Vec<i32> = Vec::new();
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
        match message.message {
            WM_HOTKEY if held.contains(&(message.wParam.0 as i32)) => press(&app, VIEWS[(message.wParam.0 - 1) / 10]),
            WM_APP => {
                while let Ok(order) = inbox.try_recv() {
                    release(&mut held);
                    match order {
                        Order::Hold(chords) => {
                            let taken;
                            (held, taken) = hold(&chords);
                            if !chords.is_empty() {
                                note_busy(&app, &taken);
                            }
                        }
                        Order::Try(chords, answer) => {
                            let (mut tried, taken) = hold(&chords);
                            release(&mut tried);
                            let _ = answer.send(taken);
                        }
                        Order::Stop => return,
                    }
                }
            }
            _ => {}
        }
    }
}
fn note_busy(app: &AppHandle, taken: &[bool]) {
    let busy: Vec<View> = VIEWS.into_iter().zip(taken).filter(|(_, ok)| !**ok).map(|(view, _)| view).collect();
    if std::mem::replace(&mut RAID_NOW.lock().unwrap().busy, busy.clone()) != busy {
        news(app);
    }
}

/// Впереди наше окно. Спрашиваем у Windows: спрятанное окно, собираясь, само о себе говорит, что оно активно
fn ours(app: &AppHandle) -> bool {
    let front = unsafe { GetForegroundWindow() };
    let shown = RAID_NOW.lock().unwrap().shown.is_some();
    app.webview_windows().iter().any(|(label, window)| (label != RAID || shown) && window.hwnd().is_ok_and(|hwnd| hwnd == front))
}
/// Клавиши наши, только пока режим включён и работают не в нашей программе: в своём окне их ловит страница
pub fn sync(app: &AppHandle) {
    if !on() {
        return;
    }
    let ours = ours(app);
    let now = RAID_NOW.lock().unwrap();
    if let Some(watch) = &now.watch {
        watch.ask(Order::Hold(if now.on && !ours { chords(&now.keys) } else { Vec::new() }));
    }
}
fn chords(keys: &[String]) -> Vec<Chord> {
    keys.iter().filter_map(|key| Chord::read(key)).collect()
}

/// Проверить, свободны ли клавиши, и запомнить их
pub fn set_keys(app: &AppHandle, keys: [String; 2]) -> Status {
    let wanted = chords(&keys);
    // Отдельно: поток клавиш тоже берёт этот замок
    let watch = RAID_NOW.lock().unwrap().watch.clone();
    let taken = if let Some(watch) = watch {
        let (answer, told) = mpsc::channel();
        watch.ask(Order::Try(wanted, answer));
        told.recv_timeout(Duration::from_secs(1)).unwrap_or_default()
    } else {
        let (mut tried, taken) = hold(&wanted);
        release(&mut tried);
        taken
    };
    RAID_NOW.lock().unwrap().keys = keys;
    note_busy(app, &taken);
    sync(app);
    status()
}

// ---------- Включить и выключить ----------

pub fn set(app: &AppHandle, on: bool) -> Status {
    if on == RAID_NOW.lock().unwrap().on {
        return status();
    }
    if on {
        if let Err(e) = build(app) {
            log::write(format!("окно режима рейда: {e}"));
            return status();
        }
        let watch = Watch::start(app.clone());
        let keys = {
            let mut now = RAID_NOW.lock().unwrap();
            (now.on, now.watch) = (true, Some(watch));
            now.keys.clone()
        };
        set_keys(app, keys);
    } else {
        hide(app);
        let mut now = RAID_NOW.lock().unwrap();
        now.on = false;
        if let Some(watch) = now.watch.take() {
            watch.ask(Order::Stop);
        }
        drop(now);
        if let Some(window) = app.get_webview_window(RAID) {
            let _ = window.destroy();
        }
        gone(app);
    }
    news(app);
    status()
}
/// Окна нет: ни процессов, ни отметок о нём
fn gone(app: &AppHandle) {
    calm::forget(RAID);
    focused(RAID, false);
    settle(app.clone());
}

fn build(app: &AppHandle) -> tauri::Result<()> {
    let main = app.config().app.windows.first().expect("описание основного окна");
    let mut builder = WebviewWindowBuilder::new(app, RAID, WebviewUrl::default())
        .title("Lost in Tarkov: режим рейда")
        .inner_size(1280.0, 720.0)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .transparent(true)
        .skip_taskbar(true)
        .visible(false)
        .focused(false);
    if let Some(args) = &main.additional_browser_args {
        builder = builder.additional_browser_args(args);
    }
    let window = builder.build()?;
    let owner = app.clone();
    let hwnd = window.hwnd()?.0 as isize;
    window.with_webview(move |view| {
        dress(HWND(hwnd as *mut _));
        calm::watch(RAID, &view.environment());
        guard(&owner, &view.controller());
    })
}

/// Вид окна. Вызывать в его потоке: иначе Windows не даст отвечать за окно
fn dress(hwnd: HWND) {
    unsafe {
        // Простое окно без рамки. TOOLWINDOW: нет в панели задач и в Alt+Tab
        SetWindowLongPtrW(hwnd, GWL_STYLE, (WS_POPUP | WS_CLIPCHILDREN).0 as isize);
        let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) & !(WS_EX_APPWINDOW.0 as isize);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style | (WS_EX_TOOLWINDOW | WS_EX_TOPMOST).0 as isize);
        let on = windows::core::BOOL(1);
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_TRANSITIONS_FORCEDISABLED, (&raw const on).cast(), size_of_val(&on) as u32);
        if !SetWindowSubclass(hwnd, Some(plain), 1, 0).as_bool() {
            log::write("режим рейда: рамку окна убрать не вышло");
        }
        // Сразу на своё место: страница приготовит карту нужного размера заранее
        let [x, y, w, h] = screen();
        let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, w, h, SWP_NOACTIVATE | SWP_FRAMECHANGED);
    }
}

/// Рамки и заголовка нет ни в каком виде: сквозь прозрачное окно Windows рисовала бы свою полоску
unsafe extern "system" fn plain(hwnd: HWND, message: u32, w: WPARAM, l: LPARAM, _: usize, _: usize) -> LRESULT {
    match message {
        WM_NCCALCSIZE | WM_NCPAINT => LRESULT(0),
        WM_NCACTIVATE => LRESULT(1),
        _ => DefSubclassProc(hwnd, message, w, l),
    }
}

/// Если страница сломалась, окно всё равно закроется: Esc слышит и сама программа
fn guard(app: &AppHandle, controller: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller) {
    let mut token = 0;
    let escape = app.clone();
    let fallen = app.clone();
    unsafe {
        let _ = controller.add_AcceleratorKeyPressed(
            &AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let (mut kind, mut key) = (COREWEBVIEW2_KEY_EVENT_KIND::default(), 0);
                args.KeyEventKind(&mut kind)?;
                args.VirtualKey(&mut key)?;
                if kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && key == VK_ESCAPE.0 as u32 {
                    expect(&escape, HURRY);
                }
                Ok(())
            })),
            &mut token,
        );
        if let Ok(core) = controller.CoreWebView2() {
            let _ = core.add_ProcessFailed(
                &ProcessFailedEventHandler::create(Box::new(move |_, _| {
                    let app = fallen.clone();
                    std::thread::spawn(move || fell(&app, "страница остановилась"));
                    Ok(())
                })),
                &mut token,
            );
        }
    }
}

/// Спросить страницу, жива ли она. Не ответила вовремя: окно убираем и собираем заново
fn expect(app: &AppHandle, wait: Duration) {
    let number = SHOWS.fetch_add(1, Ordering::AcqRel) + 1;
    let _ = app.emit_to(RAID, "raid-alive", number);
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(wait);
        if SEEN.load(Ordering::Acquire) < number && RAID_NOW.lock().unwrap().shown.is_some() {
            fell(&app, "страница не отвечает");
        }
    });
}
/// Страница ответила
pub fn seen(number: u64) {
    SEEN.fetch_max(number, Ordering::AcqRel);
}

fn fell(app: &AppHandle, why: &str) {
    log::write(format!("режим рейда: {why}"));
    hide(app);
    if BUILDING.swap(true, Ordering::AcqRel) {
        return;
    }
    let often = {
        let mut now = RAID_NOW.lock().unwrap();
        now.falls.retain(|t| t.elapsed() < Duration::from_secs(60));
        now.falls.push(Instant::now());
        now.falls.len() > 3
    };
    if often {
        set(app, false);
    } else if RAID_NOW.lock().unwrap().on {
        if let Some(window) = app.get_webview_window(RAID) {
            let _ = window.destroy();
            calm::forget(RAID);
            // Имя окна освобождается не сразу
            for _ in 0..50 {
                if app.get_webview_window(RAID).is_none() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
        }
        if let Err(e) = build(app) {
            log::write(format!("окно режима рейда: {e}"));
            set(app, false);
        }
    }
    BUILDING.store(false, Ordering::Release);
}

// ---------- Показать и спрятать ----------

/// Экран, на котором сейчас курсор: x, y, ширина, высота
fn screen() -> [i32; 4] {
    let (mut at, mut info) = (POINT::default(), MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() });
    unsafe {
        let _ = GetCursorPos(&mut at);
        let _ = GetMonitorInfoW(MonitorFromPoint(at, MONITOR_DEFAULTTOPRIMARY), &mut info);
    }
    let RECT { left, top, right, bottom } = info.rcMonitor;
    [left, top, right - left, bottom - top]
}

/// Нажали клавишу. Та же, что открыла: закрыть, другая: сменить вид
pub fn press(app: &AppHandle, view: View) {
    let shown = {
        let now = RAID_NOW.lock().unwrap();
        if !now.on {
            return;
        }
        now.shown
    };
    match shown {
        Some(now) if now == view => hide(app),
        Some(_) => turn(app, view),
        None => show(app, view),
    }
}
/// Страница сама сменила вид: из карты открыли квест
pub fn turned(app: &AppHandle, view: View) {
    let mut now = RAID_NOW.lock().unwrap();
    if now.shown.is_some() {
        now.shown = Some(view);
        drop(now);
        news(app);
    }
}
fn turn(app: &AppHandle, view: View) {
    turned(app, view);
    let _ = app.emit_to(RAID, "raid-show", view);
    expect(app, PATIENCE);
}

fn show(app: &AppHandle, view: View) {
    let Some(window) = app.get_webview_window(RAID) else { return };
    let Ok(hwnd) = window.hwnd() else { return };
    RAID_NOW.lock().unwrap().shown = Some(view);
    let hwnd = hwnd.0 as isize;
    let app = app.clone();
    let _ = window.with_webview(move |page| {
        let hwnd = HWND(hwnd as *mut _);
        calm::wake(&page.controller());
        let _ = app.emit_to(RAID, "raid-show", view);
        unsafe {
            let [x, y, w, h] = screen();
            let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, w, h, SWP_SHOWWINDOW);
            // На экране с другим масштабом Windows окно меняет размер само: ставим ещё раз
            let mut now = RECT::default();
            if GetWindowRect(hwnd, &mut now).is_ok() && [now.left, now.top, now.right - now.left, now.bottom - now.top] != [x, y, w, h] {
                let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, w, h, SWP_NOACTIVATE);
            }
            let _ = SetForegroundWindow(hwnd);
        }
        focused(RAID, true);
        sync(&app);
        expect(&app, PATIENCE);
        let owner = app.clone();
        std::thread::spawn(move || {
            calm::yield_to_others(elsewhere);
            std::thread::sleep(Duration::from_millis(250));
            // Windows не отдала ввод: без него окно было бы нечем закрыть
            if RAID_NOW.lock().unwrap().shown.is_some() && !in_front(&owner) {
                log::write("режим рейда: Windows не отдала ввод, окно спрятано");
                hide(&owner);
            }
        });
        news(&app);
    });
}

fn in_front(app: &AppHandle) -> bool {
    app.get_webview_window(RAID).and_then(|w| w.hwnd().ok()).is_some_and(|hwnd| hwnd == unsafe { GetForegroundWindow() })
}

/// Окно просто прячется, прежнее вперёд выводит сама Windows
pub fn hide(app: &AppHandle) {
    if RAID_NOW.lock().unwrap().shown.take().is_none() {
        return;
    }
    let Some(window) = app.get_webview_window(RAID) else { return };
    let hwnd = window.hwnd().map(|hwnd| hwnd.0 as isize).unwrap_or_default();
    let owner = app.clone();
    let _ = window.with_webview(move |page| {
        // Сперва страница, потом окно: иначе страница возвращает себе ввод, а окна уже не видно
        calm::doze(&page.controller());
        let _ = unsafe { ShowWindow(HWND(hwnd as *mut _), SW_HIDE) };
        focused(RAID, false);
        sync(&owner);
        settle(owner.clone());
        news(&owner);
    });
}

/// Окно потеряло ввод: Alt+Tab, щелчок на другом мониторе. Поверх чужой программы не висим
pub fn left(app: &AppHandle) {
    if RAID_NOW.lock().unwrap().shown.is_some() && !in_front(app) {
        hide(app);
    }
}

pub fn shown() -> bool {
    RAID_NOW.lock().unwrap().shown.is_some()
}
pub fn on() -> bool {
    RAID_NOW.lock().unwrap().on
}
/// Вкладки или отметки изменились в другом окне
pub fn tell_if_on(app: &AppHandle, from: &WebviewWindow, what: &str) {
    if from.label() != RAID && on() {
        tell(app, RAID, what);
    }
}
