import { isVerticalFeedLive, toLiveSlide } from "./live-shorts";
import { isStreamLive, sortLiveThenReplays } from "./live-status";
import type { LiveStreamEntity } from "../services/live.service";

/** Public room destinations in the same order as the Live list. The next
 * player loads its own playback URL, access decision and chat membership. */
/** An ended broadcast whose saved replay is ready to play. */
function isReadyReplay(row: any): boolean {
  if (isStreamLive(row)) return false;
  const recording = row?.recording;
  return recording?.status === "ready" && typeof recording.url === "string" && /^https:\/\//.test(recording.url);
}

/**
 * `withReplays`: after the rooms on air come the latest saved replays. Most of
 * the time one person is live, so a viewer that only paged between rooms on
 * air had nothing to swipe to and the swipe looked broken.
 */
export function swipeRooms(rows: LiveStreamEntity[], blocked: (address?: string) => boolean, { withReplays = false } = {}) {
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
    const replay = withReplays && isReadyReplay(row);
    if ((!replay && !isVerticalFeedLive({ ...row, streamInfo: info })) ||
        (replay && row.contentRating && row.contentRating !== "safe") ||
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
    rooms.push({ streamId: id, tokenId: row.tokenId, isLive: !replay, ...(poster ? { poster } : {}) });
  }
  return rooms;
}

export function liveSwipeDirection(dx: number, dy: number): 1 | -1 | null {
  "worklet";
  const distance = Math.abs(dy);
  return distance > 40 && distance > Math.abs(dx) ? (dy < 0 ? 1 : -1) : null;
}
