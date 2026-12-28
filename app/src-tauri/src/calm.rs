//! Программа не должна мешать игре.
//! Активна другая программа: приоритет ниже обычного и экономичный режим (EcoQoS) у себя и у процессов WebView2.
//! Свёрнута: WebView2 приостановлен и отдаёт память.

use crate::log;
use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Controller, ICoreWebView2Environment, ICoreWebView2Environment13, ICoreWebView2Environment8, ICoreWebView2FrameInfo2,
    ICoreWebView2ProcessExtendedInfoCollection, ICoreWebView2_19, ICoreWebView2_2, ICoreWebView2_20, ICoreWebView2_3, COREWEBVIEW2_PROCESS_KIND, COREWEBVIEW2_PROCESS_KIND_GPU,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use webview2_com::{GetProcessExtendedInfosCompletedHandler, ProcessInfosChangedEventHandler, TrySuspendCompletedHandler};
use windows::core::Interface;
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
use windows::Win32::System::Threading::{
    GetCurrentProcessId, GetPriorityClass, OpenProcess, ProcessPowerThrottling, SetPriorityClass, SetProcessInformation, BELOW_NORMAL_PRIORITY_CLASS,
    IDLE_PRIORITY_CLASS, PROCESS_CREATION_FLAGS, PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_STATE,
    PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION, PROCESS_SET_QUOTA,
};

/// Какой приоритет был у процесса до нас. Свой у каждого: процесс видеокарты WebView2 выше остальных
static BEFORE: Mutex<Option<HashMap<u32, u32>>> = Mutex::new(None);

/// Процессы страниц: окно → номера. Их называет сам WebView2, чужие процессы не перебираем и не открываем
static PAGES: Mutex<BTreeMap<String, Vec<u32>>> = Mutex::new(BTreeMap::new());

fn processes(environment: &ICoreWebView2Environment8) -> windows::core::Result<Vec<u32>> {
    unsafe {
        let list = environment.GetProcessInfos()?;
        let mut count = 0;
        list.Count(&mut count)?;
        (0..count)
            .map(|i| {
                let mut id = 0;
                list.GetValueAtIndex(i)?.ProcessId(&mut id)?;
                Ok(id as u32)
            })
            .collect()
    }
}
fn note(label: &str, environment: &ICoreWebView2Environment8) {
    match processes(environment) {
        Ok(list) => drop(PAGES.lock().unwrap().insert(label.into(), list)),
        Err(e) => log::write(format!("процессы страницы: {e}")),
    }
}

/// Узнать процессы страниц этого окна и следить за ними. Вызывать в потоке окна
pub fn watch(label: &str, environment: &ICoreWebView2Environment) {
    let Ok(environment) = environment.cast::<ICoreWebView2Environment8>() else { return log::write("WebView2 старый: своих процессов не называет") };
    note(label, &environment);
    let (label, known) = (label.to_owned(), environment.clone());
    let changed = ProcessInfosChangedEventHandler::create(Box::new(move |_, _| {
        if PAGES.lock().unwrap().contains_key(&label) {
            note(&label, &known);
        }
        Ok(())
    }));
    let mut token = 0;
    let _ = unsafe { environment.add_ProcessInfosChanged(&changed, &mut token) };
}
/// Окна больше нет
pub fn forget(label: &str) {
    PAGES.lock().unwrap().remove(label);
    KEEP.lock().unwrap().clear();
}

/// Наш процесс и процессы наших страниц
fn family() -> Vec<u32> {
    let mut found = vec![unsafe { GetCurrentProcessId() }];
    found.extend(PAGES.lock().unwrap().values().flatten());
    found.sort_unstable();
    found.dedup();
    found
}

fn with_process(id: u32, action: impl FnOnce(HANDLE)) {
    unsafe {
        if let Ok(handle) = OpenProcess(PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA, false, id) {
            action(handle);
            let _ = CloseHandle(handle);
        }
    }
}

fn throttle(handle: HANDLE, on: bool) {
    let state = PROCESS_POWER_THROTTLING_STATE {
        Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
        ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        StateMask: if on { PROCESS_POWER_THROTTLING_EXECUTION_SPEED } else { 0 },
    };
    unsafe {
        let _ = SetProcessInformation(handle, ProcessPowerThrottling, (&raw const state).cast(), size_of_val(&state) as u32);
    }
}

