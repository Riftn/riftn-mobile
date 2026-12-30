/**
 * Where a post's video is up to, for UI that lives outside the player.
 *
 * The skippable-sections sheet opens from the post's options menu, which has
 * no handle on the player. Players register a reader here under their token
 * id while mounted; the sheet reads it at the moment Start or End is tapped.
 *
 * One post can have two players mounted at once (the feed card under the
 * fullscreen player), so each post keeps a stack: the newest reader answers,
 * and unmounting one player leaves the other's reader in place.
 */
type Clock = () => number;
type Player = { read: Clock; seek?: (seconds: number) => void };

const clocks = new Map<string, Player[]>();

export function registerVideoClock(tokenId: string | number | null | undefined, read: Clock, seek?: (seconds: number) => void): () => void {
  if (tokenId == null) return () => {};
  const key = String(tokenId);
  const stack = clocks.get(key) ?? [];
  const player = { read, seek };
  stack.push(player);
  clocks.set(key, stack);
  return () => {
    const current = clocks.get(key);
    if (!current) return;
    const at = current.lastIndexOf(player);
    if (at !== -1) current.splice(at, 1);
    if (current.length === 0) clocks.delete(key);
  };
}

/** Seconds into the video, or 0 when no player for it is mounted. */
export function readVideoClock(tokenId: string | number | null | undefined): number {
  if (tokenId == null) return 0;
  try {
    const stack = clocks.get(String(tokenId));
    const value = stack?.[stack.length - 1]?.read();
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

/** Move that player to a moment. Nothing happens when none is mounted. */
export function seekVideoClock(tokenId: string | number, seconds: number): void {
  const stack = clocks.get(String(tokenId));
  stack?.[stack.length - 1]?.seek?.(seconds);
}
