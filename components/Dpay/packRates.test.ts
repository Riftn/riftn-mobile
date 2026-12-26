import { currencyChoices, formatPay, packRates } from './packRates';
import { escrow, usdc } from './usePeerEstimate';

function preview(tokens = '5000000', life = 60000): typeof fetch {
  return async (url, init) => {
    expect(String(url)).toContain('/best-by-platform-exact-token');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      fiatCurrency: 'USD', exactTokenAmount: '5000000', quotePreference: 'PREFER_SAR',
    });
    const offer = (platform: string, fiatAmount: string, automated: boolean, stake: boolean) => ({
      supported: true, available: true, platform, bestQuote: {
        tokenAmount: tokens, fiatAmount, intent: { processorName: platform, escrowAddress: escrow },
        sellerAutomatedReleaseAvailable: automated, disputeProtectionRequiresStake: stake,
      },
    });
    return { ok: true, json: async () => ({ success: true, responseObject: {
      fiat: { currencyName: 'USD' }, token: { chainId: 8453, token: usdc, decimals: 6 },
      quoteExpiresAt: new Date(Date.now() + life).toISOString(),
      platformQuotes: [
        { platform: 'paypal', supported: true, available: false },
        offer('revolut', '6032973', false, false), offer('venmo', '5358063', true, true),
        offer('unknown', '1', true, false),
      ],
    } }) } as Response;
  };
}

it('quotes the chosen pack, keeps buyer verification offers and identifies deposits', async () => {
  const { rows } = await packRates('USD', 5000, new AbortController().signal, preview());
  expect(rows).toEqual([
    { platform: 'venmo', pay: 5358063, proof: false, deposit: true },
    { platform: 'revolut', pay: 6032973, proof: true, deposit: false },
    { platform: 'paypal' },
  ]);
  expect(formatPay(6032973, 'USD', 'en-US')).toBe('$6.04');
});

it('rejects expired quotes and offers for another pack', async () => {
  const { signal } = new AbortController();
  await expect(packRates('USD', 5000, signal, preview('1000000'))).rejects.toThrow('Invalid rate');
  await expect(packRates('USD', 5000, signal, preview('5000000', -20))).rejects.toThrow('Invalid rate');
});

it('supports search by currency name or code without case sensitivity', () => {
  expect(currencyChoices(' gBp ', 'en')[0]?.code).toBe('GBP');
  expect(currencyChoices('yen', 'en')[0]?.code).toBe('JPY');
  expect(currencyChoices('zzzzzz', 'en')).toEqual([]);
});
