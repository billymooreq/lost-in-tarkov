#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod frame;
mod raid;

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tarkov_info_lib::content::MapView;
use tarkov_info_lib::pack::Tile;
use tarkov_info_lib::progress::{self, Loaded, Progress, Saved};
use tarkov_info_lib::shots::{self, Shots};
use tarkov_info_lib::store::{self, Store};
use tarkov_info_lib::windows::{fitting, Apart, Letter, Session, MAIN, MAP};
use tarkov_info_lib::{calm, log, model};
use tauri::http::{header, Response, StatusCode};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime, State, UriSchemeContext, UriSchemeResponder, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

use raid::RAID;

type Reply = Result<tauri::ipc::Response, String>;

#[tauri::command]
fn map_data(store: State<Store>, id: &str) -> Option<MapView> {
    store.map(id)
}

#[tauri::command]
fn catalog(store: State<Store>) -> Vec<model::CatalogEntry> {
    store.catalog()
}

/// Файлы передаются байтами, без упаковки в JSON
fn bytes(body: Option<Vec<u8>>, name: &str) -> Reply {
    body.map(tauri::ipc::Response::new).ok_or_else(|| format!("нет файла {name}"))
}

#[tauri::command(async)]
fn map_svg(store: State<Store>, file: &str) -> Reply {
    bytes(store.svg(file), file)
}

#[tauri::command(async)]
fn dataset(store: State<Store>, name: &str) -> Reply {
    bytes(store.dataset(name), name)
}

#[tauri::command(async)]
fn card(store: State<Store>, id: &str) -> Reply {
    store.card(id).map(tauri::ipc::Response::new).ok_or_else(|| format!("нет карточки {id}"))
}

/// Где найти предмет. О нём может быть нечего сказать, это не ошибка
#[tauri::command(async)]
fn find(store: State<Store>, id: &str) -> tauri::ipc::Response {
    tauri::ipc::Response::new(store.find(id).unwrap_or_else(|| "null".into()))
}

/// Метки четвёртой базы: одна карта, одна категория
#[tauri::command(async)]
fn marks(store: State<Store>, map: &str, category: &str) -> tauri::ipc::Response {
    tauri::ipc::Response::new(store.marks(map, category).unwrap_or_else(|| "[]".into()))
}

/// Лут, ящики, двери и рычаги одной карты
#[tauri::command(async)]
fn places(store: State<Store>, map: &str) -> Reply {
    bytes(store.places(map), map)
}

/// Интерфейс сообщает о том, чего не понял
#[tauri::command]
fn report(message: &str) {
    log::write(format!("интерфейс: {}", message.chars().take(500).collect::<String>()));
}

/// Открывает в обычном браузере, только по клику и только адреса из белого списка
#[tauri::command]
fn open_link(url: &str) {
    const ALLOWED: [&str; 4] = [
        "https://github.com/the-hideout/",
        "https://tarkov.dev",
        "https://creativecommons.org/licenses/",
        "https://escapefromtarkov.fandom.com/",
    ];
    if ALLOWED.iter().any(|prefix| url.starts_with(prefix)) {
        // Проверка собранной программы смотрит, что открылось бы, но браузер не трогает
        if let Some(file) = std::env::var_os("TARKOV_INFO_LINKS") {
            let _ = std::fs::write(file, url);
            return;
        }
        let _ = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).spawn();
    }
}

/// Для замера холодного старта: интерфейс сообщает, что карта нарисована.
#[tauri::command]
fn map_drawn() {
    if let Some(path) = std::env::var_os("TARKOV_INFO_PERF") {
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap();
        let _ = std::fs::write(path, now.as_millis().to_string());
    }
}

// ---------- Картинки и пакет карт ----------

/// Ответ вместо окна выбора файла: только для проверки собранной программы
fn scripted(kind: &str) -> Option<PathBuf> {
    std::env::var_os(format!("TARKOV_INFO_DIALOG_{kind}")).map(PathBuf::from)
}

#[tauri::command]
fn images_status(shots: State<Shots>) -> shots::Status {
    shots.status()
}

/// None: пользователь передумал. Err: выбранный файл не пакет карт
#[tauri::command(async)]
fn pack_choose(shots: State<Shots>, title: &str) -> Result<Option<shots::Status>, ()> {
    let picked = scripted("PACK").or_else(|| rfd::FileDialog::new().set_title(title).add_filter("Lost in Tarkov", &["pack"]).pick_file());
    let Some(file) = picked else { return Ok(None) };
    if shots.set_pack(file) { Ok(Some(shots.status())) } else { Err(()) }
}

// ---------- Прогресс ----------

