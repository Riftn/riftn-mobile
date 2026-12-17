import { immersiveWatchTop } from "../../libs/immersiveWatch";

it("reserves the phone controls above a landscape picture only in Immersive", () => {
  expect(immersiveWatchTop("immersive", 360, 780, 1920, 1080, 27)).toBe(83);
  expect(immersiveWatchTop("immersive", 360, 780, 1080, 1920, 27)).toBe(0);
  expect(immersiveWatchTop("immersive", 360, 780, 0, 0, 27)).toBe(0);
  expect(immersiveWatchTop("immersive", 780, 360, 1920, 1080, 0)).toBe(0);
  for (const theme of ["scroller", "system", "minimal", "glass", "osaka"]) {
    expect(immersiveWatchTop(theme, 360, 780, 1920, 1080, 27)).toBe(0);
  }
});
