// Фото: откуда они берутся и что подключено сейчас.
import { type Images, imagesStatus, photoUrl, questPhoto } from "./api";

let status = $state.raw<Images>({ pack: null, photos: null, complete: false });

export const images = {
  get status() {
    return status;
  },
  /** пакет фото на месте */
  get on() {
    return status.photos !== null;
  },
};
export const setImages = (next: Images) => (status = next);
export const loadImages = async () => setImages(await imagesStatus());

export interface Shot {
  src: string;
  thumb: string;
  /** если крупного снимка не оказалось */
  fallback?: string;
  name: string;
}
/** Снимок своего выхода лежит в пакете фото, остальные внутри программы */
export const packedShot = (file: string, name: string): Shot => (file.includes("/") ? questShot(file, name) : { src: photoUrl(file), thumb: photoUrl(file, true), name });
export const questShot = (name: string, caption: string): Shot => ({ src: questPhoto(name), thumb: questPhoto(name, true), fallback: questPhoto(name, true), name: caption });
/** Имя говорит о месте только у снимков второй базы: `2/фото/места/…` */
export const hasCaption = (file: string) => file.startsWith("2/");
/** «02 Вход в дом.jpg»: подпись снимка это имя файла */
export const captionOf = (file: string) => {
  const name = file.split("/").pop()!.replace(/\.\w+$/, "").replace(/^\d+\s*/, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
};
