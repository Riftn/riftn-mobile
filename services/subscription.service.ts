import { apiClient } from "../libs";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { translateCopy as _translateCopy } from '../i18n/copy';

/**
 * Creator subscription plans.
 *
 * Every read here unwrapped a `{ result }` envelope or a bare array. The API
 * returns neither — it answers `{ plans }` and `{ subscription }` — so each
 * call fell through to its empty-array fallback and returned `[]` no matter
 * what the server said. Plans have therefore never appeared on a profile in
 * the app. `unwrap` reads the real keys, and still tolerates `result` so a
 * future shape change does not silently empty the UI again.
 */

export interface SubscriptionPlanChain {
  chainId: number;
  token: string;
  price: number;
  currency?: string;
  decimals?: number;
  isPublished?: boolean;
  status?: boolean;
}

export interface SubscriptionPlan {
  isPinned?: boolean;
  _id?: string;
  id?: string;
  address?: string;
  creatorAddress?: string;
  name: string;
  description?: string;
  /** Headline price, mirrored from the primary chain entry. */
  price?: number;
  currency?: string;
  decimals?: number;
  /** Whole months. 0 is lifetime — see normaliseDuration below. */
  duration: number;
  tier?: number;
  benefits?: string[];
  chains?: SubscriptionPlanChain[];
  chainId?: number;
  token?: string;
  /** True once the creator has listed the plan on chain and it can be bought. */
  isPublished?: boolean;
  isLifetime?: boolean;
  durationLabel?: string;
  isActive?: boolean;
  subscriberCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Subscription {
  _id?: string;
  id?: string;
  planId: string;
  plan?: SubscriptionPlan;
  subscriberAddress: string;
  creatorAddress: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isLifetime?: boolean;
  chainId?: number;
  autoRenew?: boolean;
  renewalTokens?: number;
  renewalMonths?: number;
  transactionHash?: string;
  createdAt?: string;
}

/** Intent returned by `/plan/buy` — everything the on-chain call needs. */
export interface SubscriptionIntent {
  id: string;
  planId: string;
  creatorAddress: string;
  subscriberAddress: string;
  duration: number;
  chainId: number;
  token: string;
  price: number;
  currency: string;
  decimals?: number;
  settlementMode?: "onchain_usdt" | "dhb_custody" | "app_tokens";
  dhbToken?: string;
  treasuryAddress?: string;
  dhbAmount?: number;
  dhbAmountWei?: string;
  usdtCredit?: number;
  quoteExpiresAt?: string;
}

export interface SubscriptionEarnings {
  currency: "USDT";
  payoutChainId: number;
  pendingUsdt: number;
  processingUsdt: number;
  paidUsdt: number;
  totalEarnedUsdt: number;
  reserveCovered: boolean;
  withdrawalAvailable: boolean;
  withdrawalMessage: string | null;
}

interface PendingSubscriptionPayment {
  subId: string;
  hash: string;
  chainId: number;
  /** A checkout started on the retired subscription-token route. */
  mode?: "credits";
}

const PENDING_SUBSCRIPTION_PAYMENTS_KEY = "dehub.pending-subscription-payments.v1";

async function pendingSubscriptionPayments(): Promise<PendingSubscriptionPayment[]> {
  try {
    const stored = JSON.parse((await AsyncStorage.getItem(PENDING_SUBSCRIPTION_PAYMENTS_KEY)) || "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

async function storePendingSubscriptionPayments(
  payments: PendingSubscriptionPayment[],
): Promise<void> {
  if (payments.length) {
    await AsyncStorage.setItem(PENDING_SUBSCRIPTION_PAYMENTS_KEY, JSON.stringify(payments));
  } else {
    await AsyncStorage.removeItem(PENDING_SUBSCRIPTION_PAYMENTS_KEY);
  }
}

export async function rememberPendingSubscriptionPayment(
  payment: PendingSubscriptionPayment,
): Promise<void> {
  const payments = (await pendingSubscriptionPayments()).filter(
    (item) => item.subId !== payment.subId,
  );
  await storePendingSubscriptionPayments([...payments, payment]);
}

export async function clearPendingSubscriptionPayment(subId: string): Promise<void> {
  await storePendingSubscriptionPayments(
    (await pendingSubscriptionPayments()).filter((payment) => payment.subId !== subId),
  );
}

/** Finish a paid checkout after an interrupted backend confirmation. */
export async function reconcilePendingSubscriptionPayments(): Promise<void> {
  for (const payment of await pendingSubscriptionPayments()) {
    try {
      if (payment.mode === "credits") {
        // Finishes a checkout begun on the retired subscription-token route,
        // so its top-up still ends in the subscription that was paid for.
        await apiClient.post("/plan/buy/credits", {
          subId: payment.subId,
          hash: payment.hash,
          chainId: payment.chainId,
        });
      } else {
        await confirmSubscriptionPurchase(payment.subId, payment.hash, payment.chainId);
      }
      await clearPendingSubscriptionPayment(payment.subId);
    } catch {
      // Keep the verified transaction for the next authenticated read. The
      // backend is idempotent, so this can never charge the subscriber again.
    }
  }
}

// ── Duration ────────────────────────────────────────────────────────────
//
// Whole months, 0–12, where **0 is lifetime**. The range is the contract's,
// not ours: `buySubscription` reverts with "Duration should be between 0 to 12
// (0 for lifetime)" outside it. This file used to count days (30/90/180/365),
// so every plan the app created was one the contract would refuse to sell.

export const LIFETIME_DURATION = 0;
export const MAX_DURATION_MONTHS = 12;

export function normaliseDuration(duration: unknown): number | null {
  const n = Number(duration);
  if (!Number.isInteger(n)) return null;
  if (n === 999) return LIFETIME_DURATION; // legacy lifetime value
  if (n < 0 || n > MAX_DURATION_MONTHS) return null;
  return n;
}

export function formatDuration(duration: number): string {
  const n = normaliseDuration(duration);
  if (n === null) return _translateCopy("copy.c3efb7db2987", { defaultValue: "{{count}} months", count: duration });
  if (n === LIFETIME_DURATION) return _translateCopy("copy.6f6a6d94fb43", { defaultValue: "lifetime" });
  if (n === 12) return _translateCopy("copy.91647badc37b", { defaultValue: "1 year" });
  return _translateCopy("copy.c3efb7db2987", { defaultValue: "{{count}} months", count: n });
}

// ── Shape helpers ───────────────────────────────────────────────────────

type Envelope<T> = Record<string, unknown> | T;

function unwrap<T>(response: Envelope<T>, ...keys: string[]): T | undefined {
  if (response === null || response === undefined) return undefined;
  if (Array.isArray(response)) return response as unknown as T;
  if (typeof response !== "object") return response as T;
  const obj = response as Record<string, unknown>;
  for (const key of [...keys, "result", "data"]) {
    if (key in obj && obj[key] !== undefined && obj[key] !== null) return obj[key] as T;
  }
  return undefined;
}

/** The chain entry a purchase should target — prefer one actually published. */
export function primaryPlanChain(plan: SubscriptionPlan): SubscriptionPlanChain | undefined {
  const chains = plan.chains || [];
  return chains.find(c => c.isPublished) || chains[0];
}

export function planPrice(plan: SubscriptionPlan): number | undefined {
  if (typeof plan.price === "number") return plan.price;
  return primaryPlanChain(plan)?.price;
}

export function isPlanPublished(plan: SubscriptionPlan): boolean {
  if (typeof plan.isPublished === "boolean") return plan.isPublished;
  return (plan.chains || []).some(c => c.isPublished);
}

// ── API ─────────────────────────────────────────────────────────────────

export async function getPlans(creatorAddress?: string): Promise<SubscriptionPlan[]> {
  // Lowercased: plan addresses are stored lowercased, so a checksummed
  // address matches nothing.
  const queryParams = creatorAddress
    ? `?creator=${encodeURIComponent(creatorAddress.toLowerCase())}`
    : "";
  const res = await apiClient.get<Envelope<SubscriptionPlan[]>>(`/plans${queryParams}`);
  return (unwrap<SubscriptionPlan[]>(res, "plans") || []).sort((a, b) => Number(b.isPinned === true) - Number(a.isPinned === true));
}

export async function getMySubscriptions(): Promise<Subscription[]> {
  await reconcilePendingSubscriptionPayments();
  const res = await apiClient.get<Envelope<Subscription[]>>("/subscription/me");
  return unwrap<Subscription[]>(res, "subscription", "subscriptions") || [];
}

export async function createPlan(planData: {
  name: string;
  description?: string;
  duration: number;
  tier: number;
  benefits?: string[];
  chains: { chainId: number; token: string; price: number; currency?: string; decimals?: number }[];
}): Promise<SubscriptionPlan | undefined> {
  const res = await apiClient.post<Envelope<SubscriptionPlan>>("/plans", planData);
  return unwrap<SubscriptionPlan>(res, "plan");
}

export async function updatePlan(
  planId: string,
  planData: Partial<{
    isPinned: boolean;
    name: string;
    description: string;
    price: number;
    duration: number;
    benefits: string[];
    chains: { chainId: number; token: string; price: number; currency?: string; decimals?: number }[];
  }>,
): Promise<SubscriptionPlan | undefined> {
  const res = await apiClient.post<Envelope<SubscriptionPlan>>(`/plans/${planId}`, planData);
  return unwrap<SubscriptionPlan>(res, "plan");
}

/**
 * Reserve the row a purchase settles against.
 *
 * This does **not** subscribe anyone — it returns an inactive intent. Only an
 * on-chain purchase followed by `confirmSubscriptionPurchase` activates it.
 * The card used to call this and toast "Subscribed successfully", which is why
 * the flow looked complete while never taking a payment.
 */
export async function buyPlan(
  planId: string,
  chainId?: number,
  withTokens = false,
): Promise<SubscriptionIntent | undefined> {
  const res = await apiClient.post<Envelope<SubscriptionIntent>>("/plan/buy", {
    planId,
    ...(withTokens ? { paymentMethod: "app_tokens" } : {}),
    ...(chainId ? { chainId } : {}),
  });
  return unwrap<SubscriptionIntent>(res, "data", "subscription");
}

/** Pay for the checkout `buyPlan` opened from the token balance. A retry never charges twice. */
export async function payPlanWithTokens(subId: string, autoRenew = false): Promise<void> {
  const result = await apiClient.post<{ active: boolean }>("/plan/buy/tokens", { subId, autoRenew }, { isAuthRequired: true });
  if (!result?.active) throw Object.assign(new Error("Subscription expired"), { code: "PRICE_CHANGED" });
}

export function setSubscriptionRenewal(sub: Subscription, enabled: boolean) {
  return apiClient.post<{ autoRenew: boolean }>("/subscription/renewal", {
    subId: sub.id, enabled, tokens: sub.renewalTokens, months: sub.renewalMonths,
  }, { isAuthRequired: true });
}

/** Tell the API a plan is now listed on chain, so it can verify and publish it. */
export async function confirmPlanPublished(planId: string, chainId: number): Promise<void> {
  await apiClient.post("/plan/webhook/create", { planId, chainId, isSuccess: true });
}

/** Tell the API a purchase landed, so it can verify it against the chain. */
export async function confirmSubscriptionPurchase(
  subId: string,
  hash: string,
  chainId: number,
): Promise<void> {
  await apiClient.post("/plan/webhook/purchased", { subId, hash, chainId, isSuccess: true });
}
