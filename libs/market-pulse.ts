/**
 * Market pulse
 * ============
 * The numbers on the NFTs & Fractions Activity tab (same as web lib/market-pulse). Each answers a plain
 * question about real, settled fraction sales in a period, compared with the
 * period right before it:
 *
 * - Sales: completed paid purchases. One purchase of 100 fractions = 1 sale.
 * - Buyers: different people who bought at least once.
 * - Fractions sold: every fraction in those sales (resales count again).
 * - Creators paid: creators who sold fractions of their own posts.
 * - Sold out: creator listings that sold every fraction offered.
 * - First-time buyers: people whose first ever paid purchase fell in the period.
 *
 * Free claims, gifts, declined or unsettled trades and someone trading with
 * themselves are never counted. Nothing here is estimated: a number with no
 * data is 0, and a change from 0 reads "New", never an endless percentage.
 */

export type PulsePeriod = '24h' | '7d' | '30d' | '90d' | '1y' | 'all';
export const PULSE_PERIODS: PulsePeriod[] = ['24h', '7d', '30d', '90d', '1y', 'all'];

const DAY = 24 * 60 * 60 * 1000;
export const PERIOD_MS: Record<PulsePeriod, number | null> = {
  '24h': DAY,
  '7d': 7 * DAY,
  '30d': 30 * DAY,
  '90d': 90 * DAY,
  '1y': 365 * DAY,
  all: null,
};

export interface PulseTrade {
  token_id: string;
  seller_address: string;
  buyer_address: string;
  quantity: number;
  price_per_fraction: number;
  status: string;
  created_at: string;
  listing_id?: string | null;
}

export interface PulseListing {
  id: string;
  token_id: string;
  seller_address: string;
  creator_address?: string | null;
  quantity: number;
  filled_quantity: number;
  updated_at: string;
}

export type PulseKey = 'sales' | 'buyers' | 'fractions' | 'creators' | 'soldOut' | 'firstTime';
export const PULSE_KEYS: PulseKey[] = ['sales', 'buyers', 'fractions', 'creators', 'soldOut', 'firstTime'];

export type PulseChange = { kind: 'up' | 'down' | 'same'; pct: number } | { kind: 'new' } | null;
export interface PulseStat { key: PulseKey; value: number; change: PulseChange }

const lower = (a: string | null | undefined) => String(a || '').toLowerCase();

/** A paid purchase that really completed between two different people. */
export function isSale(t: PulseTrade): boolean {
  return t.status === 'settled'
    && Number(t.price_per_fraction) > 0
    && Number(t.quantity) > 0
    && lower(t.seller_address) !== lower(t.buyer_address);
}

/** Who made each post, from its listings (a creator's own listing names them). */
export function creatorsByToken(listings: PulseListing[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const l of listings) {
    const creator = lower(l.creator_address);
    if (creator && !out.has(String(l.token_id))) out.set(String(l.token_id), creator);
  }
  return out;
}

function count(
  key: PulseKey,
  sales: PulseTrade[],
  allSales: PulseTrade[],
  listings: PulseListing[],
  creators: Map<string, string>,
  from: number,
  to: number,
): number {
  const inRange = (iso: string) => { const at = Date.parse(iso); return at >= from && at < to; };
  const window = sales.filter((t) => inRange(t.created_at));
  switch (key) {
    case 'sales':
      return window.length;
    case 'buyers':
      return new Set(window.map((t) => lower(t.buyer_address))).size;
    case 'fractions':
      return window.reduce((sum, t) => sum + Number(t.quantity), 0);
    case 'creators':
      return new Set(
        window.filter((t) => creators.get(String(t.token_id)) === lower(t.seller_address)).map((t) => lower(t.seller_address)),
      ).size;
    case 'soldOut':
      return listings.filter((l) =>
        lower(l.creator_address) === lower(l.seller_address)
        && Number(l.quantity) > 0
        && Number(l.filled_quantity) >= Number(l.quantity)
        && inRange(l.updated_at),
      ).length;
    case 'firstTime': {
      const first = new Map<string, number>();
      for (const t of allSales) {
        const who = lower(t.buyer_address);
        const at = Date.parse(t.created_at);
        if (!first.has(who) || at < (first.get(who) as number)) first.set(who, at);
      }
      let n = 0;
      first.forEach((at) => { if (at >= from && at < to) n++; });
      return n;
    }
  }
}

export function changeOf(now: number, before: number): PulseChange {
  if (before === 0) return now > 0 ? { kind: 'new' } : null;
  const pct = Math.round(((now - before) / before) * 100);
  return { kind: pct > 0 ? 'up' : pct < 0 ? 'down' : 'same', pct: Math.abs(pct) };
}

export function marketPulse(
  trades: PulseTrade[],
  listings: PulseListing[],
  period: PulsePeriod,
  now = Date.now(),
): PulseStat[] {
  const sales = trades.filter(isSale);
  const creators = creatorsByToken(listings);
  const span = PERIOD_MS[period];
  const from = span === null ? 0 : now - span;
  return PULSE_KEYS.map((key) => {
    const value = count(key, sales, sales, listings, creators, from, now + 1);
    // "All" has nothing before it to compare with.
    const change = span === null ? null : changeOf(value, count(key, sales, sales, listings, creators, from - span, from));
    return { key, value, change };
  });
}
