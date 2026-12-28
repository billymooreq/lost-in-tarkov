# Библиотеки со своими правками

Обычные `tao` 0.38.0 и `muda` 0.22.3 с crates.io (Apache-2.0, у muda ещё MIT, лицензии внутри), только часть для Windows.
Убрано всё, что могло бы не понравиться защите игры: `SendInput`, `GetAsyncKeyState`, Raw Input, `SetCursorPos`,
`ClipCursor`, `SetWindowDisplayAffinity`. Правки помечены «Tarkov Info». Подключены в `Cargo.toml`, раздел `[patch.crates-io]`.

Обновилась версия Tauri: взять новые исходники, повторить правки. Забыли: сборку остановит `npm run safety`.
