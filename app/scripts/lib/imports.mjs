// Какие функции Windows просит готовая программа: таблица импорта exe, обычная и отложенная
import { readFileSync } from "node:fs";
export function importsOf(file) {
  const b = readFileSync(file);
  const pe = b.readUInt32LE(0x3c), sections = b.readUInt16LE(pe + 6), opt = pe + 24, size = b.readUInt16LE(pe + 20);
  const table = Array.from({ length: sections }, (_, i) => { const s = opt + size + i * 40; return { va: b.readUInt32LE(s + 12), len: Math.max(b.readUInt32LE(s + 8), b.readUInt32LE(s + 16)), at: b.readUInt32LE(s + 20) }; });
  const off = (rva) => { const s = table.find((x) => rva >= x.va && rva < x.va + x.len); return s ? rva - s.va + s.at : -1; };
  const text = (rva) => { const at = off(rva); return b.toString("latin1", at, b.indexOf(0, at)); };
  const found = [];
  const names = (dll, thunks) => { for (let t = off(thunks); ; t += 8) { const v = b.readBigUInt64LE(t); if (!v) break; found.push(`${dll.toLowerCase()}!${v >> 63n ? "#" + (v & 0xffffn) : text(Number(v) + 2)}`); } };
  const dir = (i) => b.readUInt32LE(opt + 112 + i * 8);
  if (dir(1)) for (let d = off(dir(1)); b.readUInt32LE(d + 12); d += 20) names(text(b.readUInt32LE(d + 12)), b.readUInt32LE(d) || b.readUInt32LE(d + 16));
  if (dir(13)) for (let d = off(dir(13)); b.readUInt32LE(d + 4); d += 32) names(text(b.readUInt32LE(d + 4)), b.readUInt32LE(d + 16));
  return found.sort();
}
