import { readFileSync } from "fs";
import { join } from "path";

const source = readFileSync(join(__dirname, "..", "..", "screens", "TVScreen.tsx"), "utf8");

describe("Live TV layout", () => {
  it("defers the country list and bounds channel rendering", () => {
    expect(source).toMatch(/queryFn: getAvailableCountries,\s*enabled: panel === "filters"/);
    expect(source.match(/windowSize=\{5\}/g)).toHaveLength(2);
    expect(source).toContain("encodeURIComponent(channel.id)");
  });

  // Search and the filter chip live in one row above the picture, and their
  // dropdown is drawn at the screen root: Android does not deliver taps to a
  // child drawn outside its parent's bounds.
  it("keeps search and the filter chip in the top row", () => {
    expect(source).toContain("<TVTopBar");
    expect(source).toContain("top={BAR_HEIGHT}");
    expect(source).not.toContain("<Modal");
  });

  // The page already sits between the clock and the bottom edge. Android's
  // keyboard height starts above the nav bar, and only the iPhone's counts the
  // home indicator, so only there is that strip taken off once.
  it("lifts the page by the room the keyboard really takes from it", () => {
    expect(source).toMatch(/import \{[^}]*\bPlatform\b[^}]*\} from "react-native"/);
    expect(source).toContain('const edge = Platform.OS === "ios" ? insets.bottom : 0;');
    expect(source).toContain("const lift = kbVisible ? Math.max(0, kbHeight - edge) : 0;");
    expect(source).toContain("const keys = useKeyboardLiftValue(insets.bottom);");
    expect(source).toContain("marginBottom: keys.value");
    expect(source).not.toContain("bottomInset=");
    expect(source).not.toContain("paddingTop: insets.top");
  });

  // Opened on one channel, the page used to start the first channel of the list
  // and then swap, and the row under the picture grew with the phone's height.
  it("opens in one layout, on the channel that was asked for", () => {
    expect(source).toContain("const waiting = opening || channels.isPending;");
    expect(source).toContain("const channel = waiting ? null : list[index] ?? null;");
    expect(source).not.toMatch(/minHeight: Math\.max\(68/);
  });
});
