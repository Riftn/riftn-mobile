import { platforms, type Platform } from './peerIdentityApi';
import { currencies, escrow, usdc } from './usePeerEstimate';

export type PackPrice = { platform: Platform; pay?: number; proof?: boolean; deposit?: boolean };
export type PackRates = { rows: PackPrice[]; expires: number };
const preview = '0x0000000000000000000000000000000000000001';

export function currencyChoices(query: string, language: string) {
  let names: { of(code: string): string | undefined } | undefined;
  try {
    const Display = (Intl as unknown as { DisplayNames: new (locale: string, opts: { type: string }) => typeof names }).DisplayNames;
    names = new Display(language, { type: 'currency' });
  } catch { /* Older devices still have the currency codes. */ }
  const match = query.trim().toLowerCase();
  return currencies.map(code => ({ code, name: names?.of(code) || code }))
    .filter(item => (item.code + ' ' + item.name).toLowerCase().includes(match));
}

export function formatPay(pay: number, currency: string, language: string) {
  const digits = ['JPY', 'UGX', 'VND'].includes(currency) ? 0 : 2;
  const value = Math.ceil(pay / 10 ** (6 - digits)) / 10 ** digits;
  try {
    return new Intl.NumberFormat(language, {
      style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(value);
  } catch { return value.toFixed(digits) + ' ' + currency; }
}

// The buyer chooses a pack. Ask for its exact value after fees, in six-decimal units.
// Public estimates neither identify the customer nor authorize a purchase.
export async function packRates(currency: string, tokens: number, signal: AbortSignal, send: typeof fetch = fetch): Promise<PackRates> {
  if (!currencies.includes(currency) || !Number.isSafeInteger(tokens) || tokens < 1000 || tokens > 100000) {
    throw Error('Invalid pack');
  }
  const exactTokenAmount = String(tokens * 1000);
  const response = await send('https://api.zkp2p.xyz/v3/quote/best-by-platform-exact-token', {
    signal, method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user: preview, recipient: preview, paymentPlatforms: Object.keys(platforms),
      destinationChainId: 8453, destinationToken: usdc, escrowAddresses: [escrow],
      fiatCurrency: currency, exactTokenAmount, quotePreference: 'PREFER_SAR',
    }),
  });
  if (response.status === 404) return { rows: [], expires: 0 };
  if (!response.ok) throw Error('Quote unavailable');
  const body = await response.json();
  const data = body?.responseObject;
  if (!body?.success || !Array.isArray(data?.platformQuotes) || data.fiat?.currencyName !== currency ||
      data.token?.chainId !== 8453 || data.token.token?.toLowerCase() !== usdc || data.token.decimals !== 6) {
    throw Error('Invalid rate response');
  }
  const expires = Date.parse(data.quoteExpiresAt);
  const rows: PackPrice[] = [];
  for (const item of data.platformQuotes) {
    const platform = item?.platform;
    if (!Object.prototype.hasOwnProperty.call(platforms, platform) ||
        item.supported !== true || rows.some(row => row.platform === platform)) continue;
    const q = item.bestQuote;
    if (item.available !== true) { rows.push({ platform }); continue; }
    if (q?.intent?.processorName !== platform || q.intent.escrowAddress?.toLowerCase() !== escrow ||
        q.tokenAmount !== exactTokenAmount || !/^[1-9]\d{0,14}$/.test(q.fiatAmount) ||
        typeof q.sellerAutomatedReleaseAvailable !== 'boolean' || typeof q.disputeProtectionRequiresStake !== 'boolean' ||
        !Number.isFinite(expires) || expires <= Date.now()) throw Error('Invalid rate');
    rows.push({ platform, pay: Number(q.fiatAmount), proof: !q.sellerAutomatedReleaseAvailable, deposit: q.disputeProtectionRequiresStake });
  }
  rows.sort((a, b) => (a.pay ?? Infinity) - (b.pay ?? Infinity));
  return { rows, expires };
}
