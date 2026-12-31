import { bottomGestureGap, topGestureGap, BOTTOM_GESTURE_GAP, TOP_GESTURE_GAP } from "../../libs/system-edges";

describe("system edge gaps", () => {
  it("keeps drag targets clear of the home bar and status bar swipes", () => {
    // iPhone 13: 47pt status bar, 34pt home bar.
    expect(topGestureGap(47)).toBe(TOP_GESTURE_GAP);
    expect(bottomGestureGap(34)).toBe(BOTTOM_GESTURE_GAP);
  });

  it("adds nothing on a phone with no inset there", () => {
    expect(topGestureGap(0)).toBe(0);
    expect(bottomGestureGap(0)).toBe(0);
  });
});
