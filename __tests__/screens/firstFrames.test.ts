import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { NO_TAB_BAR } from "../../navigation/tabBarPages";
import { ScreenNames } from "../../navigation/ScreenNames";

const root = resolve(__dirname, "../..");
const read = (file: string) => readFileSync(join(root, file), "utf8");

/**
 * Things that looked right in a picture and wrong in the first moments after a
 * tap: a page under the clock, a logo missing, a box that flashes and leaves.
 */
describe("the first frames after a tap", () => {
  it("no full screen pop-up trusts SafeAreaView, which measures nothing inside a Modal on Android", () => {
    const files = execSync("git grep -l SafeAreaView -- 'components/*.tsx' 'screens/*.tsx'", { cwd: root, encoding: "utf8" }).trim().split("\n");
    const wrong = files.filter((file) => read(file).split(/<Modal\b/).slice(1)
      .some((part) => part.split("</Modal>")[0].includes("<SafeAreaView")));
    expect(wrong).toEqual([]);
  });

  it("the sign-in logo and headline don't wait for a picture to load", () => {
    const sign = read("components/auth/LoginSign.tsx");
    expect(sign).toMatch(/entering=\{FadeIn\.duration/);
    expect(sign).not.toMatch(/onLoad=/);
  });

  it("the sign-in page takes its height from the frame, which counts both phone bars", () => {
    const page = read("screens/auth/SignInScreen.tsx");
    expect(page).toContain("useSafeAreaFrame()");
    expect(page).not.toContain("useWindowDimensions");
  });

  it("the comment box of a post starts out of sight and slides in", () => {
    const post = read("screens/FeedDetailScreen.tsx");
    expect(post).toContain("const composerAway = useSharedValue(1)");
    expect(post).toContain("opacity: composerAway.value === 1 ? 0 : 1");
  });

  it("Chestard has no bottom bar over the game", () => {
    expect(NO_TAB_BAR.has(ScreenNames.Chestard)).toBe(true);
  });
});
