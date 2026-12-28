//! Рамка окна без заголовка Windows: меню раскладок на кнопке «Развернуть» и показ окна без отбора ввода.
//!
//! Меню раскладок Windows 11 появляется, только если под курсором, по ответу окна, лежит системная кнопка. Страница
//! ответить так не может, поэтому поверх нарисованной кнопки стоит маленькое невидимое окно. На Windows 10 меню нет,
//! и окна тоже нет.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, WebviewWindow};
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Controls::WM_MOUSELEAVE;
use windows::Win32::UI::Input::KeyboardAndMouse::{TrackMouseEvent, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT};
use windows::Win32::UI::WindowsAndMessaging::*;

/// Как в полосе: ширина кнопки и сколько места правее неё, точки при масштабе 100%
const BUTTON: f64 = 44.0;
const HEIGHT: f64 = 40.0;
/// Полоска сверху остаётся рамкой: за неё меняют высоту
const EDGE: f64 = 6.0;
const CLASS: PCWSTR = w!("TARKOV_INFO_MAXIMIZE");

fn wanted() -> bool {
    // Меню раскладок есть с Windows 11. Переменная нужна проверкам: кнопка должна работать и через это окно
    std::env::var_os("TARKOV_INFO_SNAP").is_some() || build() >= 22000
}
fn build() -> u32 {
    #[repr(C)]
    struct Info {
        size: u32,
        major: u32,
        minor: u32,
        build: u32,
        platform: u32,
        text: [u16; 128],
    }
    windows::core::link!("ntdll.dll" "system" fn RtlGetVersion(info: *mut Info) -> i32);
    let mut info = Info { size: size_of::<Info>() as u32, major: 0, minor: 0, build: 0, platform: 0, text: [0; 128] };
    unsafe { RtlGetVersion(&mut info) };
    info.build
}

pub fn attach(window: &WebviewWindow) {
    if !wanted() {
        return;
    }
    let owner = window.clone();
    let _ = window.run_on_main_thread(move || {
        let Ok(parent) = owner.hwnd() else { return };
        let boxed = Box::new((owner.clone(), AtomicBool::new(false)));
        unsafe {
            let module = GetModuleHandleW(None).unwrap_or_default();
            RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(respond), hInstance: module.into(), lpszClassName: CLASS, ..Default::default() });
            let made = CreateWindowExW(WINDOW_EX_STYLE::default(), CLASS, CLASS, WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS, 0, 0, 0, 0, Some(parent), None, Some(module.into()), None);
            if let Ok(child) = made {
                SetWindowLongPtrW(child, GWLP_USERDATA, Box::into_raw(boxed) as isize);
            }
        }
        place(&owner);
    });
}

/// Держит невидимое окно над кнопкой
pub fn place(window: &WebviewWindow) {
    let (Ok(parent), Ok(size), Ok(scale)) = (window.hwnd(), window.inner_size(), window.scale_factor()) else { return };
    let px = |v: f64| (v * scale).round() as i32;
    unsafe {
        if let Ok(child) = FindWindowExW(Some(parent), None, CLASS, None) {
            let _ = SetWindowPos(child, Some(HWND_TOP), size.width as i32 - px(2.0 * BUTTON), px(EDGE), px(BUTTON), px(HEIGHT - EDGE), SWP_NOACTIVATE);
        }
    }
}

type Data = (WebviewWindow, AtomicBool);

unsafe extern "system" fn respond(child: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let data = GetWindowLongPtrW(child, GWLP_USERDATA) as *mut Data;
    if data.is_null() {
        return DefWindowProcW(child, msg, wparam, lparam);
    }
    let (window, over) = &*data;
    let hover = |on: bool| {
        if over.swap(on, Ordering::Relaxed) != on {
            let _ = window.app_handle().emit_to(window.label(), "maximize-hover", on);
        }
    };
    match msg {
        WM_NCHITTEST => return LRESULT(HTMAXBUTTON as isize),
        WM_NCMOUSEMOVE => {
            let mut track = TRACKMOUSEEVENT { cbSize: size_of::<TRACKMOUSEEVENT>() as u32, dwFlags: TME_LEAVE | TME_NONCLIENT, hwndTrack: child, dwHoverTime: 0 };
            let _ = TrackMouseEvent(&mut track);
            hover(true);
            return LRESULT(0);
        }
        WM_NCMOUSELEAVE | WM_MOUSELEAVE => hover(false),
        // Стандартная обработка нарисовала бы старинную кнопку
        WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK => return LRESULT(0),
        WM_NCLBUTTONUP => {
            let _ = if window.is_maximized().unwrap_or(false) { window.unmaximize() } else { window.maximize() };
            return LRESULT(0);
        }
        WM_NCDESTROY => {
            SetWindowLongPtrW(child, GWLP_USERDATA, 0);
            drop(Box::from_raw(data));
        }
        _ => {}
    }
    DefWindowProcW(child, msg, wparam, lparam)
}

/// Поднять окно поверх остальных, но ввод оставить нашему окну, где он был. Свёрнутое разворачивается
pub fn show_quietly(window: &WebviewWindow, from: Option<WebviewWindow>, maximized: bool) {
    let Ok(hwnd) = window.hwnd() else { return };
    let Some(from) = from.and_then(|w| w.hwnd().ok()) else { return };
    unsafe {
        let ours = GetForegroundWindow() == from;
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, if maximized { SW_SHOWMAXIMIZED } else { SW_SHOWNOACTIVATE });
        }
        let _ = SetWindowPos(hwnd, Some(HWND_TOP), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        // Чужие окна не трогаем: ввод возвращаем только своему
        if ours && GetForegroundWindow() != from {
            let _ = SetForegroundWindow(from);
        }
    }
}
