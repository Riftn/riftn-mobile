import { useEffect, useRef } from "react";

/**
 * Tapping the time on a post page's video drops that moment into the reply
 * box. The composer may mount a beat later, so the last tap waits a few
 * seconds for it.
 */
const TAG_WAIT_MS = 4000;
let pendingTag: { id: string; seconds: number; at: number } | null = null;
const listeners = new Set<() => void>();

export function formatVideoTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export function tagVideoTime(tokenId: string | number, seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return;
  pendingTag = { id: String(tokenId), seconds, at: Date.now() };
  listeners.forEach((fn) => fn());
}

export function useVideoTimeTag(tokenId: string | number | null | undefined, insert: (seconds: number) => void) {
  const insertRef = useRef(insert);
  insertRef.current = insert;
  useEffect(() => {
    if (tokenId == null) return;
    const id = String(tokenId);
    const take = () => {
      const tag = pendingTag;
      if (!tag || tag.id !== id || Date.now() - tag.at > TAG_WAIT_MS) return;
      pendingTag = null;
      insertRef.current(tag.seconds);
    };
    take();
    listeners.add(take);
    return () => {
      listeners.delete(take);
    };
  }, [tokenId]);
}
