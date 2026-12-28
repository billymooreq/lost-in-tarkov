// Чтение пакета фото: какие имена в нём есть. Нужно проверкам.
import { closeSync, fstatSync, openSync, readSync } from "node:fs";

/** Хеш имени FNV-1a, как в Rust (pack.rs) */
export function fnv(text) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(text, "utf8")) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return hash;
}
/** Имена и целость пакета. broken: сколько снимков записано не целиком или не туда */
export function names(path) {
  const file = openSync(path, "r");
  const start = Buffer.alloc(12);
  readSync(file, start, 0, 12, 0);
  const length = start.readUInt32LE(8);
  const head = Buffer.alloc(length);
  readSync(file, head, 0, length, 12);
  const { count, digest } = JSON.parse(head);
  const table = Buffer.alloc(count * 20);
  readSync(file, table, 0, table.length, 12 + length);
  const hashes = new Set();
  let broken = 0;
  let end = 12 + length + table.length;
  const first = Buffer.alloc(12);
  for (let i = 0; i < count; i++) {
    hashes.add(table.readBigUInt64LE(i * 20));
    const from = Number(table.readBigUInt64LE(i * 20 + 8));
    const size = table.readUInt32LE(i * 20 + 16);
    readSync(file, first, 0, 12, from);
    if (from !== end || first.toString("latin1", 0, 4) !== "RIFF" || first.readUInt32LE(4) + 8 !== size) broken++;
    end = from + size;
  }
  if (end !== fstatSync(file).size) broken++;
  closeSync(file);
  return { digest, broken, has: (name) => hashes.has(fnv(name)) };
}
