import { mount } from "svelte";
import "@fontsource-variable/inter/wght.css";
import "./app.css";
import { getCatalog, mapState, tabsLoad } from "./lib/api";
import { apart, app, raid } from "./lib/app.svelte";

const target = document.getElementById("app")!;
if (apart) {
  void Promise.all([import("./MapWindow.svelte"), getCatalog(), mapState()]).then(([{ default: MapWindow }, catalog, state]) => {
    app.startApart(catalog, state.view);
    mount(MapWindow, { target, props: { pinned: state.pinned } });
  });
} else {
  if (raid) {
    document.documentElement.classList.add("glass");
    document.title = "Lost in Tarkov: raid";
    void import("./lib/raid/raid.svelte").then(({ guardRaid }) => guardRaid());
  }
  void Promise.all([import("./App.svelte"), getCatalog(), tabsLoad()]).then(([{ default: App }, catalog, text]) => {
    app.start(catalog, text);
    mount(App, { target });
  });
}
