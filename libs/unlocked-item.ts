/**
 * A post the viewer paid for this session, with its real pictures and text.
 *
 * A locked post reaches the phone with blurred pictures and only the first
 * line of its text, so lifting the lock is not enough: the card would show the
 * blurred copy until the feed is read again. This reads the post once after
 * the payment and hands the card the open version. Sign-out clears it.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { getNFT } from "../services/nft.service";
import { hasUnlocks, subscribeUnlocked, usePlanUnlocked, useTokenUnlocked } from "./unlocked-tokens";

type OpenContent = { imageUrls?: string[]; description?: string; articleBody?: string };

const opened = new Map<string, OpenContent>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};

subscribeUnlocked(() => {
  if (hasUnlocks() || !opened.size) return;
  opened.clear();
  emit();
});

async function read(id: string): Promise<void> {
  if (opened.has(id) || pending.has(id)) return;
  pending.add(id);
  try {
    const post = (await getNFT(id))?.result as any;
    if (!post || !hasUnlocks()) return;
    opened.set(id, { imageUrls: post.imageUrls, description: post.description, articleBody: post.articleBody });
    emit();
  } catch {
    // The next read of the feed brings the open version.
  } finally {
    pending.delete(id);
  }
}

export function useUnlockedItem<T extends Record<string, any>>(item: T): T {
  const id = item?.tokenId != null ? String(item.tokenId) : "";
  const paid = useTokenUnlocked(id);
  const plans = item?.plansDetails as any[] | undefined;
  const subscribed = usePlanUnlocked(plans);
  const stale = !!id && (
    (paid && !!item.streamInfo?.isPayPerView && !item.isUnlocked)
    || (subscribed && !plans?.some((plan) => plan?.alreadySubscribed))
  );
  useEffect(() => { if (stale) void read(id); }, [stale, id]);
  const get = () => (stale ? opened.get(id) : undefined);
  const content = useSyncExternalStore(subscribe, get, get);
  return useMemo(() => {
    if (!content) return item;
    const next: Record<string, any> = { ...item };
    if (content.imageUrls?.length) next.imageUrls = content.imageUrls;
    if (content.description) next.description = content.description;
    if (content.articleBody) next.articleBody = content.articleBody;
    return next as T;
  }, [item, content]);
}
