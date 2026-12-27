import { useQuery } from "@tanstack/react-query";
import { getMintStorage, type MintStorageQuote } from "../services/nft.service";

/** Lives and videos pay their first year of storage when they mint. Other posts don't. */
export const paysMintStorage = (postType?: string | null) => postType === "live" || postType === "video" || postType === "short";

/**
 * This person's price for one minted live or video. `quote` is null while
 * nothing is charged; `failed` when the price could not be read.
 */
export function useMintStorage(postType: string | null | undefined, enabled = true): { quote: MintStorageQuote | null; loading: boolean; failed: boolean; retry: () => void } {
  const on = enabled && paysMintStorage(postType);
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["mint-storage", postType === "live" ? "live" : "video"],
    queryFn: () => getMintStorage(postType!),
    enabled: on,
    staleTime: 55_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  return { quote: on && data?.chargeable ? data : null, loading: on && (isLoading || (!data && isFetching)), failed: on && !data && !isFetching, retry: () => { void refetch(); } };
}
