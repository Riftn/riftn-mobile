import { extractReplayUrl } from "./live-replay";
import { isOpenStream, isVerticalFeedLive, toLiveSlide } from "./live-shorts";
import { isStreamLive, sortLiveThenReplays } from "./live-status";
import type { LiveStreamEntity } from "../services/live.service";

/** Public room destinations in the same order as the Live list: on air first,
 * then the latest replays, so there is always something below. The next player
 * loads its own playback URL, access decision and chat membership. */
export function swipeRooms(rows: LiveStreamEntity[], blocked: (address?: string) => boolean) {
  const seen = new Set<string>();
  const rooms: { streamId: string; tokenId?: number; isLive: boolean; poster?: string }[] = [];
  for (const row of sortLiveThenReplays(rows.filter(Boolean))) {
    const id = row?._id ?? row?.streamId;
    if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id) || seen.has(id)) continue;
    if (blocked(row.address) || blocked(row.account?.address)) continue;
    // The public list serves JSON strings as well as parsed metadata.
    let info = row.streamInfo;
    if (typeof info === "string") {
      try {
        info = JSON.parse(info);
      } catch {
        continue;
      }
    }
    if (info != null && (typeof info !== "object" || Array.isArray(info))) continue;
    const live = isStreamLive(row);
    const open = { ...row, streamInfo: info };
    if (!(live ? isVerticalFeedLive(open) : isOpenStream(open) && extractReplayUrl(row)) ||
        row.isPPV || row.isLockContent || row.plansDetails?.length ||
        row.isPrivate || row.isUnlisted || (row.visibility && row.visibility !== "public") ||
        info?.isPPV || info?.isLocked || info?.plans?.length || info?.plansDetails?.length ||
        info?.subscriberPlans?.length) continue;
    seen.add(id);
    // The room's own picture, drawn the moment the swipe lands, not black.
    let poster: string | undefined;
    try {
      poster = toLiveSlide(row).thumbnail;
    } catch {
      poster = undefined;
    }
    rooms.push({ streamId: id, tokenId: row.tokenId, isLive: live, ...(poster ? { poster } : {}) });
  }
  return rooms;
}

/**
 * Where a swipe lands: the row's index, or null at either end. A room that is
 * not on the list itself (locked, unlisted) sits above the first one.
 */
export function liveSwipeNeighbour(count: number, index: number, direction: 1 | -1): number | null {
  const next = index + direction;
  return next >= 0 && next < count ? next : null;
}

export function liveSwipeDirection(dx: number, dy: number): 1 | -1 | null {
  "worklet";
  const distance = Math.abs(dy);
  return distance > 40 && distance > Math.abs(dx) ? (dy < 0 ? 1 : -1) : null;
}
