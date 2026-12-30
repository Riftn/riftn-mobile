/**
 * True when almost the whole picture is dark: the room needs a light. It looks
 * at the room, never at the face alone, so a darker face in a lit room is not
 * a dark picture. Same rule as web's lib/age-check/moves.ts.
 */
export function tooDark(pixels: ArrayLike<number>): boolean {
  let bright = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2] > 50) bright++;
  }
  return bright < (pixels.length / 4) * 0.12;
}

/** Reads the photo at `uri`. False when it can't be read: this only ever gives advice. */
export async function isDarkPhoto(uri: string): Promise<boolean> {
  try {
    const { samplePhoto } = require('./brandColors') as typeof import('./brandColors');
    return tooDark((await samplePhoto(uri, 24)).pixels);
  } catch {
    return false;
  }
}
