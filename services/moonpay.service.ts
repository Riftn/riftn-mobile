import { translateCopy as _translateCopy } from '../i18n/copy';

/**
 * MoonPay card on-ramp
 * ====================
 * The backup rail behind dpay. dpay sells DHB from a hot wallet it has to keep
 * funded; MoonPay sells the chain's own assets straight to the user's wallet,
 * so it covers the two things dpay cannot - a token dpay does not stock, and
 * dpay running out of supply or gas.
 *
 * The widget URL is signed server-side. The signature is what tells MoonPay the
 * destination wallet is ours, so the API derives that wallet from the caller's
 * token and ignores anything we send: there is deliberately no walletAddress
 * parameter here.
 */

/**
 * MoonPay currency codes are per chain, not per symbol - `eth` is Ethereum
 * mainnet and `eth_base` is Base. Sending the wrong one delivers real money to
 * the wrong chain, so this is an explicit list of pairs that have been checked
 * rather than a symbol-lowercasing guess. Base only, because that is the only
 * chain dpay sells on.
 */
export const MOONPAY_CURRENCIES: { symbol: string; code: string; name: string }[] = [
  { symbol: "ETH", code: "eth_base", name: "Ethereum" },
  { symbol: "USDC", code: "usdc_base", name: "USD Coin" },
];

export interface MoonPayBuyRequest {
  /** A code from MOONPAY_CURRENCIES - never a bare token symbol. */
  currencyCode: string;
  /** Fiat amount to spend. */
  baseCurrencyAmount: number;
  /** Fiat currency, e.g. 'usd'. */
  baseCurrencyCode?: string;
}