/// Уступить дорогу другим программам или вернуть как было. Решаем уже в очереди: окон два, и последнее слово за тем,
/// что верно сейчас, а не за тем, чей поток добежал позже
pub fn yield_to_others(busy_elsewhere: impl Fn() -> bool) {
    let mut before = BEFORE.lock().unwrap();
    let on = busy_elsewhere();
    let known = before.get_or_insert_default();
    for id in family() {
        with_process(id, |handle| unsafe {
            throttle(handle, on);
            if on {
                let class = GetPriorityClass(handle);
                if class != BELOW_NORMAL_PRIORITY_CLASS.0 && class != IDLE_PRIORITY_CLASS.0 {
                    known.insert(id, class);
                    let _ = SetPriorityClass(handle, BELOW_NORMAL_PRIORITY_CLASS);
                }
            } else if let Some(class) = known.remove(&id) {
                let _ = SetPriorityClass(handle, PROCESS_CREATION_FLAGS(class));
            }
        });
    }
}

/// Процессы, без которых окно поверх игры не откроется сразу: его страница и рисование
static KEEP: Mutex<Vec<u32>> = Mutex::new(Vec::new());

/// Узнать эти процессы у WebView2. Вызывать в потоке окна, потом done
pub fn keep(controller: &ICoreWebView2Controller, done: impl FnOnce() + 'static) {
    let result = (|| unsafe {
        let core = controller.CoreWebView2()?;
        let mut page = 0;
        core.cast::<ICoreWebView2_20>()?.FrameId(&mut page)?;
        let environment = core.cast::<ICoreWebView2_2>()?.Environment()?.cast::<ICoreWebView2Environment13>()?;
        environment.GetProcessExtendedInfos(&GetProcessExtendedInfosCompletedHandler::create(Box::new(move |_, list| {
            if let Some(list) = list {
                *KEEP.lock().unwrap() = needed(&list, page)?;
                done();
            }
            Ok(())
        })))
    })();
    if let Err(e) = result {
        log::write(format!("процессы окна поверх игры: {e}"));
    }
}
fn needed(list: &ICoreWebView2ProcessExtendedInfoCollection, page: u32) -> windows::core::Result<Vec<u32>> {
    let mut found = Vec::new();
    unsafe {
        let mut count = 0;
        list.Count(&mut count)?;
        for i in 0..count {
            let entry = list.GetValueAtIndex(i)?;
            let (process, frames) = (entry.ProcessInfo()?, entry.AssociatedFrameInfos()?.GetIterator()?);
            let (mut kind, mut id) = (COREWEBVIEW2_PROCESS_KIND::default(), 0);
            process.Kind(&mut kind)?;
            process.ProcessId(&mut id)?;
            let mut mine = kind == COREWEBVIEW2_PROCESS_KIND_GPU;
            let mut more = windows::core::BOOL::default();
            frames.HasCurrent(&mut more)?;
            while more.as_bool() {
                let mut frame = 0;
                frames.GetCurrent()?.cast::<ICoreWebView2FrameInfo2>()?.FrameId(&mut frame)?;
                mine |= frame == page;
                frames.MoveNext(&mut more)?;
            }
            if mine {
                found.push(id as u32);
            }
        }
    }
    Ok(found)
}

/// Отдать память, которой программа сейчас не пользуется. raid: окно поверх игры должно открываться сразу, его процессы не трогаем
pub fn free_memory(raid: bool) {
    let keep = if raid { KEEP.lock().unwrap().clone() } else { Vec::new() };
    if raid && keep.is_empty() {
        return;
    }
    for id in family().into_iter().filter(|id| !keep.contains(id)) {
        with_process(id, |handle| unsafe {
            let _ = EmptyWorkingSet(handle);
        });
    }
}

/// Приостановить страницу (окно свёрнуто) или разбудить. Вызывать в потоке окна
pub fn sleep(controller: &ICoreWebView2Controller, on: bool) {
    let result = unsafe {
        controller.CoreWebView2().and_then(|core| {
            let level = if on { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
            if on {
                controller.SetIsVisible(false)?;
                let _ = core.cast::<ICoreWebView2_19>().and_then(|c| c.SetMemoryUsageTargetLevel(level));
                core.cast::<ICoreWebView2_3>()?.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(|result, done| {
                    if result.is_err() || !done {
                        log::write(format!("страница не приостановилась: {result:?}"));
                    }
                    Ok(())
                })))
            } else {
                let _ = core.cast::<ICoreWebView2_3>().and_then(|c| c.Resume());
                let _ = core.cast::<ICoreWebView2_19>().and_then(|c| c.SetMemoryUsageTargetLevel(level));
                controller.SetIsVisible(true)
            }
        })
    };
    if let Err(e) = result {
        log::write(format!("сон страницы: {e}"));
    }
}

/// Окно поверх игры спрятано: страница ничего не рисует, но открывается сразу
pub fn doze(controller: &ICoreWebView2Controller) {
    let _ = unsafe { controller.SetIsVisible(false) };
}
pub fn wake(controller: &ICoreWebView2Controller) {
    let _ = unsafe { controller.SetIsVisible(true) };
}
