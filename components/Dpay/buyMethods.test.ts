import { buyMethods, peerStart, prioritizeApp, selectedPlatform } from './buyMethods';

const offers = [
  { platform: 'venmo' as const, offer: { stake: true } },
  { platform: 'wise' as const, offer: { stake: false } },
  { platform: 'revolut' as const },
];

it('shows the eight Buy shortcuts in order and keeps the complete list accessible', () => {
  expect(buyMethods(true, false)).toEqual(['crypto', 'USD', 'EUR', 'GBP', 'venmo', 'paypal', 'revolut', 'wise']);
  expect(new Set(buyMethods(true, true)).size).toBe(15);
  expect(buyMethods(false, true)).not.toContain('crypto');
});

it('opens the selected currency and uses sensible defaults for direct apps', () => {
  expect(peerStart('EUR', 'GBP')).toEqual({ currency: 'EUR' });
  expect(peerStart('USD', 'EUR').currency).toBe('USD');
  expect(peerStart('GBP', 'USD').currency).toBe('GBP');
  expect(peerStart('revolut', 'EUR')).toEqual({ currency: 'EUR', preferred: 'revolut' });
  expect(peerStart('paypal', 'GBP').currency).toBe('GBP');
  expect(peerStart('venmo', 'GBP').currency).toBe('USD');
  expect(peerStart('monzo', 'USD').currency).toBe('GBP');
  expect(peerStart('alipay', 'USD').currency).toBe('CNY');
  expect(peerStart('upi', 'EUR').currency).toBe('INR');
});

it('pins the requested app without treating another rate as its quote', () => {
  expect(selectedPlatform(offers)).toBe('wise');
  expect(selectedPlatform(offers, 'revolut')).toBe('revolut');
  expect(selectedPlatform(offers, 'paypal')).toBe('paypal');
  expect(selectedPlatform(offers.slice(0, 1))).toBeUndefined();
  expect(prioritizeApp(offers, 'revolut').map(row => row.platform)).toEqual(['revolut', 'venmo', 'wise']);
  expect(prioritizeApp(offers, 'paypal')).toBe(offers);
  expect(offers[0].platform).toBe('venmo');
});
