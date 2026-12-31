// Kept in step with dehubweb supabase/functions/_shared/social-pricing.ts, which is enforced.

export const CREDIT_PRICE_USD = 0.10;

export const DEFAULT_PLATFORM_CREDITS = 3;
export const PLATFORM_CREDITS: Record<string, number> = { twitter: 7, farcaster: 1 };

export function creditsFor(platform: string): number {
  return PLATFORM_CREDITS[platform] ?? DEFAULT_PLATFORM_CREDITS;
}

export const BUNDLE_STOPS = [30, 100, 300, 600, 1000, 2500, 5000] as const;

/** Every credit costs the same, however many are bought. */
export function bundlePriceUsd(credits: number): number {
  return Math.round(credits * CREDIT_PRICE_USD * 100) / 100;
}
