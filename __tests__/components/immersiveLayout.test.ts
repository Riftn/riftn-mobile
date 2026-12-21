import { inlineChannelStats } from "../../libs/immersiveLayout";

it("keeps the channel summary readable across rotation and larger text sizes", () => {
  expect(inlineChannelStats(390, 1)).toBe(false);
  expect(inlineChannelStats(639, 1)).toBe(false);
  expect(inlineChannelStats(640, 1)).toBe(true);
  expect(inlineChannelStats(659, 1.3)).toBe(true);
  expect(inlineChannelStats(659, 1.5)).toBe(false);
});
