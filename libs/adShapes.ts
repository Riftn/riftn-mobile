/** The shapes an ad can take. The feed shows each one whole. */
export const AD_SHAPES = [
  { id: 'square', ratio: 1, size: '1080 x 1080' },
  { id: 'tall', ratio: 4 / 5, size: '1080 x 1350' },
  { id: 'wide', ratio: 16 / 9, size: '1920 x 1080' },
  { id: 'upright', ratio: 9 / 16, size: '1080 x 1920' },
] as const;
export type AdShapeId = (typeof AD_SHAPES)[number]['id'];

/** The shape a picture already has, within 2%. */
export const shapeOf = (width?: number | null, height?: number | null): AdShapeId | null =>
  (width && height && AD_SHAPES.find(({ ratio }) => Math.abs(width / height / ratio - 1) < 0.02)?.id) || null;

/** Under this, a picture looks blurry on a phone. */
export const SMALL_SIDE = 600;
