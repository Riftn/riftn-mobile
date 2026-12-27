export const FEED_IMAGE_MAX_HEIGHT = 600;
export const FEED_IMAGE_FALLBACK_ASPECT = 4 / 3;
/** Shared corner radius for a feed bento and the media nested inside it. */
export const FEED_BENTO_RADIUS = 12;

export interface FeedImageDimensions {
  width: number;
  height: number;
}

/**
 * Fits an image inside the feed column without cropping it.
 *
 * Images use the full column width until doing so would exceed the height cap.
 * Taller images keep their natural aspect ratio and become narrower instead.
 */
export function fitFeedImageWithin(
  containerWidth: number,
  aspectRatio: number,
  maxHeight = FEED_IMAGE_MAX_HEIGHT,
): FeedImageDimensions {
  const width = Number.isFinite(containerWidth) && containerWidth > 0 ? containerWidth : 0;
  const ratio = Number.isFinite(aspectRatio) && aspectRatio > 0
    ? aspectRatio
    : FEED_IMAGE_FALLBACK_ASPECT;
  const heightCap = Number.isFinite(maxHeight) && maxHeight > 0
    ? maxHeight
    : FEED_IMAGE_MAX_HEIGHT;
  const fullWidthHeight = width / ratio;

  if (fullWidthHeight <= heightCap) {
    return { width, height: fullWidthHeight };
  }

  return {
    width: heightCap * ratio,
    height: heightCap,
  };
}

/**
 * How a post with several photos lays them out: one strip as tall as its
 * tallest photo. A shorter photo is cropped to fill the strip at full width, a
 * tall one keeps its shape, so the next one peeks in beside it.
 */
export function galleryStripSizes(width: number, aspects: readonly (number | undefined)[], maxHeight: number): { height: number; widths: number[] } {
  const known = aspects.filter((ratio): ratio is number => !!ratio && Number.isFinite(ratio));
  const tallest = known.length ? Math.min(...known) : undefined;
  const height = fitFeedImageWithin(width, tallest ?? FEED_IMAGE_FALLBACK_ASPECT, maxHeight).height;
  return {
    height,
    widths: aspects.map(ratio => {
      const own = fitFeedImageWithin(width, ratio ?? tallest ?? FEED_IMAGE_FALLBACK_ASPECT, maxHeight);
      return own.height < height - 1 ? width : own.width;
    }),
  };
}
