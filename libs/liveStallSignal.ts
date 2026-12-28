/**
 * Who wants to hear that a live stopped moving after it had started (the
 * viewer uses it to move a struggling phone to the light copy, see
 * libs/liveLightCopy.ts). Kept apart from the shared player so the playback
 * recovery can report a freeze without loading the native player module.
 */
const stallListeners = new Map<string, Set<() => void>>();

export function onLiveStall(url: string | null | undefined, listener: () => void): () => void {
  if (!url) return () => undefined;
  let set = stallListeners.get(url);
  if (!set) {
    set = new Set();
    stallListeners.set(url, set);
  }
  set.add(listener);
  return () => {
    set!.delete(listener);
    if (set!.size === 0 && stallListeners.get(url) === set) stallListeners.delete(url);
  };
}

/**
 * Tell the viewer this live stopped moving. Also called for a freeze AVPlayer
 * never reports as loading: the item stays ready and the clock just stops,
 * which on a connection too slow for the full stream happens every few
 * seconds and was never counted, so the viewer never moved to the light copy.
 */
export function noteLiveStall(url: string | null | undefined): void {
  if (!url) return;
  stallListeners.get(url)?.forEach((listener) => {
    try { listener(); } catch { /* A listener's own problem. */ }
  });
}
