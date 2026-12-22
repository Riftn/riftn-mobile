import { immersiveWatchTop, middleTop, opensWatchPage } from "../../libs/immersiveWatch";

it("puts wide pictures in the middle of the screen", () => {
  expect(immersiveWatchTop("immersive", 360, 780, 1920, 1080, 27)).toBe(288.75);
  expect(immersiveWatchTop("immersive", 360, 780, 1920, 1080, 0)).toBe(288.75);
  // A frame with little room keeps the picture inside it, below the status bar when that fits.
  expect(middleTop(220, 200, 27)).toBe(20);
  expect(middleTop(240, 200, 27)).toBe(27);
  expect(middleTop(180, 200, 27)).toBe(0);
  expect(immersiveWatchTop("immersive", 360, 780, 1080, 1920, 27)).toBeNull();
  expect(immersiveWatchTop("immersive", 360, 780, 0, 0, 27)).toBeNull();
  expect(immersiveWatchTop("immersive", 780, 360, 1920, 1080, 0)).toBeNull();
  for (const theme of ["scroller", "system", "minimal", "glass", "osaka"]) {
    expect(immersiveWatchTop(theme, 360, 780, 1920, 1080, 27)).toBeNull();
  }
});

it("opens normal Immersive videos on their post without rerouting Shorts", () => {
  expect(opensWatchPage("immersive", "video", 16 / 9)).toBe(true);
  expect(opensWatchPage("immersive", "video")).toBe(true);
  expect(opensWatchPage("immersive", "video", 9 / 16)).toBe(false);
  expect(opensWatchPage("immersive", "short", 16 / 9)).toBe(false);
  expect(opensWatchPage("system", "video", 16 / 9)).toBe(false);
});
