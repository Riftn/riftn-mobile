import type { PremiumPlanId } from "../services/premium.service";

/** What the screen shows for each plan. The server charges its own numbers (premium-plans.ts in the API). */
export const PREMIUM_PLANS: Record<PremiumPlanId, {
  name: string;
  tokens: number;
  aiTokens: number;
  /** People who can be added to the plan. */
  seats: number;
  /** How far back profile visitors go. */
  visitorDays: number;
  /** Free boosts every two weeks. */
  boosts: number;
}> = {
  extra: { name: "Riftn Extra", tokens: 4_990, aiTokens: 3_300, seats: 0, visitorDays: 30, boosts: 1 },
  family: { name: "Riftn Family", tokens: 11_990, aiTokens: 7_900, seats: 5, visitorDays: 30, boosts: 1 },
  xl: { name: "Riftn Extra Large", tokens: 50_000, aiTokens: 33_300, seats: 20, visitorDays: 90, boosts: 2 },
};

/** Smallest first. */
export const PREMIUM_RANK: PremiumPlanId[] = ["extra", "family", "xl"];
/** A smaller plan than the one paid for starts when the paid month ends. */
export const isSmallerPlan = (plan: PremiumPlanId, than: PremiumPlanId) => PREMIUM_RANK.indexOf(plan) < PREMIUM_RANK.indexOf(than);
