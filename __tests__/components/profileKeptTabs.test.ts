import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

const visitor = read("components/UserProfile/UserProfileBottomContentTabs.tsx");
const own = read("components/Profile/ProfileTabs.tsx");
const collapse = read("components/Profile/useProfileCollapse.ts");
const tabBar = read("components/Profile/ProfileTabBar.tsx");
const pane = read("components/Profile/profilePaneScroll.tsx");
const rnPatch = read("patches/react-native+0.83.10.patch");

describe("profile tabs switch without rebuilding", () => {
  it("raises covered visitor search rows without resetting a reader's later scroll", () => {
    const toolbar = read("components/Profile/ProfileContentToolbar.tsx");
    expect(toolbar).toContain("measureInWindow");
    expect(toolbar).toContain("y + height + (StatusBar.currentHeight ?? 0)");
    expect(toolbar).toContain("rowBottom + 12 - endCoordinates.screenY");
    expect(toolbar).toContain("if (overlap > 0) restore = revealSearch(overlap)");
    expect(visitor).toContain("revealSearch={revealSearch}");
    expect(visitor).toContain("Math.abs((tabOffsets.value[tab] ?? 0) - target) > 2");
  });

  it("keeps the search field attached through keyboard dismissal on explicit close", () => {
    const toolbar = read("components/Profile/ProfileContentToolbar.tsx");
    expect(toolbar).toContain("if (!field?.isFocused())");
    expect(toolbar).toMatch(/closeAfterBlur\.current = true;\s*field\.blur\(\);\s*};/);
    expect(toolbar).toMatch(/onBlur=\{\(\) => \{\s*if \(closeAfterBlur\.current\) finishClose\(\);/);
    expect(toolbar).toContain("cancelAnimationFrame(frame)");
  });

  it("keeps opened tabs mounted in a hidden Activity on both profiles", () => {
    expect(pane).toContain('mode={active || shown ? "visible" : "hidden"}');
    for (const source of [visitor, own]) {
      expect(source).toContain("<ProfilePane");
      expect(source).toContain("MAX_KEPT_TABS");
      expect(source).toContain("tabOffsets");
    }
  });

  it("never mounts speculative Android lists or changes parent state while pinning", () => {
    for (const source of [visitor, own]) {
      const timer = source.indexOf(".slice(0, PRERENDERED_TABS)");
      const effect = source.slice(source.lastIndexOf("useEffect(() => {", timer), timer);
      expect(effect).toContain('if (Platform.OS === "android") return;');
      expect(source).toContain("<ProfileStickyOverlay pinned=");
      expect(source).not.toContain("setStickyVisible");
    }
    const overlay = read("components/Profile/ProfileStickyOverlay.tsx");
    expect(overlay).toContain('pointerEvents={visible ? "auto" : "none"}');
    expect(overlay).toContain('accessibilityElementsHidden={!visible}');
  });

  it("gives the sort and filter row to its own tabs, not to whichever tab is active", () => {
    // A header shared by every tab that grew or lost the row with the active
    // tab made every switch between Home / Images / Videos and the other tabs
    // jump the list under the tab bar.
    expect(own).toContain("CONTENT_BACKED_TABS.includes(key) ? contentListHeader : plainListHeader");
    expect(visitor).toContain("CONTENT_BACKED_TABS.includes(tab) ? contentListHeader : plainListHeader");
    expect(own).not.toMatch(/CONTENT_BACKED_TABS\.includes\(activeKey\) && \(\s*<>\s*<ProfileContentToolbar/);
  });

  it("keeps a hidden tab's native views so its lists keep their spot", () => {
    expect(pane).toContain('nativeID="keep-mounted"');
    expect(rnPatch).toContain('"keep-mounted" === hiddenProps.nativeID');
  });

  it("gives each kept tab its own list ref", () => {
    expect(visitor).toContain("listRefFor(tab)");
    expect(visitor).not.toMatch(/listRef=\{listRef\}/);
  });

  it("ignores the zero measurements of hidden header copies", () => {
    expect(collapse).toContain("if (bottom > 0) identityBottom.value = bottom");
    expect(collapse).toContain("if (bottom > 0) actionsBottom.value = bottom");
    expect(visitor).toMatch(/if \(height > 0\) \{\s*headerHeightShared\.value = height;/);
    expect(own).toMatch(/if \(height > 0\) \{ headerHeight\.value = height;/);
  });

  it("keeps the images grid when coming back to the same query", () => {
    const images = read("components/Profile/ImagesRoute.tsx");
    for (const source of [visitor, own]) expect(source).toContain("<ImagesRoute");
    expect(images).toContain('queryKey: ["profile-images", viewer, feedParams]');
    expect(images).toContain("staleTime: TAB_LIST_FRESH_MS");
  });
});

describe("profile tab switch keeps the header still", () => {
  const { profileTabTarget } = require("../../components/Profile/profileTabTarget");
  it("opens the new tab at the same height while the header is in view", () => {
    expect(profileTabTarget(180, 900, 500)).toBe(180);
    expect(profileTabTarget(0, 700, 500)).toBe(0);
  });
  it("keeps the bar pinned once it is pinned, at the tab's own spot when lower", () => {
    expect(profileTabTarget(1400, undefined, 500)).toBe(500);
    expect(profileTabTarget(1400, 200, 500)).toBe(500);
    expect(profileTabTarget(1400, 2600, 500)).toBe(2600);
  });
  it("places every tab's lists through the pane context on both profiles", () => {
    for (const source of [visitor, own]) {
      expect(source).toContain("scroll={");
      expect(source).toContain("profileTabTarget(");
    }
  });
});

describe("pinned profile tab rail", () => {
  // A software-layer mask invalidated itself on every draw and kept the app
  // redrawing at full rate while the profile sat still.
  it("does not render its edge mask in software", () => {
    expect(tabBar).not.toContain('androidRenderingMode="software"');
  });
});