#[tauri::command(async)]
fn progress_load(progress: State<Progress>) -> Loaded {
    progress.load()
}

#[tauri::command(async)]
fn progress_save(app: AppHandle, window: WebviewWindow, progress: State<Progress>, text: &str, base: u64) -> Saved {
    let saved = progress.save(text, base);
    if saved.newer.is_none() {
        for other in [MAIN, MAP, RAID].into_iter().filter(|label| *label != window.label()) {
            tell(&app, other, "progress");
        }
    }
    saved
}

/// false: пользователь передумал
#[tauri::command(async)]
fn progress_export(text: &str, title: &str) -> Result<bool, String> {
    let picked = scripted("SAVE").or_else(|| {
        rfd::FileDialog::new().set_title(title).set_file_name("lost-in-tarkov-progress.json").add_filter("Lost in Tarkov", &["json"]).save_file()
    });
    let Some(file) = picked else { return Ok(false) };
    store::write_atomic(&file, text.as_bytes()).map(|()| true).map_err(|e| e.to_string())
}

/// None: пользователь передумал, Err: файл не подходит
#[tauri::command(async)]
fn progress_import(title: &str) -> Result<Option<String>, ()> {
    let picked = scripted("OPEN").or_else(|| rfd::FileDialog::new().set_title(title).add_filter("Lost in Tarkov", &["json"]).pick_file());
    let Some(file) = picked else { return Ok(None) };
    progress::import(&file).map(Some).ok_or(())
}

// ---------- Сон и приоритет ----------

/// Номер последнего состояния окон: отложенное действие проверяет, что оно ещё нужно
static MOMENT: AtomicU64 = AtomicU64::new(0);
/// Окна, которые спят, и окно, в котором сейчас работают
static ASLEEP: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());
static FOCUSED: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());

fn asleep(label: &str) -> bool {
    ASLEEP.lock().unwrap().contains(label)
}
fn mark(set: &Mutex<BTreeSet<String>>, label: &str, on: bool) -> bool {
    let mut set = set.lock().unwrap();
    if on { set.insert(label.into()) } else { set.remove(label) }
}
fn focused(label: &str, on: bool) {
    mark(&FOCUSED, label, on);
}
/// Работают не в нашем окне
fn elsewhere() -> bool {
    FOCUSED.lock().unwrap().is_empty()
}

fn window_changed(window: &WebviewWindow, event: &WindowEvent) {
    let minimized = window.is_minimized().unwrap_or(false);
    let focused = match event {
        WindowEvent::Focused(on) => *on,
        WindowEvent::Resized(_) => {
            if minimized == asleep(window.label()) {
                return;
            }
            window.is_focused().unwrap_or(true)
        }
        _ => return,
    };
    mark(&FOCUSED, window.label(), focused && !minimized && (window.label() != RAID || raid::shown()));
    if window.label() == RAID {
        if !focused {
            raid::left(window.app_handle());
        }
        return settle(window.app_handle().clone());
    }
    // Каждое окно засыпает само по себе
    if mark(&ASLEEP, window.label(), minimized) {
        let _ = window.with_webview(move |view| calm::sleep(&view.controller(), minimized));
    }
    settle(window.app_handle().clone());
}

fn settle(app: AppHandle) {
    let moment = MOMENT.fetch_add(1, Ordering::AcqRel) + 1;
    std::thread::spawn(move || {
        if elsewhere() {
            // Щёлкнули во втором нашем окне: оно вот-вот скажет, что активно
            std::thread::sleep(Duration::from_millis(80));
        }
        raid::sync(&app);
        calm::yield_to_others(elsewhere);
        if !elsewhere() {
            return;
        }
        // WebView2 ещё заканчивает дела и может завести новый процесс
        std::thread::sleep(Duration::from_millis(1500));
        if MOMENT.load(Ordering::Acquire) == moment {
            calm::yield_to_others(elsewhere);
            if !raid::shown() && app.webview_windows().keys().all(|label| label == RAID || asleep(label)) {
                calm::free_memory(raid::on());
            }
        }
    });
}

// ---------- Два окна ----------

/// Позвать окно. Спящее не будим: проснётся и прочитает само
fn tell(app: &AppHandle, to: &str, what: &str) {
    if !asleep(to) {
        let _ = app.emit_to(to, "news", what);
    }
}

#[tauri::command(async)]
fn tabs_load(session: State<Session>) -> Option<String> {
    session.tabs()
}

#[tauri::command(async)]
fn tabs_save(app: AppHandle, window: WebviewWindow, session: State<Session>, text: &str) {
    session.save_tabs(text);
    raid::tell_if_on(&app, &window, "tabs");
    if window.label() == RAID {
        tell(&app, MAIN, "tabs");
    }
}

