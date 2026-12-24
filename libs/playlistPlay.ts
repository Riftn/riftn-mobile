/**
 * Playlist play
 * =============
 * "Play all" on a playlist (a public bookmark folder on a profile) and on a
 * folder in Saved posts. Music goes to the corner player, which keeps going
 * through the list (in the background too) until it is closed. Videos open in
 * the shorts viewer as a fixed list, one after another, the next one starting
 * when the last ends. Same rules as web's lib/playlist-play.
 *
 * Paid, held, members-only, followers-only and mature posts are left out:
 * neither player has a gate for them.
 */

import { getAudioUrl, getAvatarUrl, getImageUrl } from "./misc";
import { isReelVideo } from "./profileReel";
import { canOpenPostVideoViewer } from "../navigation/postVideoViewerParams";
import type { AudioPostTrack } from "./audio-post-playback";
import type { UnifiedFeedItem } from "../services/feed.unified.service";
import { getFolderItems, getPublicPlaylistItems } from "../services/bookmark.service";

const COVER_WIDTH = 220;
/** Play all reaches this far into a long playlist. */
export const PLAYLIST_PLAY_MAX = 200;

export interface PlaylistMedia {
  tracks: AudioPostTrack[];
  /** Rows for the shorts viewer, in playlist order. */
  videos: UnifiedFeedItem[];
}

function isMusic(item: any): boolean {
  return item.postType === "audio" || item.postType === "feed-audio" || !!item.audioUrl;
}

function isGated(item: any): boolean {
  const info = item.streamInfo || {};
  if (info.isPayPerView || info.isLockContent || item.plansDetails?.length) return true;
  return !!item.visibility && item.visibility !== "public";
}

/** The playlist's music and videos, in playlist order, each post once. */
export function playlistMedia(rows: readonly UnifiedFeedItem[], fallbackTitle: string, fallbackArtist: string): PlaylistMedia {
  const tracks: AudioPostTrack[] = [];
  const videos: UnifiedFeedItem[] = [];
  const seen = new Set<string>();
  for (const raw of rows) {
    const item = raw as any;
    if (!item || item.tokenId == null) continue;
    const id = String(item.tokenId);
    if (seen.has(id) || isGated(item)) continue;
    seen.add(id);
    if (isMusic(item)) {
      if (!item.audioUrl) continue;
      const minter = item.minterUser || {};
      const title = String(item.name || item.title || "").trim();
      const art = item.imageUrl || item.thumbnailUrl;
      // No cover: the artist's picture, as on web. A dead link comes back as a
      // name, not an address, and leaves the player's own icon.
      const avatar = getAvatarUrl(minter.avatarImageUrl || item.minterAvatarUrl, 80);
      const face = avatar.startsWith("http") ? avatar : undefined;
      tracks.push({
        tokenId: id,
        audioUrl: getAudioUrl(item.audioUrl),
        title: title && title.toLowerCase() !== "untitled" ? title : fallbackTitle,
        artist: minter.displayName || minter.username || item.minterDisplayName || item.minterUsername || fallbackArtist,
        artworkUrl: art ? getImageUrl(art, COVER_WIDTH) : face,
      });
      continue;
    }
    if (isReelVideo(item) && item.contentRating !== "mature" && canOpenPostVideoViewer(item)) videos.push(raw);
  }
  return { tracks, videos };
}

export function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Every post of a public playlist, page after page, up to PLAYLIST_PLAY_MAX. */
export async function loadAllPublicPlaylistItems(address: string, playlistId: string): Promise<UnifiedFeedItem[]> {
  const out: UnifiedFeedItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 10 && out.length < PLAYLIST_PLAY_MAX; page++) {
    const res = await getPublicPlaylistItems(address, playlistId, { limit: 50, cursor });
    out.push(...res.result.map((item: any) => ({ ...item, tokenId: item.tokenId ?? item.post?.tokenId })));
    if (!res.hasMore || !res.nextCursor) break;
    cursor = res.nextCursor;
  }
  return out.slice(0, PLAYLIST_PLAY_MAX);
}

/** A Saved posts folder, newest saved first (its own order), up to PLAYLIST_PLAY_MAX. */
export async function loadAllFolderItems(folderId: string | number): Promise<UnifiedFeedItem[]> {
  const out: UnifiedFeedItem[] = [];
  for (let page = 1; page <= 4 && out.length < PLAYLIST_PLAY_MAX; page++) {
    const res = await getFolderItems(folderId, { page, limit: 50 });
    const rows: any[] = (res as any)?.result || [];
    out.push(...rows.map((item: any) => ({ ...item, tokenId: item.tokenId ?? item.post?.tokenId })));
    if (!(res as any)?.hasMore) break;
  }
  return out.slice(0, PLAYLIST_PLAY_MAX);
}
