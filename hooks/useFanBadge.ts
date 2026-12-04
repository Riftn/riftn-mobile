/**
 * The signed-in person's fan badge (libs/fanBadge) and whether they stake.
 * Twin of web's src/hooks/use-fan-badge.ts: a tiny shared store, read by the
 * menu's Money tab, the Staking tab and the Badge Museum.
 *
 * `env.API_URL` already ends in `/api`, so paths here have no prefix.
 */
import { createContext, useCallback, useContext, useEffect, useSyncExternalStore, type Context } from "react";
import { apiClient } from "../libs/api.client";
import { isFanBadge, type FanBadge } from "../libs/fanBadge";

export interface FanBadgeState {
  badge: FanBadge | null;
  staker: boolean;
}

/** Fixed answer for screenshots and previews: nothing is read or sent. */
export interface FanBadgeDemo {
  address: string;
  state: FanBadgeState;
}

type SignedInUser = { user?: { walletAddress?: string | null; address?: string | null } | null };

/**
 * The auth context, read lazily: AuthContext pulls in the whole session stack,
 * and the Badge Museum (which reads this hook) is rendered on its own in tests.
 */
const NO_USER = createContext<SignedInUser | undefined>(undefined);
let userContext: Context<SignedInUser | undefined> | null = null;
function signedInContext(): Context<SignedInUser | undefined> {
  if (!userContext) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      userContext = (require("../context/AuthContext").UserContext as Context<SignedInUser | undefined>) ?? NO_USER;
    } catch {
      userContext = NO_USER;
    }
  }
  return userContext;
}

let state: { address: string | null; value: FanBadgeState | null; at: number } = { address: null, value: null, at: 0 };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(address: string, value: FanBadgeState) {
  state = { address, value, at: Date.now() };
  emit();
}

function load(address: string) {
  if (inflight) return inflight;
  inflight = apiClient
    .get<{ result?: { badge?: unknown; staker?: boolean } }>("/fan-badge/me", { quiet: true })
    .then((res) => set(address, { badge: isFanBadge(res?.result?.badge) ? res!.result!.badge as FanBadge : null, staker: !!res?.result?.staker }))
    .catch(() => undefined)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Read again soon: staking or unstaking just changed who can pick one. */
export function refreshFanBadge() {
  state = { ...state, at: 0 };
  emit();
}

export async function saveFanBadge(address: string, badge: FanBadge | null): Promise<FanBadge | null> {
  const res = await apiClient.post<{ result?: { badge?: unknown } }>("/fan-badge", badge ? { ...badge } : { clear: true });
  const saved = isFanBadge(res?.result?.badge) ? (res!.result!.badge as FanBadge) : null;
  set(address.toLowerCase(), { badge: saved, staker: state.value?.staker ?? true });
  return saved;
}

/** `state` is null while loading or signed out. */
export function useMyFanBadge(demo?: FanBadgeDemo): { address: string | null; state: FanBadgeState | null; refresh: () => void } {
  const ctx = useContext(signedInContext());
  const user = ctx?.user;
  const address = demo ? null : ((user?.walletAddress || user?.address) ?? null)?.toLowerCase() ?? null;
  const snap = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    if (!address) return;
    if (snap.address !== address || Date.now() - snap.at > 60_000) void load(address);
  }, [address, snap.address, snap.at]);
  const refresh = useCallback(() => refreshFanBadge(), []);
  if (demo) return { address: demo.address, state: demo.state, refresh };
  return { address, state: snap.address === address ? snap.value : null, refresh };
}
