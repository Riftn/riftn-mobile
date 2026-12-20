import { useLayoutEffect, useMemo } from "react";
import type { NFTMetadataLike } from "./validators.util";

const viewers = new WeakMap<object, string>();

/** Viewer flags belong to the response that supplied them. A recycled card
 * can keep the old response while the next account's feed is loading. */
export function usePaidPostMetadata(
  item: NFTMetadataLike,
  address: string,
  tokenId: string | number | undefined,
  creator: string,
  streamInfo: NFTMetadataLike["streamInfo"],
  ready: boolean,
) {
  const viewer = address.toLowerCase();
  const paid = !!(item.is_ppv || streamInfo?.isPayPerView);
  useLayoutEffect(() => {
    if (paid && !viewers.has(item)) viewers.set(item, viewer);
  }, [paid, item, viewer]);
  const current = ready && !!viewer && (!viewers.has(item) || viewers.get(item) === viewer);
  return useMemo(() => {
    if (!paid) return item;
    return {
      ...item, streamInfo, tokenId,
      isOwner: ready && !!viewer && (creator ? creator.toLowerCase() === viewer : current && item.isOwner === true),
      isUnlocked: current && item.isUnlocked === true,
    };
  }, [item, viewer, current, creator, streamInfo, tokenId, ready, paid]);
}
