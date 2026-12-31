import { TOKENS_PER_USD } from './adsManager';

export type AdTransfer = { wallet: string; usd: number; key: string };
type Result = { ok: boolean; state: 'paid' | 'pending'; usd: number; amount: string };

// A hold can outlive the payment sheet. Keep the same request key for a retry
// on this account, even after changing amounts or closing and reopening it.
const unresolved = new Map<string, string>();
const slot = (wallet: string, usd: number) => wallet.toLowerCase() + ':' + usd;

export function adTransfer(wallet: string, usd: number, newKey: () => string): AdTransfer {
  const id = slot(wallet, usd);
  const key = unresolved.get(id) ?? newKey();
  unresolved.set(id, key);
  return { wallet, usd, key };
}

export function forgetTransfer(input: AdTransfer) {
  const id = slot(input.wallet, input.usd);
  if (unresolved.get(id) === input.key) unresolved.delete(id);
}

// Only the final receipt for this exact payment can release a campaign.
export function paidForAds(input: AdTransfer, result: Result) {
  return result.ok === true && result.state === 'paid' && result.usd === input.usd &&
    Number(result.amount) === input.usd * TOKENS_PER_USD;
}

// The legacy transfer cannot be undone. A missing config, a different
// treasury or a quote below the requested credit must stop it before signing.
export function coversAdTransfer(
  tokensEnabled: boolean | undefined, target: string, units: number, usd: number,
  quote?: { ok?: boolean; treasury?: string; dhbPriceUsd?: number; minTopupUsd?: number } | null,
) {
  const price = Number(quote?.dhbPriceUsd);
  const minimum = Number(quote?.minTopupUsd);
  return tokensEnabled === false && quote?.ok === true && typeof quote.treasury === 'string' &&
    quote.treasury.toLowerCase() === target.toLowerCase() &&
    Number.isFinite(units) && units > 0 && Number.isFinite(price) && price > 0 &&
    Number.isFinite(usd) && usd > 0 && Number.isFinite(minimum) && minimum > 0 &&
    usd >= minimum && Math.round(units * price * 1e6) / 1e6 >= usd;
}
