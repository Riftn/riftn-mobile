import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { collect } from "../services/collect.service";
import { nftAsks } from "../libs/my-asks";
import { useMyNftListings } from "./useMyNftListings";

/** Everything of yours on the NFT market: open listings, auctions, and the asking price of each NFT. */
export function useMyNftAsks(wallet: string, enabled: boolean) {
  const listings = useMyNftListings(wallet, enabled);
  // A price can be on any page, so read them all.
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = listings;
  useEffect(() => {
    if (enabled && hasNextPage && !isFetching && !isFetchNextPageError) void fetchNextPage();
  }, [enabled, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);
  const auctions = useQuery({
    queryKey: ["nft-market", "auctions", "seller", wallet],
    queryFn: () => collect.auctions({ seller: wallet, limit: 40 }),
    enabled,
    staleTime: 30_000,
  });
  const asks = useMemo(
    () => nftAsks((listings.data?.pages ?? []).flatMap((page) => page.items), auctions.data?.items ?? []),
    [listings.data, auctions.data],
  );
  return { listings, auctions, asks, isLoading: listings.isLoading || auctions.isLoading };
}
