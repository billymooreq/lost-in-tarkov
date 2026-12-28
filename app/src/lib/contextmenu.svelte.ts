// Меню по правой кнопке: одно на окно.
export interface MenuItem {
  label: string;
  action: () => void;
  off?: boolean;
}
let shown = $state.raw<{ x: number; y: number; items: MenuItem[] } | null>(null);
export const menu = {
  get shown() {
    return shown;
  },
  open(x: number, y: number, items: MenuItem[]) {
    shown = { x, y, items };
  },
  close() {
    shown = null;
  },
};
