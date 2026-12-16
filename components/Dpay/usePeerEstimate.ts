import { peerStart, prioritizeApp, selectedPlatform, type PeerRoute } from './buyMethods';
import { platforms, type Platform } from './peerIdentityApi';
import { useEffect, useRef, useState } from 'react';

export const usdc = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const escrow = '0x777777779d229cdf3110e9de47943791c26300ef';
// Public estimates only. Never expose a customer's wallet or use this address to create an order.
const previewAddress = '0x0000000000000000000000000000000000000001';

export const currencies = 'USD GBP EUR AED ARS AUD BRL CAD CHF CNY CZK DKK HKD HUF IDR ILS INR JPY KES MXN MYR NOK NZD PHP PLN RON SAR SEK SGD THB TRY UGX UAH VND ZAR'.split(' ');
type Binding = {
   disputeProtectionRequiresStake: boolean; sellerAutomatedReleaseAvailable: boolean; paymentMethod: string;
   conversionRate: string; tokenAmount: string; totalFeeAmount: string; signalIntentAmount: string;
   intent: { toAddress: string; escrowAddress: string; processorName: string; chainId: string; payeeDetails: string;
     fiatCurrencyCode: string; depositId: number; amount: string };
 };
 type Offer = { binding?: Binding; net: string; fee: string; stake: boolean };
type Row = { platform: Platform; offer?: Offer };
type Results = { orchestrator?: string; rows: Row[]; expires: number };
type State = 'idle' | 'loading' | 'empty' | 'error' | Results;

function units(value: string) {
  if (typeof value !== 'string' || !/^\d{1,15}$/.test(value)) throw Error('Invalid USDC amount');
  return (Number(value) / 1e6).toFixed(6).replace(/0{1,4}$/, '');
}


export async function estimatePeer(currency: string, cents: number, signal: AbortSignal, send: typeof fetch = fetch, buyer?: { user: string; recipient: string }): Promise<Results | 'empty'> {
  if (!currencies.includes(currency) || !Number.isSafeInteger(cents) || cents <= 0 || cents > 999999999) throw Error('Invalid amount');
  const exactFiatAmount = String(cents * 10000);
  const enabled = await send('https://api.zkp2p.xyz/v3/identity/platforms', { credentials: 'omit', signal });
  if (!enabled.ok) throw Error('Payment methods unavailable');
  const list = (await enabled.json())?.responseObject?.platforms;
  if (!Array.isArray(list)) throw Error('Invalid methods');
  const paymentPlatforms = (Object.keys(platforms) as Platform[]).filter(key => list.includes(key));
  if (!paymentPlatforms.length) return 'empty';
  const response = await send('https://api.zkp2p.xyz/v3/quote/best-by-platform', {
    method: 'POST', credentials: 'omit', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user: buyer?.user ?? previewAddress, recipient: buyer?.recipient ?? previewAddress, paymentPlatforms,
      destinationChainId: 8453, destinationToken: usdc, escrowAddresses: [escrow],
      fiatCurrency: currency, exactFiatAmount, quotePreference: 'EXCLUSIVE_SAR',
    }),
  });
  if (response.status === 404) return 'empty';
  if (!response.ok) throw Error('Quote unavailable');
  const body = await response.json();
  const data = body?.responseObject;
  if (!body?.success || !Array.isArray(data?.platformQuotes) || data.fiat?.currencyName !== currency ||
      data.token?.chainId !== 8453 || data.token?.token?.toLowerCase() !== usdc || data.token.decimals !== 6)
    throw Error('Invalid response');
  const expires = Date.parse(data.quoteExpiresAt);
  const rows: Row[] = [];
  for (const item of data.platformQuotes) {
    const platform = item?.platform;
    if (!paymentPlatforms.includes(platform) || item.supported !== true || rows.some(row => row.platform === platform)) continue;
    const row: Row = { platform };
    rows.push(row);
    const q = item.bestQuote;
    if (item.available !== true || q?.sellerAutomatedReleaseAvailable !== true) continue;
    if (q.fiatAmount !== exactFiatAmount || q.intent?.processorName !== platform ||
        q.intent.escrowAddress?.toLowerCase() !== escrow ||
        typeof q.disputeProtectionRequiresStake !== 'boolean' || !(Number(q.tokenAmount) > 0) ||
        !Number.isFinite(expires) || expires <= Date.now()) throw Error('Invalid offer');
    row.offer = { ...(buyer ? { binding: q } : {}), net: units(q.tokenAmount), fee: units(q.totalFeeAmount), stake: q.disputeProtectionRequiresStake };
  }
  rows.sort((a, b) => Number(b.offer?.net ?? 0) - Number(a.offer?.net ?? 0));
  return rows.length ? { rows, expires, ...(buyer ? { orchestrator: data.orchestratorAddress } : {}) } : 'empty';
}

export function usePeerEstimate(initialCurrency: string) {
  const [currency, setCurrency] = useState(currencies.includes(initialCurrency) ? initialCurrency : 'USD');
  const [method, select] = useState<Platform>();
  const [route, setRoute] = useState<PeerRoute>();
  const preferred = route ? peerStart(route, currency).preferred : undefined;
  const [expired, setExpired] = useState(false);
  const [amount, setAmount] = useState('50');
  const [state, setState] = useState<State>('idle');
  const request = useRef<AbortController | null>(null);
  const normalized = amount.replace(',', '.');
  const cents = /^\d{1,7}(?:\.\d{1,2})?$/.test(normalized) ? Math.round(Number(normalized) * 100) : 0;
  const rows = typeof state === 'object' ? prioritizeApp(state.rows, preferred) : [];
  const hasOffers = rows.some(row => row.offer);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (typeof state === 'string' || !hasOffers) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, state.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [state, hasOffers]);
  function reset() {
    request.current?.abort();
    request.current = null;
    setExpired(false);
    select(undefined);
    setState('idle');
  }
  function valid(code: string, value: number) {
    return value > 0 && (!['JPY', 'UGX', 'VND'].includes(code) || value % 100 === 0);
  }
  async function compare(code: string, value: number, wanted?: Platform) {
    if (!valid(code, value) || request.current) return;
    reset();
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await estimatePeer(code, value, controller.signal);
      if (request.current === controller) {
        setState(result);
        if (result !== 'empty') select(selectedPlatform(result.rows, wanted));
      }
    } catch {
      if (request.current === controller) setState('error');
    } finally {
      clearTimeout(timer);
      if (request.current === controller) request.current = null;
    }
  }
  return {
    route, preferred, method, cents, amount, state,
    open(next: PeerRoute, usd?: number) {
      reset();
      const local = currencies.includes(initialCurrency) ? initialCurrency : 'USD';
      const start = peerStart(next, local);
      const value = start.currency === 'USD' && usd ? usd : 50;
      setRoute(next);
      setCurrency(start.currency);
      setAmount(String(value));
      void compare(start.currency, Math.round(value * 100), start.preferred);
    },
    close() { reset(); setRoute(undefined); },
    check: () => void compare(currency, cents, preferred),
    disabled: state === 'loading' || !valid(currency, cents),
    currency, rows, select, expired,
    message: typeof state === 'object' ? (expired ? 'expired' : hasOffers ? null : 'empty') : state === 'error' || state === 'empty' ? state : null,
    changeAmount(value: string) { reset(); setAmount(value); },
    changeCurrency(value: string) {
      if (value === currency || !currencies.includes(value)) return;
      reset();
      setCurrency(value);
      void compare(value, cents, preferred);
    },
  };
}
