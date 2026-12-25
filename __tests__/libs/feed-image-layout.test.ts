import {
  FEED_IMAGE_FALLBACK_ASPECT,
  FEED_IMAGE_MAX_HEIGHT,
  FEED_BENTO_RADIUS,
  fitFeedImageWithin,
  galleryStripSizes,
} from "../../libs/feed-image-layout";

describe("feed image layout", () => {
  it("uses the native bento radius for feed media", () => {
    expect(FEED_BENTO_RADIUS).toBe(12);
  });

  it("uses the full feed width when the natural height fits", () => {
    expect(fitFeedImageWithin(360, 16 / 9)).toEqual({ width: 360, height: 202.5 });
    expect(fitFeedImageWithin(360, 1)).toEqual({ width: 360, height: 360 });
  });

  it("caps tall images without cropping their natural ratio", () => {
    expect(fitFeedImageWithin(360, 9 / 16)).toEqual({
      width: FEED_IMAGE_MAX_HEIGHT * (9 / 16),
      height: FEED_IMAGE_MAX_HEIGHT,
    });
    expect(fitFeedImageWithin(360, 1 / 3)).toEqual({
      width: FEED_IMAGE_MAX_HEIGHT / 3,
      height: FEED_IMAGE_MAX_HEIGHT,
    });
  });

  it("falls back safely when metadata is invalid", () => {
    expect(fitFeedImageWithin(360, Number.NaN)).toEqual({
      width: 360,
      height: 360 / FEED_IMAGE_FALLBACK_ASPECT,
    });
  });
});

describe("several photos in one post", () => {
  it("is as tall as its tallest photo, and a wide one fills the strip", () => {
    const { height, widths } = galleryStripSizes(360, [16 / 9, 1], 500);
    expect(height).toBe(360);
    expect(widths).toEqual([360, 360]);
  });

  it("lets the next photo peek in beside a tall one", () => {
    const { height, widths } = galleryStripSizes(360, [9 / 16, 9 / 16, 2], 400);
    expect(height).toBe(400);
    expect(widths).toEqual([225, 225, 360]);
  });

  it("borrows the tallest known shape for a photo not measured yet", () => {
    expect(galleryStripSizes(360, [9 / 16, undefined], 400).widths).toEqual([225, 225]);
  });
});