#[tauri::command]
fn mail(window: WebviewWindow, session: State<Session>) -> Vec<Letter> {
    session.mail.lock().unwrap().take(window.label())
}

/// `raise`: "front" вывести окно вперёд, "show" показать, но ввод не отбирать
#[tauri::command]
fn mail_send(app: AppHandle, session: State<Session>, to: &str, kind: &str, body: serde_json::Value, raise: Option<&str>) {
    session.mail.lock().unwrap().put(to, kind, body);
    if let (Some(window), Some(raise)) = (app.get_webview_window(to), raise) {
        if raise == "front" {
            to_front(&window);
        } else {
            let maximized = session.apart.lock().unwrap().maximized;
            frame::show_quietly(&window, app.get_webview_window(MAIN), maximized);
        }
    }
    tell(&app, to, "mail");
}

fn to_front(window: &WebviewWindow) {
    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }
    let _ = window.set_focus();
}

#[tauri::command]
fn map_state(session: State<Session>) -> Apart {
    session.apart.lock().unwrap().clone()
}

/// Что сейчас открыто в окне карты: с этим оно вернётся вкладкой или откроется в следующий раз
#[tauri::command(async)]
fn map_view(session: State<Session>, view: serde_json::Value) {
    session.apart.lock().unwrap().view = view;
    session.save_window();
}

/// Открыть карту отдельным окном. Уже открыто: новая заменяет прежнюю, прежняя возвращается ответом.
/// `pointer`: вкладку вытащили мышью, окно появляется под курсором
#[tauri::command(async)]
fn map_open(app: AppHandle, session: State<Session>, view: serde_json::Value, pointer: bool) -> Result<Option<serde_json::Value>, String> {
    let before = std::mem::replace(&mut session.apart.lock().unwrap().view, view.clone());
    if let Some(window) = app.get_webview_window(MAP) {
        session.mail.lock().unwrap().put(MAP, "view", view);
        to_front(&window);
        tell(&app, MAP, "mail");
        return Ok(Some(before));
    }
    let at = pointer.then(|| app.cursor_position().ok()).flatten().map(|p| (p.x as i32, p.y as i32));
    show_map(&app, &session, at, true).map_err(|e| {
        log::write(format!("окно карты: {e}"));
        e.to_string()
    })?;
    Ok(None)
}

/// После запуска: окно карты было открыто, открываем снова. false: не было
#[tauri::command(async)]
fn map_restore(app: AppHandle, session: State<Session>) -> bool {
    if app.get_webview_window(MAP).is_some() {
        return true;
    }
    let open = session.apart.lock().unwrap().open;
    open && show_map(&app, &session, None, false).map_err(|e| log::write(format!("окно карты: {e}"))).is_ok()
}

fn show_map(app: &AppHandle, session: &Session, at: Option<(i32, i32)>, focus: bool) -> tauri::Result<()> {
    let main = app.config().app.windows.first().expect("описание основного окна");
    let mut builder = WebviewWindowBuilder::new(app, MAP, WebviewUrl::default())
        .title("Lost in Tarkov")
        .inner_size(960.0, 720.0)
        .min_inner_size(520.0, 440.0)
        .decorations(false)
        .shadow(true)
        .visible(false)
        .focused(focus);
    if let Some(color) = main.background_color {
        builder = builder.background_color(color);
    }
    if let Some(args) = &main.additional_browser_args {
        // Те же, что у основного: иначе WebView2 заведёт второй браузер, а этот к тому же пойдёт в сеть
        builder = builder.additional_browser_args(args);
    }
    let window = builder.build()?;
    let kept = session.apart.lock().unwrap().clone();
    let screens: Vec<[i32; 4]> = window
        .available_monitors()?
        .iter()
        .map(|m| [m.position().x, m.position().y, m.size().width as i32, m.size().height as i32])
        .collect();
    let place = kept.rect.and_then(|r| fitting(r, &screens));
    if let Some([x, y, w, h]) = place {
        // Сперва место: у другого монитора может быть другой масштаб
        window.set_position(PhysicalPosition::new(x, y))?;
        window.set_size(PhysicalSize::new(w as u32, h as u32))?;
    }
    if let Some((x, y)) = at {
        let size = window.outer_size()?;
        window.set_position(PhysicalPosition::new(x - size.width as i32 / 3, y - 16))?;
    } else if place.is_none() {
        window.center()?;
    }
    window.set_always_on_top(kept.pinned)?;
    if kept.maximized && at.is_none() {
        window.maximize()?;
    }
    window.show()?;
    if focus {
        window.set_focus()?;
    } else if let Some(main) = app.get_webview_window(MAIN) {
        main.set_focus()?;
    }
    frame::attach(&window);
    window.with_webview(|view| calm::watch(MAP, &view.environment()))?;
    session.apart.lock().unwrap().open = true;
    session.save_window();
    Ok(())
}

