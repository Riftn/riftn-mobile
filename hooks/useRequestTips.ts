/**
 * Tips on Build requests: which ones take tips, what each has received, and
 * the poster's own Shipped count. The server decides all of it. Mirrors web's
 * `src/hooks/use-request-tips.ts`.
 *
 * Every card asks for itself; asks made within one tick go out as one read.
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthState, useUser } from "../context/AuthContext";
import { getRequestTips, type RequestTips } from "../services/app-tokens.service";
import { useAppTokensEnabled } from "./useAppTokens";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "./useRiftTipCredits";

const PER_READ = 50;
type Answer = (RequestTips & { needed: number }) | null;
type Waiter = { resolve: (value: Answer) => void; reject: (reason: unknown) => void };

const waiting = new Map<string, { id: string; signedIn: boolean; waiters: Waiter[] }>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const all = [...waiting.values()];
  waiting.clear();
  for (const signedIn of [true, false]) {
    const batch = all.filter((ask) => ask.signedIn === signedIn);
    for (let i = 0; i < batch.length; i += PER_READ) {
      const part = batch.slice(i, i + PER_READ);
      getRequestTips(part.map((ask) => ask.id), signedIn).then(
        ({ needed, requests }) => part.forEach(({ id, waiters }) => {
          const row = requests[id];
          waiters.forEach((w) => w.resolve(row ? { ...row, needed } : null));
        }),
        (reason) => part.forEach(({ waiters }) => waiters.forEach((w) => w.reject(reason))),
      );
    }
  }
}

function readTips(id: string, signedIn: boolean): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const key = `${signedIn}:${id}`;
    const ask = waiting.get(key) ?? { id, signedIn, waiters: [] };
    ask.waiters.push({ resolve, reject });
    waiting.set(key, ask);
    if (!timer) timer = setTimeout(flush, 50);
  });
}

export function useRequestTips(requestId: string) {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const viewer = isSignedIn ? (user?.walletAddress || user?.address)?.toLowerCase() ?? null : null;
  // Older iPhone builds tip from their own balance, with Tokens spending off.
  const tokensOn = useAppTokensEnabled();
  const enabled = tokensOn || RIFT_TIP_PURCHASES_AVAILABLE;
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["request-tips", requestId, viewer],
    queryFn: () => readTips(requestId, !!viewer),
    enabled,
    staleTime: 60_000,
    retry: false,
  });

  /** A tip just landed: move the figure now, ask the server on the next look. */
  const addTip = useCallback((amount: number) => {
    const queryKey = ["request-tips", requestId, viewer];
    queryClient.setQueryData<Answer>(queryKey, (old) => (old ? { ...old, total: old.total + amount, mine: true } : old));
    void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
  }, [queryClient, requestId, viewer]);

  return { tips: enabled ? data ?? null : null, addTip };
}
