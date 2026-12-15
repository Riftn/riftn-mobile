import { estimatePeer } from './usePeerEstimate';

const baseUsdc = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';

function quote(automatic: boolean, expires: number) {
  return {
    ok: true,
    json: async () => ({
      success: true,
      responseObject: {
        fiat: { currencyName: 'USD' },
        token: { decimals: 6, chainId: 8453, token: baseUsdc },
        quoteExpiresAt: new Date(expires).toISOString(),
        quotes: [{
          fiatAmount: '50000000', tokenAmount: '42565790', totalFeeAmount: '1293859',
          disputeProtectionRequiresStake: true, sellerAutomatedReleaseAvailable: automatic,
          intent: { processorName: 'venmo', escrowAddress: '0x777777779d229cdf3110e9de47943791c26300ef' },
        }],
      },
    }),
  } as Response;
}

it('requests exact fiat and shows the net amount without deducting fees twice', async () => {
  const result = await estimatePeer('Venmo', 5000, new AbortController().signal, async (_, init) => {
    expect(JSON.parse(String(init?.body))).toMatchObject({
      exactFiatAmount: '50000000', quotePreference: 'EXCLUSIVE_SAR', paymentPlatforms: ['venmo'],
    });
    return quote(true, Date.now() + 60000);
  });
  expect(result).toMatchObject({ net: '42.56579', fee: '1.293859', stake: true });
});

it('rejects expired rates and buyer-proof fallback offers', async () => {
  const signal = new AbortController().signal;
  await expect(estimatePeer('Venmo', 5000, signal, async () => quote(true, 0))).rejects.toThrow();
  await expect(estimatePeer('Venmo', 5000, signal, async () => quote(false, Date.now() + 60000))).rejects.toThrow();
});
