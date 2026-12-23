import { readFileSync } from "fs";
import { join } from "path";

const source = readFileSync(join(__dirname, "../../navigation/FloatingBottomTabBar.tsx"), "utf8");

describe("folded bottom bar button (iOS)", () => {
  it("opens the bar on touch instead of sending Home's scroll-to-top tap", () => {
    const at = source.indexOf("{showShortcut && (");
    const block = source.slice(at, at + 700);
    expect(block).toContain("onPress={unfold}");
    expect(block).toContain("onPressStart={unfold}");
    expect(block).not.toContain("onPress={handlePress}");
  });

  it("brings the header back and slides the bar open quickly", () => {
    const at = source.indexOf("const unfold = useCallback");
    const body = source.slice(at, at + 400);
    expect(body).toContain("headerTranslateY.value = 0");
    expect(body).toContain("tabSlideTarget.value = 0");
    expect(body).toMatch(/duration: reducedMotion \? 0 : 220/);
  });
});
