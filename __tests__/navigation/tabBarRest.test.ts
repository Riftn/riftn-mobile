import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { androidButtonStrip, restDrop, TAB_BAR_CONTENT_INSET, TAB_BAR_REVEAL_ZONE } from "../../navigation/tabBarLayout";

it("the comment box comes down with the bar, never into the strip that brings it back", () => {
  expect(restDrop(TAB_BAR_CONTENT_INSET, 0, 0)).toBe(0);
  expect(restDrop(TAB_BAR_CONTENT_INSET, 1, 0)).toBe(TAB_BAR_CONTENT_INSET);
  expect(restDrop(TAB_BAR_CONTENT_INSET, 1, 1)).toBe(TAB_BAR_CONTENT_INSET - TAB_BAR_REVEAL_ZONE);
  expect(restDrop(TAB_BAR_CONTENT_INSET, 0, 1)).toBe(TAB_BAR_CONTENT_INSET - TAB_BAR_REVEAL_ZONE);
  expect(restDrop(0, 1, 1)).toBe(0);
});

it("the solid strip is only there behind Android's three buttons", () => {
  expect(androidButtonStrip(48, "android")).toBe(48);
  expect(androidButtonStrip(24, "android")).toBe(0);
  expect(androidButtonStrip(0, "android")).toBe(0);
  expect(androidButtonStrip(48, "ios")).toBe(0);
});

it("Explore's scroll drives the bottom bar", () => {
  const explore = readFileSync(resolve(__dirname, "../../screens/SearchScreen.tsx"), "utf8");
  expect(explore).toContain("tabBarHide.value = shown ? 0 : TAB_BAR_HIDDEN");
});
