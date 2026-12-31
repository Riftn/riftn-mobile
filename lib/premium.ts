import { useEffect, useSyncExternalStore } from 'react';
import { apiClient } from './api.client';

/** Who wears the blue tick, asked for everyone on screen in one request. */
const known = new Map<string, boolean>();
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

async function ask() {
  timer = undefined;
  const wallets = [...waiting].slice(0, 50);
  wallets.forEach((wallet) => waiting.delete(wallet));
  if (waiting.size) timer = setTimeout(ask, 60);
  try {
    const answer = await apiClient.get<{ tick?: string[] }>('/premium/status', { params: { wallets: wallets.join(',') }, withAuth: false });
    const ticks = new Set((answer?.tick ?? []).map((wallet) => wallet.toLowerCase()));
    wallets.forEach((wallet) => known.set(wallet, ticks.has(wallet)));
    listeners.forEach((listener) => listener());
  } catch {
    // Unanswered names keep their animal badge; the next panel asks again.
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useIsPremium(address?: string | null): boolean {
  const wallet = address?.toLowerCase() ?? '';
  useEffect(() => {
    if (!/^0x[\da-f]{40}$/.test(wallet) || known.has(wallet)) return;
    waiting.add(wallet);
    timer ??= setTimeout(ask, 60);
  }, [wallet]);
  return useSyncExternalStore(subscribe, () => known.get(wallet) ?? false, () => false);
}
