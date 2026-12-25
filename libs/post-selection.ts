/**
 * Picking several of your own posts at once (Select posts on your profile).
 */

/** Tick one post on or off. */
export function togglePost(selected: ReadonlySet<number>, id: number): Set<number> {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** Shift-click: tick everything between the last touched post and this one. */
export function selectRange(order: readonly number[], selected: ReadonlySet<number>, from: number | null, to: number): Set<number> {
  const start = from === null ? -1 : order.indexOf(from);
  const end = order.indexOf(to);
  if (start < 0 || end < 0) return togglePost(selected, to);
  const next = new Set(selected);
  for (let i = Math.min(start, end); i <= Math.max(start, end); i += 1) next.add(order[i]);
  return next;
}

export interface BulkResult {
  done: number[];
  /** People own fractions of these, so they can only be hidden. */
  held: number[];
  failed: number[];
}

/** How many posts are worked on side by side. */
const LANES = 3;

/**
 * Hide, show or delete posts one by one, a few side by side. One that fails
 * never stops the rest.
 */
export async function runOnPosts(
  ids: readonly number[],
  run: (id: number) => Promise<unknown>,
  isHeld: (error: unknown) => boolean = () => false,
  onProgress?: (done: number) => void,
): Promise<BulkResult> {
  const result: BulkResult = { done: [], held: [], failed: [] };
  let next = 0;
  let finished = 0;
  const lane = async () => {
    while (next < ids.length) {
      const id = ids[next];
      next += 1;
      try {
        await run(id);
        result.done.push(id);
      } catch (error) {
        (isHeld(error) ? result.held : result.failed).push(id);
      }
      finished += 1;
      onProgress?.(finished);
    }
  };
  await Promise.all(Array.from({ length: Math.min(LANES, ids.length) }, lane));
  return result;
}

/**
 * What the Hide button does to the ticked posts: hide the ones still showing,
 * or show them all again when every one of them is hidden already.
 */
export function visibilityChange(
  rows: readonly { tokenId: number; hidden?: boolean }[],
  selected: ReadonlySet<number>,
): { hide: boolean; ids: number[] } {
  const ticked = rows.filter((row) => selected.has(row.tokenId));
  const hide = ticked.length === 0 || ticked.some((row) => !row.hidden);
  return { hide, ids: ticked.filter((row) => !!row.hidden !== hide).map((row) => row.tokenId) };
}
