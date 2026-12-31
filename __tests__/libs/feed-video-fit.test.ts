import { feedVideoBox, feedVideoFit, feedVideoHeights } from "../../libs/feed-video-fit";

describe("inline video picture", () => {
  it.each([390, 767])("fills the phone card during loading and playback at %i", width => {
    for (const aspect of [undefined, 9 / 16, 2]) {
      expect(feedVideoFit(width, false, aspect, 360, 440)).toBe("cover");
      expect(feedVideoFit(width, true, aspect, 360, 440, true)).toBe(aspect === 2 ? "contain" : "cover");
      expect(feedVideoFit(width, true, aspect, 360, 440)).toBe("contain");
    }
  });

  it.each([768, 1024])("preserves wide framing even when resizing a phone card to %i", width => {
    for (const aspect of [undefined, 9 / 16, 2, 1.5]) {
      expect(feedVideoFit(width, false, aspect, 600, 400)).toBe("contain");
      expect(feedVideoFit(width, true, aspect, 600, 400, true))
        .toBe(feedVideoFit(width, true, aspect, 600, 400));
    }
  });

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

describe("inline post lower edge", () => {
  it.each([[348, 47], [318, 79]])("fills a %i point card until the strip mounts", (width, strip) => {
    for (const aspect of [9 / 16, 16 / 9, 2.4]) {
      const idle = feedVideoHeights(width, aspect, 440, strip, false);
      const playing = feedVideoHeights(width, aspect, 440, strip, true);
      expect(idle.frameHeight).toBe(aspect < 1 ? playing.frameHeight : Math.min(width / aspect, 440));
      expect(idle.pictureHeight).toBe(idle.frameHeight);
      expect(idle.pictureBottom).toBe(0);
      expect(playing.pictureHeight).toBeCloseTo(Math.min(width / aspect, 440 - strip));
      expect(playing.pictureBottom).toBe(strip);
      const fit = feedVideoFit(390, true, aspect, width, playing.pictureHeight, true);
      const box = feedVideoBox(aspect, width, playing.pictureHeight, fit)!;
      expect(box.top + box.height).toBeGreaterThanOrEqual(playing.pictureHeight - 0.001);
    }
  });

  it.each([[348, 47], [318, 79]])("keeps every edge of a square or wide clip at %i points", (width, strip) => {
    for (const aspect of [1, 4 / 3, 16 / 9, 2.4]) {
      for (const cap of [440, 220]) {
        for (const visible of [false, true]) {
          const { pictureHeight, pictureBottom, frameHeight } = feedVideoHeights(width, aspect, cap, strip, visible);
          const fit = feedVideoFit(390, true, aspect, width, pictureHeight, true);
          const box = feedVideoBox(aspect, width, pictureHeight, fit)!;
          expect(box.left).toBeGreaterThanOrEqual(-0.001);
          expect(box.top).toBeCloseTo(0);
          expect(box.height).toBeCloseTo(frameHeight - pictureBottom);
          expect(pictureBottom).toBe(visible ? strip : 0);
          expect(frameHeight).toBeLessThanOrEqual(cap);
        }
      }
    }
  });

  it("keeps the aspect-sized tablet column and a gated card without controls", () => {
    expect(feedVideoHeights(600, 2, null, 47, true)).toEqual({ frameHeight: 300, pictureHeight: 253, pictureBottom: 47 });
    expect(feedVideoHeights(348, 0.5, 440, 0, true)).toEqual({ frameHeight: 440, pictureHeight: 440, pictureBottom: 0 });
  });
});
