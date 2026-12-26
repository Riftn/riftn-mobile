/**
 * A wallet's NFTs on every chain (BNB, Base, Ethereum, Polygon, Robinhood):
 * the Wallet NFT section and the profile Collected tab. Twin of riftn-web
 * src/hooks/use-collected-nfts.ts. Each next page reads only the chains that
 * still have more.
 */
import { useInfiniteQuery } from "@tanstack/react-query";
import { nftMarket, type CollectedPage } from "../services/nft-market.service";

export const COLLECTED_VISIBILITY_KEY = "collectedVisibility";
/** Absent means shown: the owner turns it off with "Show on my profile". */
export const collectedIsPublic = (customs: Record<string, unknown> | null | undefined) =>
  customs?.[COLLECTED_VISIBILITY_KEY] !== "hidden";

export const COLLECTED_CHAINS = [56, 8453, 1, 137, 4663] as const;

const MISS: CollectedPage = { hidden: false, items: [], more: {}, failed: [] };

export function useCollectedNfts(address: string | null | undefined, enabled = true) {
  const query = useInfiniteQuery({
    queryKey: ["collected-nfts", address?.toLowerCase()],
    enabled: !!address && enabled,
    staleTime: 5 * 60_000,
    initialPageParam: null as Record<string, string> | null,
    queryFn: async ({ pageParam }): Promise<CollectedPage> => {
      if (!pageParam) return nftMarket.collected(address!);
      const pages = await Promise.all(
        Object.entries(pageParam).map(async ([chain, key]) => {
          const id = Number(chain);
          const page = await nftMarket.collected(address!, id, key).catch(() => null);
          // Keep the requested cursor on failure, including a stalled response.
          if (!page || page.failed.includes(id) || page.more[chain] === key) {
            return { ...(page ?? MISS), more: { [chain]: key }, failed: [id] };
          }
          return page;
        }),
      );
      return pages.reduce<CollectedPage>((acc, p) => ({
        hidden: acc.hidden || p.hidden,
        items: [...acc.items, ...p.items],
        more: { ...acc.more, ...p.more },
        failed: [...acc.failed, ...p.failed],
      }), MISS);
    },
    getNextPageParam: (last) => (Object.keys(last.more).length ? last.more : undefined),
  });
  const pages = query.data?.pages ?? [];
  const seen = new Set<string>();
  const items = pages.flatMap((p) => p.items).filter((n) => {
    const key = `${n.chainId}:${n.contract}:${n.tokenId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const initialFailures = pages[0]?.failed ?? [];
  const last = pages[pages.length - 1];
  const lastFailures = last?.failed ?? [];
  const retryPage = pages.length > 1 && lastFailures.some(id => last.more[id] != null);
  return {
    ...query,
    items,
    hidden: pages[0]?.hidden ?? false,
    failed: [...new Set([...initialFailures, ...lastFailures])],
    retryPage,
    retryFailed: () => retryPage ? query.fetchNextPage() : query.refetch(),
  };
}
