import { createContext } from 'react';
import { cdnImageSource } from './cdnImage';

/**
 * Feed photos that are already decoded on this phone, by the picture they were
 * made from. A post opened from its small tile starts from that copy, so the
 * photo that was just tapped never turns into an empty grey box first.
 */
const LIMIT = 300;
const loaded = new Map<string, string>();

export function rememberPhoto(uri: string | undefined): void {
  if (!uri) return;
  const picture = cdnImageSource(uri);
  loaded.delete(picture);
  loaded.set(picture, uri);
  if (loaded.size > LIMIT) loaded.delete(loaded.keys().next().value!);
}

/** The copy of this picture that was drawn last, at whatever size. */
export function photoOnHand(uri: string | undefined): string | undefined {
  return uri ? loaded.get(cdnImageSource(uri)) : undefined;
}

/** Told once a photo inside is on screen, for a page that holds its opening picture until then. */
export const PhotoShownContext = createContext<(() => void) | null>(null);
