import type { Platform } from './peerIdentityApi';

export const fiatShortcuts = ['USD', 'EUR', 'GBP'] as const;
export type FiatShortcut = typeof fiatShortcuts[number];
export type PeerRoute = Platform | FiatShortcut;
export type BuyMethod = 'crypto' | PeerRoute;

const primary: readonly PeerRoute[] = [...fiatShortcuts, 'venmo', 'paypal', 'revolut', 'wise'];
const extra: readonly Platform[] = ['cashapp', 'monzo', 'xmoney', 'zelle', 'chime', 'alipay', 'upi'];

export function buyMethods(crypto: boolean, expanded: boolean): BuyMethod[] {
  const result: BuyMethod[] = crypto ? ['crypto', ...primary] : [...primary];
  return expanded ? [...result, ...extra] : result;
}

// Entry defaults only. Peer decides which apps support the amount and currency.
const defaults: Record<Platform, string> = {
  venmo: 'USD', cashapp: 'USD', xmoney: 'USD', chime: 'USD', zelle: 'USD',
  alipay: 'CNY', upi: 'INR', monzo: 'GBP', paypal: '', revolut: '', wise: '',
};

export function isFiat(route: BuyMethod): route is FiatShortcut {
  return route === 'USD' || route === 'EUR' || route === 'GBP';
}

export function peerStart(route: PeerRoute, localCurrency: string) {
  if (isFiat(route)) return { currency: route, preferred: undefined };
  return { currency: defaults[route] || localCurrency, preferred: route };
}

type QuoteRow = { platform: Platform; offer?: { stake: boolean } };

// A direct app tap never substitutes a different provider. Changing apps takes a tap.
export function selectedPlatform(rows: QuoteRow[], preferred?: Platform) {
  return preferred ?? rows.find(row => row.offer && !row.offer.stake)?.platform;
}

export function prioritizeApp<T extends QuoteRow>(rows: T[], preferred?: Platform): T[] {
  if (!preferred) return rows;
  const first = rows.find(row => row.platform === preferred);
  return first ? [first, ...rows.filter(row => row !== first)] : rows;
}
