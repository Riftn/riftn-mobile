import { createContext } from 'react';
import { cdnImageSource } from './cdnImage';

/**
 * Feed photos that are already decoded on this phone, by the picture they were
 * made from. A post opened from its small tile starts from that copy, so the
 * photo that was just tapped never turns into an empty grey box first.
 */
const LIMIT = 300;
const loaded = new Map<string, string>();
/** How big a whole photo was last drawn, by the copy drawn. */
const drawnAt = new Map<string, { width: number; height: number }>();

export function rememberPhoto(uri: string | undefined): void {
  if (!uri) return;
  const picture = cdnImageSource(uri);
  loaded.delete(picture);
  loaded.set(picture, uri);
  if (loaded.size > LIMIT) loaded.delete(loaded.keys().next().value!);
}

export function rememberPhotoSize(uri: string, width: number, height: number): void {
  if (!(width > 0) || !(height > 0)) return;
  drawnAt.delete(uri);
  drawnAt.set(uri, { width, height });
  if (drawnAt.size > LIMIT) drawnAt.delete(drawnAt.keys().next().value!);
}

/** The copy of this picture that was drawn last, at whatever size. */
export function photoOnHand(uri: string | undefined): string | undefined {
  return uri ? loaded.get(cdnImageSource(uri)) : undefined;
}

/**
 * That copy with the size a card drew it at. The phone keeps a decoded picture
 * under its drawn size, so only that size is on screen at once.
 */
export function photoAsDrawn(uri: string | undefined): { uri: string; width: number; height: number } | undefined {
  const copy = photoOnHand(uri);
  const size = copy && drawnAt.get(copy);
  return size ? { uri: copy, ...size } : undefined;
}

/** Told once a photo inside is on screen, for a page that holds its opening picture until then. */
export const PhotoShownContext = createContext<(() => void) | null>(null);
