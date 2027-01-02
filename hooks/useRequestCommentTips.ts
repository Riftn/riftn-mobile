/**
 * Tips on the comments under one Build request. `tips` stays null until the
 * server has answered, so a comment only shows the button where a tip on it
 * can be paid. Mirrors web's `src/hooks/use-request-comment-tips.ts`.
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthState, useUser } from "../context/AuthContext";
import { getRequestCommentTips } from "../services/app-tokens.service";
import { useAppTokensEnabled } from "./useAppTokens";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "./useRiftTipCredits";

export type RequestCommentTips = Record<string, { total: number; mine: boolean }>;

export function useRequestCommentTips(requestId: string, isPrivate: boolean) {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const viewer = isSignedIn ? (user?.walletAddress || user?.address)?.toLowerCase() ?? null : null;
  // Older iPhone builds tip from their own balance, with Tokens spending off.
  const tokensOn = useAppTokensEnabled();
  const enabled = (tokensOn || RIFT_TIP_PURCHASES_AVAILABLE) && !isPrivate;
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["request-comment-tips", requestId, viewer],
    queryFn: async (): Promise<RequestCommentTips> => (await getRequestCommentTips(requestId, !!viewer)).comments,
    enabled,
    staleTime: 60_000,
    retry: false,
  });

  /** A tip just landed: move the figure now, ask the server on the next look. */
  const addTip = useCallback((commentId: string, amount: number) => {
    const queryKey = ["request-comment-tips", requestId, viewer];
    // A read started before the payment must not roll the total back.
    if (!queryClient.getQueryData(queryKey)) {
      void queryClient.cancelQueries({ queryKey, exact: true });
      void queryClient.invalidateQueries({ queryKey, exact: true });
      return;
    }
    void queryClient.cancelQueries({ queryKey, exact: true });
    queryClient.setQueryData<RequestCommentTips>(queryKey, (old) => old && ({
      ...old, [commentId]: { total: (old[commentId]?.total ?? 0) + amount, mine: true },
    }));
    void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
  }, [queryClient, requestId, viewer]);

  return { tips: enabled ? data ?? null : null, addTip, viewer };
}
