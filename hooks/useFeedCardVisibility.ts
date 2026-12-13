import { useCallback, useMemo, useRef, useState } from "react";
import type { ViewToken } from "react-native";
import { isVideoItem, isLiveItem } from "../services/feed.unified.service";
import type { FeedVisibilityStore } from "../libs/feedVisibility";
import { queueReach } from "../services/viewSource.service";

/** The post a list row shows, for impressions. Rows that aren't one post give null. */
function impressionTokenId(item: any): number | null {
  const raw = item?.tokenId ?? item?.post?.tokenId ?? null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function getListItemKey(item: unknown): string | null {
  if (!item || typeof item !== "object") return null;
  const row = item as { key?: string; __listKey?: string };
  return row.key ?? row.__listKey ?? null;
}

type KeyExtractor = (item: unknown, index: number) => string;

/**
 * Tracks two separate things about a list's rows, which used to be one flag.
 *
 * - `isItemVisible` — the row is on screen. Decides whether FeedCard /
 *   FeedVideoPlayer may hold a native player at all (avoids OOM on profile
 *   lists, where the render window is a dozen rows deep).
 * - `isItemAutoplayActive` — this is the single video row the scroll position
 *   has handed autoplay to.
 *
 * They were the same value: `isItemVisible` returned `activeVideoKey === key`
 * for video rows, so the second video on screen was told it was off screen. It
 * could not attach a media source, so tapping it did nothing whatsoever and
 * the feed looked stuck on whichever video started first. Only *autoplay* is
 * exclusive; a tap may start any row the viewer can actually see.
 */
export function useFeedCardVisibility(keyExtractor?: KeyExtractor, store?: FeedVisibilityStore) {
  const [visibleItemKeys, setVisibleItemKeys] = useState<Set<string>>(new Set());
  const [activeVideoKey, setActiveVideoKey] = useState<string | null>(null);
  const keyExtractorRef = useRef(keyExtractor);
  keyExtractorRef.current = keyExtractor;
  const storeRef = useRef(store);
  storeRef.current = store;
  const visibleKeysRef = useRef<Set<string>>(new Set());

  const resolveKey = useCallback((item: unknown, index?: number | null) => {
    if (keyExtractorRef.current && index != null) {
      return keyExtractorRef.current(item, index);
    }
    return getListItemKey(item);
  }, []);

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
    // Was 0, so a fling fired this callback — and the two setStates below, and
    // the list re-render they cause — on essentially every frame it crossed a
    // row boundary. 150ms matches the Home feed and means only rows the user
    // actually dwelled on move the visibility set.
    minimumViewTime: 150,
  }).current;

  const onViewableItemsChanged = useRef(
    ({
      viewableItems,
      changed,
    }: {
      viewableItems: ViewToken[];
      changed: ViewToken[];
    }) => {
      const prev = visibleKeysRef.current;
      let membershipChanged = false;
      const next = new Set(prev);
      for (const entry of changed) {
        const key = resolveKey(entry.item, entry.index);
        if (!key) continue;
        if (entry.isViewable) {
          if (!prev.has(key)) {
            next.add(key);
            membershipChanged = true;
            // Coming on screen is an impression of the post (Post Info > Reach).
            const tokenId = impressionTokenId(entry.item);
            if (tokenId) queueReach("imp", tokenId);
          }
        } else if (prev.has(key)) {
          next.delete(key);
          membershipChanged = true;
        }
      }
      const visible = membershipChanged ? next : prev;
      visibleKeysRef.current = visible;

      // Autoplay belongs to the topmost row that can actually hold a video.
      // Sorting over every viewable row handed it to whatever text or image
      // post happened to sit above the video, and then no video autoplayed at
      // all — the "sometimes it just doesn't start" half of the same bug.
      //
      // A live post holds a player too. It is not a "video" item — postType is
      // "live", which routes it to the in-card stream preview — so this filter
      // excluded it and no live card was ever handed autoplay in any feed that
      // tracks visibility. It could only play in the lists that pass no flags
      // at all and inherit `true`.
      //
      // And a live row outranks a video row for it, wherever it sits: the slot
      // is exclusive, so an ordinary video above a live card left the broadcast
      // on its poster until the viewer opened the post. A recording can wait
      // for a scroll; something being broadcast right now cannot.
      const playable = viewableItems.filter(
        (v) =>
          v.isViewable &&
          (isVideoItem(v.item as any) || isLiveItem(v.item as any)) &&
          resolveKey(v.item, v.index),
      );
      const byPosition = (a: ViewToken, b: ViewToken) =>
        (a.index ?? 0) - (b.index ?? 0);
      const topVideo =
        playable.filter((v) => isLiveItem(v.item as any)).sort(byPosition)[0] ??
        playable.sort(byPosition)[0];
      const autoplayKey = topVideo ? resolveKey(topVideo.item, topVideo.index) : null;
      if (storeRef.current) {
        storeRef.current.update(visible, autoplayKey);
      } else {
        setVisibleItemKeys(visible);
        setActiveVideoKey(autoplayKey);
      }
    },
  ).current;

  const isItemVisible = useCallback(
    (key: string) => visibleItemKeys.has(key),
    [visibleItemKeys],
  );

  /** The one video row allowed to start itself while the list is scrolled. */
  const isItemAutoplayActive = useCallback(
    (key: string) => activeVideoKey === key,
    [activeVideoKey],
  );

  // Memoised: as a bare array literal this changed identity on every render of
  // the consumer, so passing it as FlatList `extraData` re-rendered every
  // mounted cell whether or not visibility had actually moved.
  const visibilityExtraData = useMemo(
    () => ({ visibleItemKeys, activeVideoKey }),
    [visibleItemKeys, activeVideoKey],
  );

  return {
    viewabilityConfig,
    onViewableItemsChanged,
    isItemVisible,
    isItemAutoplayActive,
    visibilityExtraData,
  };
}

export default useFeedCardVisibility;
