/**
 * Trading cards: the binder for a profile, your trades, and the wallet that
 * signs a trade. Same API as riftn-web src/hooks/use-card-binder.ts.
 */
import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useWeb3Provider } from "./use-web3";
import { useFractionWallet } from "./useFractionMarket";
import { cardsApi } from "../services/cards.service";
import type { Signer } from "../services/nft-market.service";

export const cardKeys = {
  binder: (address: string) => ["cards", "binder", address.toLowerCase()] as const,
  trades: (me: string) => ["cards", "trades", me] as const,
  count: (address: string) => ["cards", "count", address.toLowerCase()] as const,
};

export function useCardBinder(address: string | null | undefined, options: { enabled?: boolean } = {}) {
  const key = (address || "").toLowerCase();
  return useQuery({
    queryKey: cardKeys.binder(key),
    queryFn: () => cardsApi.binder(key),
    enabled: !!key && options.enabled !== false,
    staleTime: 30_000,
  });
}

/**
 * How many cards someone holds, for the profile tab badge: a light read the
 * profile asks for as it opens, so the tab has its number with the rest.
 */
export function useCardCount(address: string | null | undefined) {
  const key = (address || "").toLowerCase();
  return useQuery({
    queryKey: cardKeys.count(key),
    queryFn: () => cardsApi.count(key),
    enabled: /^0x[0-9a-f]{40}$/.test(key),
    staleTime: 60_000,
    retry: 1,
  });
}

export function useCardTrades(enabled = true) {
  const me = useFractionWallet();
  return useQuery({
    queryKey: cardKeys.trades(me),
    queryFn: async () => (await cardsApi.trades()) ?? { items: [] },
    enabled: enabled && !!me,
    staleTime: 15_000,
    refetchInterval: enabled && me ? 60_000 : false,
  });
}

/** After a trade moves: every binder, your trades, and the portfolio. */
export function useRefreshCards() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["cards"] });
    void queryClient.invalidateQueries({ queryKey: ["fraction-portfolio"] });
  }, [queryClient]);
}

/** The signed-in wallet as the Seaport helpers want it, or null when signed out. */
export function useCardSigner(): Signer | null {
  const { provider, account, chainId } = useWeb3Provider();
  return useMemo(
    () => (provider && account ? { provider, account: String(account).toLowerCase(), chainId: Number(chainId) || 8453 } : null),
    [provider, account, chainId],
  );
}
