import React, { useSyncExternalStore } from "react";
import { feedPostBgEnabled, subscribeFeedPostBg } from "../../libs/feed-post-bg-setting";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";

/**
 * A Home text post on its creator's backdrop, for readers who turned on
 * Settings > Appearance > "Post backgrounds in feeds" (off by default). Off,
 * the card renders untouched and the backdrop code is never loaded.
 */
export default function FeedPostBgHost({ item, active = true, topChromeInset, children }: {
  item: UnifiedFeedItem;
  topChromeInset?: number;
  /** On screen: moving backdrops only move while this is true. */
  active?: boolean;
  children: React.ReactElement;
}) {
  const on = useSyncExternalStore(subscribeFeedPostBg, feedPostBgEnabled);
  if (!on || !mayHaveBg(item)) return children;
  const Inner = (require("./FeedPostBgInner") as typeof import("./FeedPostBgInner")).default;
  return <Inner item={item} active={active} topChromeInset={topChromeInset}>{children}</Inner>;
}

/** Cheap check before loading anything: an article never, else the post or its creator must have picked one. */
function mayHaveBg(item: UnifiedFeedItem): boolean {
  if ((item as any).articleBody) return false;
  return !!(item.postBg || item.minterUser?.customs?.postBg);
}
