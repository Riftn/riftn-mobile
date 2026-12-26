
import { marketPulse, changeOf, type PulseTrade, type PulseListing } from '../../libs/market-pulse';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const ago = (days: number) => new Date(NOW - days * 86400000).toISOString();
const trade = (p: Partial<PulseTrade>): PulseTrade => ({
  token_id: '1', seller_address: '0xc', buyer_address: '0xa', quantity: 100, price_per_fraction: 10,
  status: 'settled', created_at: ago(1), ...p,
});
const listing: PulseListing = { id: 'l1', token_id: '1', seller_address: '0xc', creator_address: '0xc', quantity: 400, filled_quantity: 400, updated_at: ago(2) };

describe('marketPulse', () => {
  it('counts only real paid sales in the period', () => {
    const trades = [
      trade({}),
      trade({ buyer_address: '0xb', quantity: 300 }),
      trade({ price_per_fraction: 0 }), // free claim
      trade({ status: 'awaiting_delivery' }),
      trade({ buyer_address: '0xc' }), // self trade
      trade({ buyer_address: '0xa', created_at: ago(10), seller_address: '0xa2', token_id: '2' }), // before the week
    ];
    const stats = Object.fromEntries(marketPulse(trades, [listing], '7d', NOW).map((s) => [s.key, s]));
    expect(stats.sales.value).toBe(2);
    expect(stats.buyers.value).toBe(2);
    expect(stats.fractions.value).toBe(400);
    expect(stats.creators.value).toBe(1);
    expect(stats.soldOut.value).toBe(1);
    // 0xa first bought 10 days ago, so only 0xb is new this week.
    expect(stats.firstTime.value).toBe(1);
    expect(stats.sales.change).toEqual({ kind: 'up', pct: 100 });
  });

  it('never shows an endless rise from zero', () => {
    expect(changeOf(5, 0)).toEqual({ kind: 'new' });
    expect(changeOf(0, 0)).toBeNull();
    expect(changeOf(5, 10)).toEqual({ kind: 'down', pct: 50 });
  });

  it('has no comparison for All', () => {
    expect(marketPulse([trade({})], [], 'all', NOW).every((s) => s.change === null)).toBe(true);
  });
});
