import fs from "fs";
import path from "path";

const source = fs.readFileSync(path.join(__dirname, "../../node_modules/react-native/Libraries/Text/Text.js"), "utf8");

/** The patched-in helper on its own (patches/react-native+0.83.10.patch). */
function helper(fontScale = 1) {
  const from = source.indexOf("const TAIL");
  const to = source.indexOf("type TextForwardRef");
  const code = source.slice(from, to).replace(/: (\$FlowFixMe|boolean)/g, "");
  return new Function("PixelRatio", `${code}; return roomForTails;`)({ getFontScale: () => fontScale }) as
    (style: Record<string, unknown>, scales: boolean) => { paddingBottom: number; marginBottom: number } | null;
}

describe("the tails of g, y and p on Android", () => {
  const room = helper();

  it("gives a tight line more room and takes the same back, so nothing moves", () => {
    for (const style of [{ fontSize: 16, lineHeight: 20 }, { fontSize: 13, lineHeight: 16 }, { fontSize: 32, lineHeight: 36 }]) {
      const got = room(style, true)!;
      // Manrope reaches 0.255 of its size below the line; the box must hold that.
      const below = 0.3 * style.fontSize + (style.lineHeight - 1.366 * style.fontSize) / 2;
      expect(below + got.paddingBottom).toBeGreaterThan(0.255 * style.fontSize + 0.5);
      expect(got.marginBottom).toBe(-got.paddingBottom);
    }
  });

  it("keeps the text's own padding and margin", () => {
    expect(room({ fontSize: 16, lineHeight: 20, marginBottom: 6 }, true)).toEqual({ paddingBottom: 2, marginBottom: 4 });
    expect(room({ fontSize: 16, lineHeight: 20, paddingVertical: 1 }, true)).toEqual({ paddingBottom: 2, marginBottom: -1 });
    expect(room({ fontSize: 16, lineHeight: 20, paddingBottom: 4 }, true)).toBeNull();
  });

  it("leaves roomy lines, filled labels and fixed heights alone", () => {
    expect(room({ fontSize: 14, lineHeight: 20 }, true)).toBeNull();
    expect(room({ fontSize: 16 }, true)).toBeNull();
    expect(room({ fontSize: 16, lineHeight: 20, backgroundColor: "#fff" }, true)).toBeNull();
    expect(room({ fontSize: 16, lineHeight: 20, height: 20 }, true)).toBeNull();
  });

  it("grows with the phone's text size", () => {
    expect(helper(2)({ fontSize: 16, lineHeight: 20 }, true)!.paddingBottom).toBe(3);
    expect(helper(2)({ fontSize: 16, lineHeight: 20 }, false)!.paddingBottom).toBe(2);
  });
});
