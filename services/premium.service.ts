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
  /** The blue tick of a paid base plan. `canPick`: an animal badge can show instead. Without one it is only on or off. */
  tick?: null | { worn: boolean; canPick: boolean };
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
export const getPremiumAmong = (wallets: string[]) =>
  apiClient
    .fetch<{ tick?: string[] }>("/premium/status", { params: { wallets: wallets.join(",") }, isAuthRequired: false, quiet: true })
    .then((r) => r?.tick ?? []);

export const subscribePremium = (plan: PremiumPlanId): Promise<PremiumMe> => apiClient.post("/premium/subscribe", { plan });
export const wearBlueTick = (on: boolean): Promise<PremiumMe> => apiClient.post("/premium/tick", { on });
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
