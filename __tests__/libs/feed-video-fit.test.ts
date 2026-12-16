import { feedVideoBox, feedVideoFit } from "../../libs/feed-video-fit";

describe("inline video picture", () => {
  it("keeps the portrait poster and decoded picture the same size in a wide slot", () => {
    for (const aspect of [undefined, 506 / 899, 1080 / 1920, 360 / 640]) {
      const fit = feedVideoFit(1536, false, aspect, 681, 507);
      expect(fit).toBe("contain");
      const box = feedVideoBox(aspect, 681, 507, fit);
      if (!aspect) {
        expect(box).toBeNull();
      } else {
        expect(Math.round(box!.width)).toBe(285);
        expect(box!.height).toBeCloseTo(507);
        expect(box!.left).toBeCloseTo((681 - box!.width) / 2);
        expect(box!.top).toBeCloseTo(0);
      }
    }
  });

  it("fits a wide landscape clip without cropping either edge", () => {
    const fit = feedVideoFit(768, false, 2, 600, 400);
    expect(feedVideoBox(2, 600, 400, fit)).toMatchObject({ width: 600, height: 300, left: 0, top: 50 });
  });

  it("retains phone feed framing and the opened post rounding tolerance", () => {
    expect(feedVideoFit(390, false, 9 / 16, 360, 440)).toBe("cover");
    expect(feedVideoFit(390, true, 9 / 16, 360, 440)).toBe("contain");
    expect(feedVideoFit(1200, true, 1.78, 720, 405)).toBe("cover");
    expect(feedVideoBox(Infinity, 720, 405, "contain")).toBeNull();
  });
});
