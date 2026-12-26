type Look = { isLight: boolean; isMinimal: boolean; skin?: unknown; accent?: readonly number[] | null };

/**
 * The wash a placeholder is drawn with.
 *
 * A live wallpaper (Winter, Osaka, Jungle...) is busy behind it, and the wash
 * that reads fine on black vanished there: an opening page looked like bare
 * wallpaper until it was ready. Those themes get a stronger one.
 *
 * System Light gets a middle grey, written the way its colour pass leaves alone.
 * A white wash is only turned to ink outside a picture frame, so the block
 * waiting behind a cover or photo stayed white on the white page; ink would
 * vanish the same way inside a black viewer. Middle grey shows on both.
 */
export function skeletonFill({ isLight, isMinimal, skin, accent }: Look, part: 'shape' | 'panel' = 'shape'): string {
  if (isLight) return `hsla(0,0%,50%,${part === 'panel' ? 0.13 : 0.34})`;
  // The theme colour can be set to Black, and a black wash is no shape at all.
  const dark = !!accent && 0.299 * accent[0] + 0.587 * accent[1] + 0.114 * accent[2] < 80;
  const wallpaper = !!skin && !!accent && !dark;
  const ink = wallpaper ? accent.join(',') : '255,255,255';
  const strength = part === 'panel'
    ? (wallpaper ? 0.1 : 0.055)
    : (isMinimal ? 0.1 : wallpaper ? 0.26 : 0.15);
  return `rgba(${ink},${strength})`;
}
