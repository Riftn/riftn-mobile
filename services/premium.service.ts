import type { PremiumLook } from "../libs/premiumTick";
import { apiClient } from "../libs/api.client";

/** Riftn Premium, paid from the Token balance. Mirrors web src/lib/api/dehub/premium.ts. */
export type PremiumPlanId = "extra" | "family" | "xl";

export interface PremiumPerson {
  address: string;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
}

export interface PremiumMe {
  /** The best plan this account has, however it got it. */
  plan: PremiumPlanId | null;
  source: "paid" | "seat" | "staking" | null;
  /** Whose plan the seat is on. */
  owner?: string;
  onSale: boolean;
  balance: string;
  /** What each plan costs right now; unused days are already taken off. */
  prices: Record<PremiumPlanId, string>;
  paid: null | {
    plan: PremiumPlanId;
    status: "active" | "grace";
    paidUntil: string;
    cancelAtEnd: boolean;
    nextPlan: PremiumPlanId | null;
  };
  seats: { limit: number; people: PremiumPerson[] };
  /** The blue tick of a paid base plan. `canPick`: an animal badge can show instead. Without one it is only on or off. `crown`: worn as the crown. */
  tick?: null | { worn: boolean; canPick: boolean; crown?: boolean };
}

export interface PremiumInsightsData {
  /** Days covered. */
  period: number;
  visitors: {
    days: { date: string; visitors: number }[];
    total: number;
    /** Only visitors who let their name show. */
    people: (PremiumPerson & { lastAt: string; days: number })[];
  };
  engagers: (PremiumPerson & { tips: number; unlocks: number; reposts: number; comments: number; likes: number })[];
}

export const getPremiumOnSale = () =>
  apiClient.fetch<{ onSale: boolean }>("/premium/plans", { isAuthRequired: false, quiet: true }).then((r) => r?.onSale === true);
export const getMyPremium = () => apiClient.fetch<PremiumMe>("/premium/me", { quiet: true });
export const getPremiumInsights = () => apiClient.fetch<PremiumInsightsData>("/premium/insights", { quiet: true });
/** The mark each of these people wears by their name, by lowercase wallet. Nobody without one is in it. */
export const getPremiumAmong = (wallets: string[]) =>
  apiClient
    .fetch<{ tick?: string[]; crown?: string[] }>("/premium/status", { params: { wallets: wallets.join(",") }, isAuthRequired: false, quiet: true })
    .then((r) => new Map<string, PremiumLook>([
      ...(r?.tick ?? []).map((wallet) => [wallet.toLowerCase(), "tick"] as const),
      ...(r?.crown ?? []).map((wallet) => [wallet.toLowerCase(), "crown"] as const),
    ]));

export const subscribePremium = (plan: PremiumPlanId): Promise<PremiumMe> => apiClient.post("/premium/subscribe", { plan });
export const wearPremiumMark = (look: PremiumLook | null): Promise<PremiumMe> => apiClient.post("/premium/tick", { on: !!look, crown: look === "crown" });
export const cancelPremium = (): Promise<PremiumMe> => apiClient.post("/premium/cancel", {});
export const addPremiumSeat = (who: string): Promise<PremiumMe> => apiClient.post("/premium/seats", { who });
export const removePremiumSeat = (address: string): Promise<PremiumMe> => apiClient.post("/premium/seats/remove", { address });
export const leavePremiumSeat = (): Promise<PremiumMe> => apiClient.post("/premium/seats/leave", {});

const visited = new Set<string>();
/** Count a visit to someone's profile, once per person while the app is open. */
export function countProfileVisit(address: string): void {
  const key = address.toLowerCase();
  if (visited.has(key)) return;
  visited.add(key);
  apiClient.post("/premium/visit", { address: key }).catch(() => {});
}
