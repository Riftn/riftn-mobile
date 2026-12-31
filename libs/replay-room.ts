/** Every live keeps this much of its replay, whatever is left of the day. */
const FLOOR_SEC = 2 * 60 * 60;
/** Nothing past this is kept, unless the live was minted. */
const CEILING_SEC = 4 * 60 * 60;
/** What the server counts with when the size of a live is not known yet. */
const USUAL_BYTES_PER_SEC = 600_000;
const SOON_SEC = 15 * 60;

/** How many seconds of this live the replay will hold. */
export function replayKeepsSec(remainingBytes: number, kbps?: number | null): number {
  const perSec = kbps && kbps > 0 ? (kbps * 1000) / 8 : USUAL_BYTES_PER_SEC;
  return Math.min(CEILING_SEC, Math.max(FLOOR_SEC, Math.floor(Math.max(0, remainingBytes) / perSec)));
}

export type ReplayRoom = { state: 'ok' } | { state: 'soon'; minutes: number } | { state: 'full' };

export function replayRoom(elapsedSec: number, keepsSec: number): ReplayRoom {
  const left = keepsSec - elapsedSec;
  if (left <= 0) return { state: 'full' };
  return left <= SOON_SEC ? { state: 'soon', minutes: Math.ceil(left / 60) } : { state: 'ok' };
}

export type HomePostsLeft = 'plenty' | 'low' | 'none';

/** Under a fifth is worth saying before posting. One a day only says so once it is used. */
export function homePostsLeft(left: number, total: number): HomePostsLeft {
  if (left <= 0) return 'none';
  return left / total < 0.2 ? 'low' : 'plenty';
}
