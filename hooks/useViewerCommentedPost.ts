import { useEffect, useState } from "react";
import { apiClient } from "../libs";

/**
 * Whether the signed-in viewer has commented on this post — lights the comment
 * button the way a liked thumb is lit. Requests within one 50ms tick are merged
 * into one `/viewer_commented` call, so a feed page costs one read, not one
 * per card. Answers are cached for the session; a fresh comment lights the
 * button through `markPostCommented` instead.
 */
const cache = new Map<string, boolean>();
const pending = new Map<string, Map<string, Array<(v: boolean) => void>>>();
const listeners = new Set<(key: string) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const byWallet = new Map(pending);
  pending.clear();
  byWallet.forEach((batch, wallet) => {
    const ids = [...batch.keys()];
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      apiClient
        .get<{ result?: Array<number | string> }>(`/viewer_commented?tokenIds=${chunk.join(",")}`, { isAuthRequired: true })
        .then((res) => {
          const hit = new Set((res?.result || []).map((id) => String(id)));
          chunk.forEach((id) => {
            const v = hit.has(id);
            cache.set(`${wallet}:${id}`, v);
            batch.get(id)?.forEach((resolve) => resolve(v));
          });
        })
        // Not deployed yet, or offline: leave the button as it was, and ask again next session.
        .catch(() => chunk.forEach((id) => batch.get(id)?.forEach((resolve) => resolve(false))));
    }
  });
}

function request(tokenId: string, wallet: string): Promise<boolean> {
  return new Promise((resolve) => {
    const batch = pending.get(wallet) ?? new Map<string, Array<(v: boolean) => void>>();
    const list = batch.get(tokenId) ?? [];
    list.push(resolve);
    batch.set(tokenId, list);
    pending.set(wallet, batch);
    if (!timer) timer = setTimeout(flush, 50);
  });
}

/** The viewer just commented on (or replied under) this post. */
export function markPostCommented(tokenId: number | string | null | undefined): void {
  if (tokenId == null) return;
  const id = String(tokenId);
  // Every wallet key for this post: the poster is whoever is signed in.
  cache.forEach((_v, key) => { if (key.endsWith(`:${id}`)) cache.set(key, true); });
  listeners.forEach((fn) => fn(id));
}

/** Returns [commented, freshKey]: freshKey bumps when the viewer comments here this session. */
export function useViewerCommentedPost(tokenId?: number | string | null, walletAddress?: string | null): [boolean, number] {
  const wallet = walletAddress?.toLowerCase();
  const id = tokenId != null ? String(tokenId) : "";
  const key = `${wallet}:${id}`;
  const [answer, setAnswer] = useState<{ key: string; commented: boolean } | null>(null);
  const [fresh, setFresh] = useState<{ key: string; n: number }>({ key, n: 0 });
  const commented = answer?.key === key ? answer.commented : cache.get(key) ?? false;

  useEffect(() => {
    if (!wallet || !id || cache.has(key)) return;
    let cancelled = false;
    request(id, wallet).then((v) => { if (!cancelled) setAnswer({ key, commented: v }); });
    return () => { cancelled = true; };
  }, [wallet, id, key]);

  useEffect(() => {
    if (!id) return;
    const fn = (hit: string) => {
      if (hit !== id) return;
      if (wallet) cache.set(key, true);
      setAnswer({ key, commented: true });
      setFresh((f) => ({ key, n: f.key === key ? f.n + 1 : 1 }));
    };
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, [id, wallet, key]);

  return [commented, fresh.key === key ? fresh.n : 0];
}
