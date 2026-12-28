// Набор подложек, вшитый в программу.
import { readFileSync } from "node:fs";
import type { MapConfig } from "../src/lib/config";

export const DATA = "src-tauri/data";
export const MAPS = (JSON.parse(readFileSync(`${DATA}/mapset.json`, "utf8")) as { maps: MapConfig[] }).maps;
export const read = (name: string): unknown => JSON.parse(readFileSync(`${DATA}/${name}`, "utf8"));