#[tauri::command]
fn map_pin(app: AppHandle, session: State<Session>, on: bool) {
    session.apart.lock().unwrap().pinned = on;
    if let Some(window) = app.get_webview_window(MAP) {
        let _ = window.set_always_on_top(on);
    }
    session.save_window();
}

/// Кнопка «Вернуть во вкладку»
#[tauri::command]
fn map_return(app: AppHandle, session: State<Session>) {
    if let Some(window) = app.get_webview_window(MAP) {
        map_closed(&app, &session, true);
        let _ = window.destroy();
        if let Some(main) = app.get_webview_window(MAIN) {
            to_front(&main);
        }
    }
}

/// Окно карты закрывается: карта возвращается вкладкой
fn map_closed(app: &AppHandle, session: &Session, front: bool) {
    let view = {
        let mut apart = session.apart.lock().unwrap();
        if !std::mem::replace(&mut apart.open, false) {
            return;
        }
        apart.view.clone()
    };
    calm::forget(MAP);
    mark(&FOCUSED, MAP, false);
    mark(&ASLEEP, MAP, false);
    session.save_window();
    session.mail.lock().unwrap().put(MAIN, "back", serde_json::json!({ "view": view, "front": front }));
    tell(app, MAIN, "mail");
}

/// Где стоит окно карты. Развёрнутое и свёрнутое место не меняют
fn map_moved(window: &WebviewWindow, session: &Session) {
    if window.is_minimized().unwrap_or(true) || !window.is_visible().unwrap_or(false) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let mut apart = session.apart.lock().unwrap();
    apart.maximized = maximized;
    if let (false, Ok(at), Ok(size)) = (maximized || window.is_fullscreen().unwrap_or(false), window.outer_position(), window.inner_size()) {
        apart.rect = Some([at.x, at.y, size.width as i32, size.height as i32]);
    }
}

// ---------- Режим рейда ----------

#[tauri::command]
fn raid_status(app: AppHandle, window: WebviewWindow) -> raid::Status {
    if window.label() == RAID {
        // Страница готова
        let _ = window.with_webview(move |view| calm::keep(&view.controller(), move || settle(app)));
    }
    raid::status()
}
#[tauri::command(async)]
fn raid_set(app: AppHandle, on: bool) -> raid::Status {
    raid::set(&app, on)
}
#[tauri::command(async)]
fn raid_keys(app: AppHandle, keys: [String; 2]) -> raid::Status {
    raid::set_keys(&app, keys)
}
/// Клавишу нажали в нашем окне
#[tauri::command(async)]
fn raid_press(app: AppHandle, view: raid::View) {
    raid::press(&app, view);
}
#[tauri::command(async)]
fn raid_hide(app: AppHandle) {
    raid::hide(&app);
}
/// Страница сама перешла к другому виду
#[tauri::command(async)]
fn raid_turned(app: AppHandle, view: raid::View) {
    raid::turned(&app, view);
}
#[tauri::command]
fn raid_seen(number: u64) {
    raid::seen(number);
}

static LEAVING: AtomicBool = AtomicBool::new(false);

/// Основное окно записало вкладки: можно закрываться
#[tauri::command]
fn leave(app: AppHandle) {
    app.state::<Session>().save_window();
    app.exit(0);
}

fn on_window(window: &WebviewWindow, event: &WindowEvent) {
    let app = window.app_handle();
    if window.label() == RAID {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            raid::hide(app);
        }
        return window_changed(window, event);
    }
    let session = app.state::<Session>();
    let main = window.label() == MAIN;
    match event {
        WindowEvent::CloseRequested { api, .. } if main => {
            if asleep(MAIN) || LEAVING.swap(true, Ordering::AcqRel) {
                return leave(app.clone());
            }
            // Страница дописывает вкладки. Не ответит: закроемся и так
            api.prevent_close();
            raid::hide(app);
            let _ = window.hide();
            tell(app, MAIN, "closing");
            tell(app, MAP, "closing");
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(1000));
                leave(app);
            });
        }
        WindowEvent::CloseRequested { .. } => map_closed(app, &session, false),
        WindowEvent::Moved(_) if !main => map_moved(window, &session),
        WindowEvent::Resized(_) if !main => map_moved(window, &session),
        _ => {}
    }
    if matches!(event, WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. }) {
        frame::place(window);
    }
    window_changed(window, event);
}

