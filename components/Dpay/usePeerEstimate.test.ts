import { estimatePeer } from './usePeerEstimate';

const baseUsdc = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
function service(automatic: boolean, expires: number): typeof fetch {
  return async (_, init) => {
    if (!init?.body) return { ok: true, json: async () => ({ responseObject: { platforms: ['wise', 'monzo', 'other'] } }) } as Response;
    expect(JSON.parse(String(init.body))).toMatchObject({
      exactFiatAmount: '50000000', fiatCurrency: 'GBP', quotePreference: 'EXCLUSIVE_SAR',
    });
    expect(JSON.parse(String(init.body)).paymentPlatforms.sort()).toEqual(['monzo', 'wise']);
    return {
      ok: true,
      json: async () => ({
        success: true,
        responseObject: {
          fiat: { currencyName: 'GBP' },
          token: { decimals: 6, chainId: 8453, token: baseUsdc },
          quoteExpiresAt: new Date(expires).toISOString(),
          platformQuotes: [
            { platform: 'monzo', supported: true, available: false },
            { platform: 'other', supported: true, available: false },
            { platform: 'venmo', supported: false, available: false },
            { platform: 'wise', supported: true, available: true, bestQuote: {
              fiatAmount: '50000000', tokenAmount: '56206595', totalFeeAmount: '1293859',
              disputeProtectionRequiresStake: false, sellerAutomatedReleaseAvailable: automatic,
              intent: { processorName: 'wise', escrowAddress: '0x777777779d229cdf3110e9de47943791c26300ef' },
            } },
          ],
        },
      }),
    } as Response;
  };
}

it('ranks active rates first, including only supported and enabled methods', async () => {
  const result = await estimatePeer('GBP', 5000, new AbortController().signal, service(true, Date.now() + 60000));
  expect(result).toMatchObject({ rows: [
    { platform: 'wise', offer: { net: '56.206595', fee: '1.293859', stake: false } },
    { platform: 'monzo' },
  ] });
});

it('rejects expired rates and hides offers requiring a buyer proof', async () => {
  const signal = new AbortController().signal;
  await expect(estimatePeer('GBP', 5000, signal, service(true, 0))).rejects.toThrow();
  const result = await estimatePeer('GBP', 5000, signal, service(false, Date.now() + 60000));
  expect(result).toMatchObject({ rows: [{ platform: 'monzo' }, { platform: 'wise' }] });
  if (result !== 'empty') expect(result.rows.some(row => row.offer)).toBe(false);
});
