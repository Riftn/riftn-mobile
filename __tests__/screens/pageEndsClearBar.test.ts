import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { NO_TAB_BAR, runsBehindButtons } from "../../navigation/tabBarPages";
import { ScreenNames } from "../../navigation/ScreenNames";

/**
 * The bottom bar floats over every page that isn't in NO_TAB_BAR. Half the
 * pages ended their list only 24 to 48px above the edge, so the last row (and
 * the NFT market's Buy button) sat under it.
 */
const folder = resolve(__dirname, "../../screens");
/** Pages with no bar over them, plus the Arcade hub, whose layout is being redrawn. */
const WITHOUT_BAR = new Set(["Arcade", "Chestard", "ArcadeChessOnline", "SignInTv", "AIChat", "CreatorFlow", "CreatorFlowView", "Creator", "LaunchpadCreate", "WorkEdit", "WorkPost", "Maboroshi", "BuilderPreview", "UploadQueue", "LiveStudio", "VideoRemix", "StageRecording", "Builder", "Okey", "TV", "Cinema"]);

it("every list on a page with the bottom bar ends above it", () => {
  const short = readdirSync(folder)
    .filter((file) => file.endsWith("Screen.tsx") && !WITHOUT_BAR.has(file.replace("Screen.tsx", "")))
    .flatMap((file) => readFileSync(join(folder, file), "utf8").split("\n")
      .filter((line) => /contentContainerStyle/.test(line) && /paddingBottom: insets\.bottom \+ [1-7]?\d\b/.test(line))
      .map((line) => `${file}: ${line.trim()}`));
  expect(short).toEqual([]);
});

it("the page that lets another app in keeps its buttons free of the bar", () => {
  expect(NO_TAB_BAR.has(ScreenNames.ConnectApproval)).toBe(true);
});

it("the Arcade has no bar, and still fills the screen behind the phone's own buttons", () => {
  expect(NO_TAB_BAR.has(ScreenNames.Arcade)).toBe(true);
  expect(runsBehindButtons(ScreenNames.Arcade)).toBe(true);
  expect(runsBehindButtons(ScreenNames.ArcadeGame)).toBe(false);
});
