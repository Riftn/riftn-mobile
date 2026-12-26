import { apiClient } from '../lib/api.client';
import { avatarUrl } from '../lib/media';
import { badgeTierFor, type BadgeHolder } from '../lib/badges';
import { timeAgo } from '../lib/format';

/**
 * Comment reads, plus a plain text comment for a signed-in viewer.
 *
 * Reading is the half a remote is good at. Writing goes through the system
 * keyboard (or voice typing on most TV keyboards); it is a short text line
 * only, no media, no replies.
 *
 * `/nft/:tokenId/comments` answers unauthenticated, like `/feed` does, so the
 * panel works on a signed-out television.
 */

interface RawComment {
  id: string;
  content: string;
  createdAt: string;
  likeCount?: number;
  parentId?: number | null;
  /** The writer's account, with their badge. */
  user?: BadgeHolder;
  writor?: {
    username?: string;
    displayName?: string;
    avatarUrl?: string;
  };
}

interface CommentsResponse {
  result?: {
    items?: RawComment[];
    totalCount?: number;
  };
}

export interface TvComment {
  id: string;
  author: string;
  avatar: string;
  text: string;
  /** Their wallet, for the blue tick. */
  address?: string;
  /** Badge tier name, or null. */
  tier: string | null;
  when: string;
  likes: number;
}

/**
 * Top-level comments for a post, newest first.
 *
 * Replies are dropped rather than threaded: an indented tree is unreadable at
 * three metres, and following one with a four-way pad is worse. What a viewer
 * wants on a TV is the room's reaction, not the argument inside it.
 */
export async function getComments(
  tokenId: string | number,
  limit = 30,
): Promise<TvComment[]> {
  const res = await apiClient.get<CommentsResponse>(`/nft/${tokenId}/comments`, {
    params: { page: 0, limit },
  });

  const items = res?.result?.items ?? [];
  return items
    .filter((c) => !c.parentId)
    .map((c) => ({
      id: String(c.id),
      author: c.writor?.displayName || c.writor?.username || 'Someone',
      avatar: avatarUrl(c.writor?.avatarUrl, 64),
      address: c.user?.address,
      tier: badgeTierFor(c.user),
      text: (c.content || '').trim(),
      when: timeAgo(c.createdAt),
      likes: c.likeCount ?? 0,
    }))
    .filter((c) => !!c.text);
}

/** Post a text comment as the signed-in account. Bearer token, no wallet. */
export async function postComment(tokenId: string | number, content: string): Promise<void> {
  const text = content.trim();
  if (!text) return;
  const res = await apiClient.post<{ result?: boolean; error?: string }>('/request_comment', {
    streamTokenId: Number(tokenId),
    content: text,
  });
  if (res && (res as any).result === false) {
    throw new Error((res as any).error || 'Comment failed');
  }
}
