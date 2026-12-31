import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../libs";

/**
 * How many people saved (bookmarked) a post, from GET /api/save-counts.
 *
 * Coalesced: every request in one 50ms tick becomes one call for up to 50
 * posts, so a pager of Shorts costs one request. The viewer's own Save shows
 * at once: the count is read against the saved state it was fetched with.
 */
const pending = new Map<string, Array<(count: number) => void>>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const batch = new Map(pending);
  pending.clear();
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    apiClient.get<{ counts?: Record<string, number> }>(`/save-counts?tokenIds=${chunk.join(",")}`)
      .then((res) => res?.counts ?? {})
      .catch(() => ({} as Record<string, number>))
      .then((counts) => chunk.forEach((id) => batch.get(id)?.forEach((resolve) => resolve(Number(counts[id]) || 0))));
  }
}

function requestSaveCount(tokenId: string): Promise<number> {
  return new Promise((resolve) => {
    const list = pending.get(tokenId) ?? [];
    list.push(resolve);
    pending.set(tokenId, list);
    if (!timer) timer = setTimeout(flush, 50);
  });
}

export function usePostSaveCount(tokenId: string | number | null | undefined, isSaved: boolean): number {
  const id = tokenId != null && /^\d+$/.test(String(tokenId)) ? String(tokenId) : "";
  const { data, dataUpdatedAt } = useQuery({
    queryKey: ["post-save-count", id],
    queryFn: () => requestSaveCount(id),
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
  // The saved state the server count already includes.
  const savedAtFetch = useRef(isSaved);
  useEffect(() => { savedAtFetch.current = isSaved; }, [dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = data ?? 0;
  const delta = isSaved === savedAtFetch.current ? 0 : isSaved ? 1 : -1;
  return Math.max(0, base + delta);
}
