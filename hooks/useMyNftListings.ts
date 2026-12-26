import { useInfiniteQuery } from "@tanstack/react-query";
import { nftMarket } from "../services/nft-market.service";

const PAGE_SIZE = 60;

export function useMyNftListings(maker: string, enabled: boolean) {
  const query = useInfiniteQuery({
    queryKey: ["nft-market", "my-listings", maker, "pages"],
    enabled,
    staleTime: 20_000,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      nftMarket.orders({ kind: "listing", maker, status: "active", limit: PAGE_SIZE, offset: pageParam }),
    getNextPageParam: (last, _pages, offset) => {
      const next = offset + last.items.length;
      return last.hasMore && next > offset && next <= 5000 ? next : undefined;
    },
  });

  // Advance by the raw response size, even when adjacent pages overlap.
  const seen = new Set<string>();
  const orders = (query.data?.pages ?? []).flatMap(page => page.items).filter(order => {
    if (seen.has(order.orderHash)) return false;
    seen.add(order.orderHash);
    return true;
  });
  return { ...query, orders };
}
