import { immersiveRailGap, immersiveRailRight, shortsEntryState } from "../../libs/immersiveLayout";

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
  expect(immersiveRailGap(744)).toBe(16);
  expect(immersiveRailGap(418)).toBe(2);
  expect(immersiveRailGap(400)).toBeNull();
  for (let height = 408; height < 850; height++) {
    expect(144 + 6 * 44 + 5 * immersiveRailGap(height)!).toBeLessThanOrEqual(height);
  }
});

it("places the phone rail inside the safe area with a 60pt pitch when space allows", () => {
  expect(390 - immersiveRailRight(0) - 52 / 2).toBe(352);
  expect(immersiveRailRight(48)).toBe(48);
  expect(44 + immersiveRailGap(744)!).toBe(60);
});
