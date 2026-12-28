import { describe, expect, it } from "vitest";
// @ts-expect-error скрипт сборки без типов
import { inSources, inText } from "../scripts/safety.mjs";

describe("программа не связана с игрой", () => {
  it("в коде и в своих библиотеках нет запрещённых вызовов Windows", () => expect(inSources()).toEqual([]));
  it("проверка их узнаёт", () => {
    expect(inText("SetWindowsHookExW(1) GetAsyncKeyState SendInput( FindWindowExW")).toEqual(["SetWindowsHookEx", "GetAsyncKeyState", "SendInput"]);
    expect(inText("GetKeyState RegisterHotKey SetForegroundWindow GetCursorPos")).toEqual([]);
  });
});
