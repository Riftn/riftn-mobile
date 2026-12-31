/**
 * Is this whole post up for sale in the market? The feed's trolley asks.
 *
 * Only a few posts are listed at any time, so one read of the open Riftn post
 * listings answers for every card.
 */
import { useQuery } from "@tanstack/react-query";
import { listingPostTokenId, nftMarket, type MarketOrder } from "../services/nft-market.service";
import { useFractionWallet } from "./useFractionMarket";

/** The cheapest open listing per post that can be bought, somebody else's before your own. */
export function listedPosts(orders: readonly MarketOrder[], viewer?: string | null): Map<string, MarketOrder> {
  const me = viewer?.toLowerCase();
  const best = new Map<string, MarketOrder>();
  for (const order of orders) {
    const id = listingPostTokenId(order);
    if (!id || order.status !== "active" || order.buyable === false) continue;
    const now = best.get(id);
    const mine = order.maker.toLowerCase() === me;
    const beats = !now
      || (now.maker.toLowerCase() === me ? !mine || cheaper(order, now) : !mine && cheaper(order, now));
    if (beats) best.set(id, order);
  }
  return best;
}

/** Prices in different coins can't be ranked here; the first one stays. */
const cheaper = (a: MarketOrder, b: MarketOrder) => a.currency === b.currency && a.chainId === b.chainId && BigInt(a.price) < BigInt(b.price);

export function usePostNftListing(tokenId: string | number | null | undefined): MarketOrder | null {
  const id = Number(tokenId) > 0 ? String(tokenId) : "";
  const viewer = useFractionWallet();
  const { data } = useQuery({
    queryKey: ["nft-market", "post-listings"],
    queryFn: async () => (await nftMarket.orders({ kind: "listing", limit: 100 })).items,
    enabled: !!id,
    staleTime: 60_000,
  });
  return id && data?.length ? listedPosts(data, viewer).get(id) ?? null : null;
}
