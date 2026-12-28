// Просмотр фото крупно: один на всю программу.
import type { Shot } from "./images.svelte";

let shown = $state.raw<{ photos: Shot[]; index: number } | null>(null);
export const viewer = {
  get shown() {
    return shown;
  },
  open(photos: Shot[], index: number) {
    if (photos[index]) shown = { photos, index };
  },
  step(by: number) {
    if (shown) shown = { ...shown, index: (shown.index + by + shown.photos.length) % shown.photos.length };
  },
  close() {
    shown = null;
  },
};
