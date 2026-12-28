import { fileURLToPath } from "node:url";
const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

export const APP = path("../..");
export const ROOT = path("../../..");
/** Базы пользователя: только читаем */
export const BASE = path("../../../tarkov-database");
export const BASE2 = path("../../../tarkov-database2");
/** Квесты: самая достоверная из баз */
export const BASE3 = path("../../../tarkov-database 3");
/** Предметы и метки карт: главная для них */
export const BASE4 = path("../../../tarkov-database 4");
/** Скачанное из сети, в git не попадает */
export const RAW = path("../../.cache/raw");
/** Заготовка из прежних источников для сборки карточек */
export const DEV = path("../../.cache/dev");
/** Что пишем руками: точки, сопоставления, переводы */
export const CONTENT = path("../../content");
/** Что вшивается в программу */
export const DATA = path("../../src-tauri/data");
