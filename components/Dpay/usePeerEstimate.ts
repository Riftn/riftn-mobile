import { useEffect, useRef, useState } from 'react';

const usdc = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const escrow = '0x777777779d229cdf3110e9de47943791c26300ef';
// Public estimates only. Never expose a customer's wallet or use this address to create an order.
const previewAddress = '0x0000000000000000000000000000000000000001';
export const methods = ['PayPal', 'Venmo'] as const;
type Method = typeof methods[number];
type Estimate = { net: string; fee: string; stake: boolean; expires: number };
type State = 'idle' | 'loading' | 'empty' | 'error' | 'expired' | Estimate;

function units(value: string) {
  if (typeof value !== 'string' || !/^\d{1,15}$/.test(value)) throw Error('Invalid USDC amount');
  return (Number(value) / 1e6).toFixed(6).replace(/0{1,4}$/, '');
}

export async function estimatePeer(method: Method, cents: number, signal: AbortSignal, send: typeof fetch = fetch): Promise<Estimate | 'empty'> {
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 99999999) throw Error('Invalid amount');
  const platform = method.toLowerCase();
  const exactFiatAmount = String(cents * 10000);
  const response = await send('https://api.zkp2p.xyz/v3/quote/exact-fiat?quotesToReturn=1', {
    method: 'POST', credentials: 'omit', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user: previewAddress, recipient: previewAddress, paymentPlatforms: [platform],
      destinationChainId: 8453, destinationToken: usdc, escrowAddresses: [escrow],
      fiatCurrency: 'USD', exactFiatAmount, quotePreference: 'EXCLUSIVE_SAR',
    }),
  });
  if (response.status === 404) return 'empty';
  if (!response.ok) throw Error('Quote unavailable');
  const body = await response.json();
  const data = body?.responseObject;
  if (!body?.success || !Array.isArray(data?.quotes)) throw Error('Invalid response');
  if (!data.quotes.length) return 'empty';
  const q = data.quotes[0];
  const expires = Date.parse(data.quoteExpiresAt);
  if (data.fiat?.currencyName !== 'USD' || data.token?.chainId !== 8453 ||
      data.token?.token?.toLowerCase() !== usdc || data.token.decimals !== 6 ||
      q.fiatAmount !== exactFiatAmount || q.intent?.processorName !== platform ||
      q.intent.escrowAddress?.toLowerCase() !== escrow || q.sellerAutomatedReleaseAvailable !== true ||
      typeof q.disputeProtectionRequiresStake !== 'boolean' || !(Number(q.tokenAmount) > 0) ||
      !Number.isFinite(expires) || expires <= Date.now()) throw Error('Invalid offer');
  return { net: units(q.tokenAmount), fee: units(q.totalFeeAmount), stake: q.disputeProtectionRequiresStake, expires };
}

export function usePeerEstimate() {
  const [method, setMethod] = useState<Method>('PayPal');
  const [amount, setAmount] = useState('50');
  const [state, setState] = useState<State>('idle');
  const request = useRef<AbortController | null>(null);
  const normalized = amount.replace(',', '.');
  const cents = /^\d{1,6}(?:\.\d{1,2})?$/.test(normalized) ? Math.round(Number(normalized) * 100) : 0;
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (typeof state === 'string') return;
    const timer = setTimeout(() => setState('expired'), Math.max(0, state.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [state]);
  function reset() {
    request.current?.abort();
    request.current = null;
    setState('idle');
  }
  async function check() {
    if (!cents || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await estimatePeer(method, cents, controller.signal);
      if (request.current === controller) setState(result);
    } catch {
      if (request.current === controller) setState('error');
    } finally {
      clearTimeout(timer);
      if (request.current === controller) request.current = null;
    }
  }
  return {
    method, amount, state, check, disabled: !cents || state === 'loading',
    changeAmount(value: string) { reset(); setAmount(value); },
    select(value: Method) { reset(); setMethod(value); },
  };
}
