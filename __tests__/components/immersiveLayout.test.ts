import { inlineChannelStats, immersiveRailGap, immersiveRailRight, shortsEntryState } from "../../libs/immersiveLayout";

it("keeps the channel summary readable across rotation and larger text sizes", () => {
  expect(inlineChannelStats(390, 1)).toBe(false);
  expect(inlineChannelStats(639, 1)).toBe(false);
  expect(inlineChannelStats(640, 1)).toBe(true);
  expect(inlineChannelStats(659, 1.3)).toBe(true);
  expect(inlineChannelStats(659, 1.5)).toBe(false);
});

it("waits for focus and data and opens once per Shorts selection", () => {
  let launched = false;
  function step(selected: boolean, ready: boolean) {
    const next = shortsEntryState(selected, launched, ready);
    launched = next.launched;
    return next.launch;
  }
  expect(step(false, true)).toBe(false);
  expect(step(true, false)).toBe(false);
  expect(step(true, true)).toBe(true);
  expect(step(true, false)).toBe(false);
  expect(step(true, true)).toBe(false);
  expect(step(false, true)).toBe(false);
  expect(step(true, true)).toBe(true);
});

it("keeps the six counted actions clear of the controls on rotation", () => {
  expect(immersiveRailGap(744)).toBe(12);
  expect(immersiveRailGap(550)).toBe(2);
  expect(immersiveRailGap(450)).toBeNull();
  for (let height = 540; height < 850; height++) {
    expect(144 + 6 * 66 + 5 * immersiveRailGap(height)!).toBeLessThanOrEqual(height);
  }
});

it("places the phone rail inside the safe area with a 78pt pitch when space allows", () => {
  expect(390 - immersiveRailRight(0) - 52 / 2).toBe(352);
  expect(immersiveRailRight(48)).toBe(48);
  expect(48 + 2 + 16 + immersiveRailGap(744)!).toBe(78);
});
