import { immersiveWatchTop } from "../../libs/immersiveWatch";

it("anchors wide pictures directly under the status bar, including zero insets", () => {
  expect(immersiveWatchTop("immersive", 360, 780, 1920, 1080, 27)).toBe(27);
  expect(immersiveWatchTop("immersive", 360, 780, 1920, 1080, 0)).toBe(0);
  expect(immersiveWatchTop("immersive", 360, 780, 1080, 1920, 27)).toBeNull();
  expect(immersiveWatchTop("immersive", 360, 780, 0, 0, 27)).toBeNull();
  expect(immersiveWatchTop("immersive", 780, 360, 1920, 1080, 0)).toBeNull();
  for (const theme of ["scroller", "system", "minimal", "glass", "osaka"]) {
    expect(immersiveWatchTop(theme, 360, 780, 1920, 1080, 27)).toBeNull();
  }
});
