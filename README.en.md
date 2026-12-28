# Lost in Tarkov

[Русский](README.md) | **English**

A free app for Escape from Tarkov players. Maps, quests and items in one place, offline, in Russian and English.

https://github.com/user-attachments/assets/5b461f34-3fbf-48d7-aaac-ef3f723a8268

- **Maps**: extracts and their conditions, keys, doors, loot, containers, levers, building floors.
- **Quests**: walkthroughs, a quest tree, your progress marks. Quest locations are shown on the map.
- **Items**: where to find them, what a key opens, how many you still need.
- **Over the game**: turn on "Raid mode", then press M for the map or `<` for the whole app. The game must run in Borderless mode.

The app has no connection to the game itself: it does not read its memory or files and does not press anything. This is not a guarantee against the anti-cheat, we do not know its rules.

## How to install

1. Open the [latest release](https://github.com/billymooreq/lost-in-tarkov/releases/latest) and download the file ending in `setup.exe`.
2. Run it. Windows may warn about an unknown publisher: click "More info", then "Run anyway".
3. Had "Tarkov Info" installed? The installer removes it for you and keeps your progress.

You need 64-bit Windows 10 or 11 and about 600 MB of disk space.

## How to build it yourself

You need [Node.js](https://nodejs.org/) 24 and [Rust](https://rustup.rs/).

```
cd app
npm ci
npm run check
npm test
npm run tauri build
```

The app will be in `app/src-tauri/target/release`. All the data is in the code except the large file with quest photos: a self-built app works without them. To get the photos, copy the `packs` folder from the installed app into the folder of the one you built.

You cannot rebuild the data from here (`npm run data:update`, `npm run release`): that needs the source databases, which are not included.

## License

Do whatever you want with the code: change it, copy it, share it, no need to ask ([LICENSE](LICENSE)). The maps and some of the data have their own terms, [listed here](THIRD-PARTY.md).

Made by fans, not affiliated with Battlestate Games.
