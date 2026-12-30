import { getLiveStream, type LiveStreamEntity } from "../services/live.service";

/**
 * The rooms above and below the open live, read ahead of the swipe. The next
 * player starts from this answer instead of waiting on its own first read, so
 * the picture can start connecting the moment the swipe lands.
 */
const FRESH_MS = 30_000;
const MAX_ROOMS = 12;
const cache = new Map<string, { entity: LiveStreamEntity; at: number }>();
const pending = new Set<string>();

export function prefetchLiveStream(streamId?: string | null) {
  if (!streamId || pending.has(streamId)) return;
  const hit = cache.get(streamId);
  if (hit && Date.now() - hit.at < FRESH_MS / 2) return;
  pending.add(streamId);
  getLiveStream(streamId)
    .then((res: any) => {
      const entity = res?.result || res;
      if (!entity) return;
      cache.delete(streamId);
      cache.set(streamId, { entity, at: Date.now() });
      while (cache.size > MAX_ROOMS) cache.delete(cache.keys().next().value as string);
    })
    .catch(() => {})
    .finally(() => pending.delete(streamId));
}

/** A fresh read-ahead answer for this room, if there is one. */
export function prefetchedLiveStream(streamId?: string | null): LiveStreamEntity | null {
  if (!streamId) return null;
  const hit = cache.get(streamId);
  if (!hit) return null;
  if (Date.now() - hit.at > FRESH_MS) {
    cache.delete(streamId);
    return null;
  }
  return hit.entity;
}
