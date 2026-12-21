import { inlineChannelStats, shortsEntryState } from "../../libs/immersiveLayout";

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
