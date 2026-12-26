import { apiClient } from '../lib/api.client';

/**
 * Moments: a photo (5 s) or a short video that stays up for a day, shown on
 * the shelf above the feed on the site and in the phone app. Anyone can watch
 * public Moments, signed out too. Same API as the site and the app.
 */

export interface MomentAuthor {
  address: string;
  username: string | null;
  displayName: string | null;
  avatarImageUrl: string | null;
}

export interface MomentItem {
  id: string;
  type: 'photo' | 'video';
  status: 'processing' | 'ready' | 'failed';
  mediaUrl: string | null;
  posterUrl: string | null;
  /** Text and stickers drawn on top, as one transparent picture. */
  overlayUrl: string | null;
  durationMs: number;
  muted: boolean;
  isMature?: boolean;
  caption: string | null;
  createdAt: string;
  viewed: boolean;
}

export interface MomentShelfEntry {
  author: MomentAuthor;
  own: boolean;
  seen: boolean;
  latestAt: string | null;
  items: MomentItem[];
}

/** Ready, not marked mature, and something to show. */
function watchable(item: MomentItem): boolean {
  return item.status === 'ready' && !item.isMature && !!(item.mediaUrl || item.posterUrl);
}

export async function getMomentShelf(): Promise<MomentShelfEntry[]> {
  const res = await apiClient.get<{ shelf?: MomentShelfEntry[] }>('/stories/shelf');
  return (res?.shelf ?? [])
    .map((entry) => ({ ...entry, items: (entry.items ?? []).filter(watchable) }))
    .filter((entry) => entry.items.length > 0 && !entry.own);
}

/** Count a view, as the site and app do. Quiet on failure. */
export function markMomentViewed(id: string): void {
  void apiClient.post(`/stories/${encodeURIComponent(id)}/view`, {}).catch(() => {});
}
