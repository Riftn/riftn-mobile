import { useContext } from "react";
import { QueryClient, QueryClientContext, useQuery } from "@tanstack/react-query";
import { getPremiumAmong } from "../services/premium.service";

const EVM = /^0x[0-9a-f]{40}$/;
/** Long enough to catch every card of one render, short enough not to show. */
const WINDOW_MS = 40;
const MAX = 100;

type Waiter = (premium: boolean) => void;
/** Names are also drawn in trees without a query client; there the badge just stays off. */
const detached = new QueryClient();
let waiting = new Map<string, Waiter[]>();

async function flush() {
  const batch = [...waiting];
  waiting = new Map();
  for (let i = 0; i < batch.length; i += MAX) {
    const part = batch.slice(i, i + MAX);
    const premium = new Set(await getPremiumAmong(part.map(([address]) => address)).catch(() => [] as string[]));
    for (const [address, waiters] of part) waiters.forEach((done) => done(premium.has(address)));
  }
}

export function lookupPremium(address: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!waiting.size) setTimeout(() => void flush(), WINDOW_MS);
    waiting.set(address, [...(waiting.get(address) ?? []), resolve]);
  });
}

/** Whether this account wears the Premium badge. Every card on screen shares one request. */
export function useIsPremium(address?: string | null): boolean {
  const key = (address ?? "").toLowerCase();
  const client = useContext(QueryClientContext);
  const { data } = useQuery({
    queryKey: ["premium-status", key],
    queryFn: () => lookupPremium(key),
    enabled: !!client && EVM.test(key),
    staleTime: 10 * 60_000,
    retry: false,
  }, client ?? detached);
  return data === true;
}