fn answer(kind: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder().header(header::CONTENT_TYPE, kind).header(header::CACHE_CONTROL, "no-store").body(body).unwrap()
}

fn missing() -> Response<Vec<u8>> {
    Response::builder().status(StatusCode::NOT_FOUND).body(Vec::new()).unwrap()
}

/// Свои адреса картинок: файлы читаются в фоне, окно не ждёт
fn serve<R: Runtime>(
    find: fn(&AppHandle<R>, &str, Option<&str>) -> Option<Response<Vec<u8>>>,
) -> impl Fn(UriSchemeContext<'_, R>, tauri::http::Request<Vec<u8>>, UriSchemeResponder) + Send + Sync + 'static {
    move |context, request, responder| {
        let app = context.app_handle().clone();
        let path = percent_encoding::percent_decode_str(request.uri().path().trim_start_matches('/')).decode_utf8_lossy().into_owned();
        let query = request.uri().query().map(str::to_owned);
        tauri::async_runtime::spawn_blocking(move || responder.respond(find(&app, &path, query.as_deref()).unwrap_or_else(missing)));
    }
}

/// Картинка: `i/номер` значок предмета, `q/имя` фото квеста (`?s`: уменьшенное), остальное фото выходов
fn photo<R: Runtime>(app: &AppHandle<R>, path: &str, query: Option<&str>) -> Option<Response<Vec<u8>>> {
    if let Some(name) = path.strip_prefix("i/") {
        return app.state::<Store>().icon(name).map(|b| answer("image/webp", b));
    }
    if let Some(name) = path.strip_prefix("s/") {
        return app.state::<Store>().sign(name).map(|b| answer("image/webp", b));
    }
    if let Some(name) = path.strip_prefix("q/") {
        return app.state::<Shots>().photo(name, query == Some("s")).map(|b| answer("image/webp", b));
    }
    app.state::<Store>().photo(path).map(|b| answer("image/webp", b))
}

/// Кусок подложки: `карта/этаж/z/x/y`, этаж `base` или номер
fn tile<R: Runtime>(app: &AppHandle<R>, path: &str, _: Option<&str>) -> Option<Response<Vec<u8>>> {
    let parts: Vec<&str> = path.split('/').collect();
    let [map, floor, z, x, y] = parts[..] else { return None };
    let floor = if floor == "base" { None } else { Some(floor.parse().ok()?) };
    let floor = app.state::<Store>().has_map(map, floor)?;
    let pack = app.state::<Shots>().pack()?;
    match pack.tile(map, floor.as_deref(), z.parse().ok()?, x.parse().ok()?, y.parse().ok()?) {
        Ok(Tile::Found(body)) => Some(answer("image/webp", body)),
        // Точка 1×1: здесь на рисунке пусто
        Ok(Tile::Missing) => Some(answer("image/png", include_bytes!("empty.png").to_vec())),
        Err(e) => {
            log::write(format!("пакет карт: {e}"));
            None
        }
    }
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            // Проверки собранной программы идут в своей папке и не трогают прогресс игрока
            let dir = std::env::var_os("TARKOV_INFO_DATA").map(PathBuf::from).map_or_else(|| app.path().app_local_data_dir(), Ok)?;
            log::init(&dir.join("log.txt"));
            let own = app.path().resource_dir()?;
            app.manage(Store::open(own.join("data")));
            app.manage(Shots::open(&dir, &own.join("packs")));
            app.manage(Progress::new(&dir));
            app.manage(Session::open(&dir));
            if let Some(window) = app.get_webview_window(MAIN) {
                frame::attach(&window);
                window.with_webview(|view| calm::watch(MAIN, &view.environment()))?;
            }
            std::thread::spawn(move || store::remove_old_cache(&dir));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let Some(view) = window.app_handle().get_webview_window(window.label()) {
                on_window(&view, event);
            }
        })
        .register_asynchronous_uri_scheme_protocol("tile", serve(tile))
        .register_asynchronous_uri_scheme_protocol("photo", serve(photo))
        .invoke_handler(tauri::generate_handler![
            catalog, map_data, map_svg, dataset, card, find, marks, places, report, open_link, map_drawn, images_status,
            pack_choose, progress_load, progress_save, progress_export, progress_import,
            tabs_load, tabs_save, mail, mail_send, map_state, map_view, map_open, map_restore, map_pin, map_return, leave,
            raid_status, raid_set, raid_keys, raid_press, raid_hide, raid_turned, raid_seen
        ])
        .run(tauri::generate_context!())
        .expect("не удалось запустить приложение");
}
