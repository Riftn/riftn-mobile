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
    expect(source).toMatch(/top=\{insets\.top \+ BAR_HEIGHT\}/);
    expect(source).not.toContain("<Modal");
  });

  // The player is an edge-to-edge Modal: on Android the keyboard height leaves
  // out the nav bar, so dropping the nav-bar padding put the chat input that far
  // under the keyboard. Only iOS, whose keyboard height includes the home
  // indicator, may drop it.
  it("keeps the chat composer nav-bar padding on Android while typing", () => {
    expect(source).toMatch(/import \{[^}]*\bPlatform\b[^}]*\} from "react-native"/);
    expect(source).toContain('bottomInset={kbVisible && Platform.OS === "ios" ? 0 : insets.bottom}');
    expect(source).not.toContain("bottomInset={kbVisible ? 0 : insets.bottom}");
  });

  it("lifts the player by the raw keyboard height only once", () => {
    expect(source).toContain("marginBottom: kbVisible ? kbHeight : 0");
  });

  // Opened on one channel, the page used to start the first channel of the list
  // and then swap, and the row under the picture grew with the phone's height.
  it("opens in one layout, on the channel that was asked for", () => {
    expect(source).toContain("const waiting = opening || channels.isPending;");
    expect(source).toContain("const channel = waiting ? null : list[index] ?? null;");
    expect(source).not.toMatch(/minHeight: Math\.max\(68/);
  });
});
