// «В новой вкладке» сразу для всех мест: средняя кнопка, Ctrl+щелчок и меню по правой.
// Всё, что куда-то ведёт, помечено data-go. Нажатие повторяется, но переход идёт в новую вкладку.
import { inNewTab } from "./app.svelte";
import { t } from "./i18n.svelte";
import { menu } from "./contextmenu.svelte";

const linkAt = (event: Event) => (event.target instanceof Element ? event.target.closest<HTMLElement>("[data-go]") : null);
const isField = (event: Event) => event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;

export function watchAside() {
  // Без этого Windows включает автопрокрутку
  addEventListener("mousedown", (event) => event.button === 1 && event.preventDefault());
  addEventListener("auxclick", (event) => {
    const link = event.button === 1 && linkAt(event);
    if (link) inNewTab(() => link.click());
  });
  addEventListener(
    "click",
    (event) => {
      const link = event.ctrlKey && linkAt(event);
      if (!link) return;
      event.preventDefault();
      event.stopPropagation();
      inNewTab(() => link.click());
    },
    true,
  );
  addEventListener("contextmenu", (event) => {
    if (isField(event) || (!event.defaultPrevented && String(getSelection()))) return;
    // Своё меню уже открыли дерево, карта или вкладка
    if (!event.defaultPrevented) {
      const link = linkAt(event);
      if (link) linkMenu(event.clientX, event.clientY, () => link.click());
    }
    event.preventDefault();
  });
}
export const linkMenu = (x: number, y: number, open: () => void) =>
  menu.open(x, y, [
    { label: t("menu.open"), action: open },
    { label: t("menu.openTab"), action: () => inNewTab(open) },
  ]);
