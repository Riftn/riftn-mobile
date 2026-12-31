import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BADGE_ORDER, badgeImage, getBadgeHoverOpticalStyle, getInlineBadgeOpticalStyle } from "../libs/misc";
import { getNameArtStyle } from "../libs/nameBadgeLayout";
import { badgeHoverArt } from "../libs/badgeHoverArt";
import { PREMIUM_TICK_PATHS } from "../libs/premiumTick";

const ROOT = join(__dirname, "..");
const files = ["components", "screens"].flatMap((folder) =>
  (readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" }) as string[]).map((name) => `${folder}/${name.replace(/\\/g, "/")}`),
).filter((name) => name.endsWith(".tsx"));

/** The shared parts, and places that show a badge as a thing of its own, with no name before it. */
const OWN = new Set([
  "components/common/NameBadge.tsx",
  "components/common/BadgeArtwork.tsx",
  "components/Premium/PremiumMark.tsx",
  "components/Premium/PremiumNote.tsx",
  "components/Premium/NameBadgePicker.tsx",
  // Profile badge groups are centred on each other (getProfileBadgeStyle).
  "components/Profile/ProfileHeader.tsx",
  "components/Profile/BadgeOrderSheet.tsx",
  "components/UserProfile/UserProfileHeader.tsx",
  "components/UserProfile/UserProfileSheetContent.tsx",
  "components/UserProfile/UserProfileSkeleton.tsx",
  "components/auth/SignInHandoff.tsx",
  // The weight of a reaction, at the end of its row.
  "components/Home/ReactionInfoSheet.tsx",
  "screens/PremiumScreen.tsx",
  // Pictures of a tier, not of a person.
  "components/Settings/LinkedWalletsRow.tsx",
  "components/common/BoostSheet.tsx",
  "components/Post/stats/StatsParts.tsx",
]);

describe("badges beside names", () => {
  it("are drawn by NameBadge, never by a screen of its own", () => {
    const wrong = files.filter((name) => {
      if (OWN.has(name)) return false;
      const text = readFileSync(join(ROOT, name), "utf8");
      return /<(?:BadgeArtwork|PremiumTick|PremiumCrown|PremiumArt|PremiumMark)\b/.test(text)
        || /get(?:Inline|Profile|)Badge(?:Hover)?(?:Optical)?Style\b/.test(text)
        // A plain picture of someone's badge.
        || (/getBadgeUrlFor|useAccountBadge/.test(text) && /<\w*Image\s+source=\{\w*[bB]adge\w*!?\}/.test(text));
    });
    expect(wrong).toEqual([]);
  });

  // Without the wallet nobody can tell who wears the blue tick, and the animal badge shows instead.
  it("know whose badge they are", () => {
    const wrong = files.filter((name) => [...readFileSync(join(ROOT, name), "utf8").matchAll(/<NameBadge\b[^>]*>/g)].some(([tag]) => !/\b(?:address|user)=/.test(tag)));
    expect(wrong).toEqual([]);
  });

  it("stand on one line at one height, whatever the badge", () => {
    for (const size of [10, 14, 16, 24]) {
      const height = size * 0.72 * 1.27;
      const tick = getNameArtStyle(size, 20);
      expect(tick.height).toBeCloseTo(height);
      expect(tick.transform[0].translateY + tick.height / 2).toBeCloseTo(size * 0.383);
      for (const tier of BADGE_ORDER) {
        const source = badgeImage(tier)!;
        const [top, bottom] = tier === "Killer Whale" ? [18, 119] : badgeHoverArt(tier)!.posterInk;
        const badge = getBadgeHoverOpticalStyle(source, size, 0, 20);
        const canvas = badge.height - 2 * badge.padding;
        expect(canvas * (bottom - top) / 128).toBeCloseTo(height);
        expect(badge.transform[0].translateY - canvas / 2 + canvas * bottom / 128).toBeCloseTo(size * 0.383);
        // Inside a run of text the bottom of the box is the line.
        const inline = getInlineBadgeOpticalStyle(source, size);
        expect(inline.transform[0].translateY).toBeCloseTo(inline.padding + canvas * (128 - bottom) / 128);
      }
    }
  });

  it("use one drawing of the tick, badges and videos alike", () => {
    expect(PREMIUM_TICK_PATHS.check).toBe("M7.5 12.4L10.7 15.6L16.7 8.9");
    const copies = files.filter((name) => readFileSync(join(ROOT, name), "utf8").includes(PREMIUM_TICK_PATHS.seal));
    expect(copies).toEqual([]);
  });
});
