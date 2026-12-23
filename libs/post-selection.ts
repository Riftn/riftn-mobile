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

export interface BulkDeleteResult {
  deleted: number[];
  /** People own fractions of these, so they stay. */
  held: number[];
  failed: number[];
}

/** How many deletes run side by side. */
const LANES = 3;

/**
 * Delete posts one by one, a few side by side. One that can't be deleted never
 * stops the rest.
 */
export async function deletePosts(
  ids: readonly number[],
  remove: (id: number) => Promise<unknown>,
  isHeld: (error: unknown) => boolean,
  onProgress?: (done: number) => void,
): Promise<BulkDeleteResult> {
  const result: BulkDeleteResult = { deleted: [], held: [], failed: [] };
  let next = 0;
  let done = 0;
  const lane = async () => {
    while (next < ids.length) {
      const id = ids[next];
      next += 1;
      try {
        await remove(id);
        result.deleted.push(id);
      } catch (error) {
        (isHeld(error) ? result.held : result.failed).push(id);
      }
      done += 1;
      onProgress?.(done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(LANES, ids.length) }, lane));
  return result;
}
