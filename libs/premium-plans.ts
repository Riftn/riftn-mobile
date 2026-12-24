import type { PremiumPlanId } from "../services/premium.service";

/** What the screen shows for each plan. The server charges its own numbers (premium-plans.ts in the API). */
export const PREMIUM_PLANS: Record<PremiumPlanId, { name: string; tokens: number; usd: string }> = {
  extra: { name: "Riftn Extra", tokens: 4_990, usd: "$4.99" },
  family: { name: "Riftn Family", tokens: 11_990, usd: "$11.99" },
  xl: { name: "Riftn Extra Large", tokens: 50_000, usd: "$50" },
};

const RANK: PremiumPlanId[] = ["extra", "family", "xl"];
/** A smaller plan than the one paid for starts when the paid month ends. */
export const isSmallerPlan = (plan: PremiumPlanId, than: PremiumPlanId) => RANK.indexOf(plan) < RANK.indexOf(than);
