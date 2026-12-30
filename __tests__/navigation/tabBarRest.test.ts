import { restDrop, TAB_BAR_CONTENT_INSET, TAB_BAR_REVEAL_ZONE } from "../../navigation/tabBarLayout";

it("the comment box comes down with the bar, never into the strip that brings it back", () => {
  expect(restDrop(TAB_BAR_CONTENT_INSET, 0, 0)).toBe(0);
  expect(restDrop(TAB_BAR_CONTENT_INSET, 1, 0)).toBe(TAB_BAR_CONTENT_INSET);
  expect(restDrop(TAB_BAR_CONTENT_INSET, 1, 1)).toBe(TAB_BAR_CONTENT_INSET - TAB_BAR_REVEAL_ZONE);
  expect(restDrop(TAB_BAR_CONTENT_INSET, 0, 1)).toBe(TAB_BAR_CONTENT_INSET - TAB_BAR_REVEAL_ZONE);
  expect(restDrop(0, 1, 1)).toBe(0);
});
