import { useContext } from "react";
import { QueryClient, QueryClientContext, useQuery } from "@tanstack/react-query";
import type { PremiumLook } from "../libs/premiumTick";
import { getPremiumAmong } from "../services/premium.service";

const EVM = /^0x[0-9a-f]{40}$/;
/** Long enough to catch every card of one render, short enough not to show. */
const WINDOW_MS = 40;
const MAX = 100;

type Waiter = (look: PremiumLook | null) => void;
/** Names are also drawn in trees without a query client; there the badge just stays off. */
const detached = new QueryClient();
let waiting = new Map<string, Waiter[]>();

async function flush() {
  const batch = [...waiting];
  waiting = new Map();
  for (let i = 0; i < batch.length; i += MAX) {
    const part = batch.slice(i, i + MAX);
    const looks = await getPremiumAmong(part.map(([address]) => address)).catch(() => new Map<string, PremiumLook>());
    for (const [address, waiters] of part) waiters.forEach((done) => done(looks.get(address) ?? null));
  }
}

export function lookupPremium(address: string): Promise<PremiumLook | null> {
  return new Promise((resolve) => {
    if (!waiting.size) setTimeout(() => void flush(), WINDOW_MS);
    waiting.set(address, [...(waiting.get(address) ?? []), resolve]);
  });
}

/** The Premium mark this account wears by its name, if any. Every card on screen shares one request. */
export function usePremiumLook(address?: string | null): PremiumLook | null {
  const key = (address ?? "").toLowerCase();
  const client = useContext(QueryClientContext);
  const { data } = useQuery({
    queryKey: ["premium-status", key],
    queryFn: () => lookupPremium(key),
    enabled: !!client && EVM.test(key),
    staleTime: 10 * 60_000,
    retry: false,
  }, client ?? detached);
  return data ?? null;
}
