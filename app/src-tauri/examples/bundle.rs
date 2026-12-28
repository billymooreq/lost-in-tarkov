//! Собирает данные карт из скачанного тем же кодом, что читает их в программе.
//! Запускается из `npm run data:update`: bundle <папка со скачанным> <папка с нашими рисунками> <папка data>
fn main() {
    let mut args = std::env::args().skip(1).map(std::path::PathBuf::from);
    let mut next = |what: &str| args.next().unwrap_or_else(|| panic!("не указана {what}"));
    let (raw, drawn, target) = (next("папка со скачанным"), next("папка с рисунками"), next("папка data"));
    match tarkov_info_lib::store::bundle(&raw, &drawn, &target) {
        Ok(maps) => println!("Карт: {maps}"),
        Err(e) => {
            eprintln!("Прежние данные оставлены. {e}");
            std::process::exit(1);
        }
    }
}
