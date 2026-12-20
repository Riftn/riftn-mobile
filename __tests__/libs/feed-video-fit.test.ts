import { feedVideoBox, feedVideoFit } from "../../libs/feed-video-fit";

describe("inline video picture", () => {
  it("keeps the portrait poster and decoded picture the same size in a wide slot", () => {
    for (const aspect of [undefined, 506 / 899, 1080 / 1920, 360 / 640]) {
      const fit = feedVideoFit(false, aspect, 681, 507);
      expect(fit).toBe("cover");
      const box = feedVideoBox(aspect, 681, 507, fit);
      if (!aspect) {
        expect(box).toBeNull();
      } else {
        expect(box!.width).toBe(681);
        expect(box!.height).toBeCloseTo(681 / aspect);
        expect(box!.left).toBe(0);
        expect(box!.top).toBeCloseTo((507 - box!.height) / 2);
      }
    }
  });

  it("centers a landscape preview and restores the entire clip on open", () => {
    const preview = feedVideoFit(false, 2, 600, 400);
    expect(feedVideoBox(2, 600, 400, preview)).toMatchObject({ width: 800, height: 400, left: -100, top: 0 });
    const opened = feedVideoFit(true, 2, 600, 400);
    expect(feedVideoBox(2, 600, 400, opened)).toMatchObject({ width: 600, height: 300, left: 0, top: 50 });
  });

  it("retains phone feed framing and the opened post rounding tolerance", () => {
    expect(feedVideoFit(false, 9 / 16, 360, 440)).toBe("cover");
    expect(feedVideoFit(true, 9 / 16, 360, 440)).toBe("contain");
    expect(feedVideoFit(true, 1.78, 720, 405)).toBe("cover");
    expect(feedVideoBox(Infinity, 720, 405, "contain")).toBeNull();
  });
});
