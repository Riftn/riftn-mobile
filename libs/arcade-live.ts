/**
 * Going live from an arcade game.
 *
 * The game screen hands this to the composer (Live, "Playing <game>", the
 * game's cover, gaming category), the composer hands it to the producer, and
 * the producer obtains screen consent before going on air and offers "Back to game". The
 * producer stays mounted under the game, so the stream carries on while the
 * game is played.
 */
import * as FileSystem from 'expo-file-system/legacy';

import { WEBSITE_LINK } from '../config/links';

export type LiveGame = { slug: string; title: string; coverUri?: string };

export async function saveGameFrame(data: unknown): Promise<string | undefined> {
  const prefix = 'data:image/jpeg;base64,';
  if (!FileSystem.cacheDirectory || typeof data !== 'string' || !data.startsWith(prefix)
      || data.length > 4000000 || !data.slice(prefix.length).startsWith('/9j/')) return;
  const uri = FileSystem.cacheDirectory + 'chartopia-' + Date.now() + '.jpg';
  await FileSystem.writeAsStringAsync(uri, data.slice(prefix.length), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return uri;
}

/** What a game stream is filed under, the same as on the web. */
export const GAME_LIVE_CATEGORIES = ['gaming'];

/**
 * The game's 1200x630 share card, the same picture the web uses for the game,
 * saved locally because the live cover is uploaded from a file.
 */
export async function gameCoverFile(slug: string): Promise<string | null> {
  const safe = slug.replace(/[^a-z0-9-]/gi, '');
  if (!safe || !FileSystem.cacheDirectory) return null;
  const target = `${FileSystem.cacheDirectory}arcade-live-${safe}.jpg`;
  try {
    const existing = await FileSystem.getInfoAsync(target);
    if (existing.exists && (existing as { size?: number }).size) return target;
    const res = await FileSystem.downloadAsync(`${WEBSITE_LINK}/og/arcade-${safe}.jpg`, target);
    if (res.status >= 200 && res.status < 300) return res.uri;
    await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
  } catch {
    // No cover is fine: the composer asks for one like any other live.
  }
  return null;
}
