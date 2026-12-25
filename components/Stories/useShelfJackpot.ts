import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { useKidsModeLock } from "../../hooks/useKidsModeLock";
import { apiClient } from "../../libs/api.client";
import type { JackpotPerson } from "../../libs/jackpot";
import { LAST_ASK, shelfJackpot, type ShelfProof } from "../../libs/jackpot-shelf";
import { ScreenNames } from "../../navigation/ScreenNames";

const BASE = "/jackpot/xmas-2026";

/**
 * The jackpot's tile in the activity bar. It reads the public proof and list,
 * not the status: asking for the status counts as watching the jackpot.
 */
export function useShelfJackpot(enabled: boolean) {
  const kids = useKidsModeLock();
  const navigation = useNavigation<any>();
  const active = enabled && !kids;
  const { data, isLoading: loading } = useQuery({
    queryKey: ["shelf-jackpot"],
    enabled: active && Date.now() < LAST_ASK,
    retry: false,
    staleTime: 30_000,
    queryFn: async () => {
      const proof = await apiClient.get<ShelfProof>(`${BASE}/proof`, { quiet: true });
      const people = await apiClient.get<{ total: number; people: JackpotPerson[] }>(`${BASE}/participants`, {
        quiet: true, params: { limit: 1, offset: proof.winnerIndex ?? 0 },
      });
      return { proof, total: people.total, winner: proof.winnerIndex == null ? undefined : people.people[0] };
    },
    refetchInterval: query => {
      const proof = query.state.data?.proof;
      if (!proof) return 120_000;
      if (proof.status !== "open" && proof.status !== "locked") return false;
      return Date.parse(proof.drawAt) - Date.now() < 3 * 60_000 ? 10_000 : 60_000;
    },
  });
  const openJackpot = useCallback(() => navigation.navigate(ScreenNames.Jackpot), [navigation]);
  return { jackpot: active && data ? shelfJackpot(data.proof, data.total, data.winner, Date.now()) : null, openJackpot, loading };
}
