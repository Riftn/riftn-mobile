/**
 * Paying for a generation, in live DHB.
 * =====================================
 * Mirror of dehubweb's `hooks/use-ai-quote.ts` + `lib/ai-payment.ts`.
 *
 * Sign a DHB transfer to the treasury for what the job costs, and hand the
 * hash to the generation function, which confirms it on chain before it
 * spends anything with a provider.
 *
 * Subscription tokens pay first when they cover the job: the call carries
 * `txHash: "credits"` instead, and the function debits the balance server
 * side and refunds it if the job fails. Only the generation functions accept
 * that marker (generate-image, generate-video, generate-3d, fal-ai-tools and
 * the elevenlabs functions), so it is only ever handed to them.
 *
 * What this replaces was a credit balance that could be filled three ways — an
 * on-chain top-up, a Stripe plan grant, or a free daily allowance minted out of
 * nothing. Two of those three created spendable value with no token behind it,
 * so the balance was a second currency living alongside DHB.
 *
 * Prices still come from the server. The client deliberately does not work out
 * what a generation costs: the function that takes the money is the one that
 * quotes it, so the number a paywall shows is the number that gets charged.
 */

import i18n from 'i18next';
import { useTranslation as _useCopy } from 'react-i18next';
import { apiClient } from '../libs/api.client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { largestJobReceipt } from '../libs/jobPaymentBalance';
import * as ethersImport from 'ethers';
import { useWeb3Provider, useERC20Contract } from './use-web3';
import { writeContractAA } from '../libs/aa.write';
import { coinPaused } from '../libs/wallet-tokens';
import { DHB_ADDRESSESS, ChainId } from '../config/constants';
import {
  quoteAiJob,
  getFreeImages,
  recordAiPayment,
  listUnspentAiPayments,
  type AiQuoteRequest,
} from '../services/ai.service';
import { getSubscriptionCredits } from '../services/credits.service';
import { appTokensToAiCredits, getAppTokensConfig, getMyAppTokens, newAppTokenKey } from '../services/app-tokens.service';
import { createLogger } from '../libs/logger';
import { errorLine } from '../libs/friendly-error';

const log = createLogger('useAiPayment');

/**
 * Sent as a job's `txHash` when it is paid from subscription tokens instead
 * of a transfer. The generation functions debit the balance server side.
 */
export const CREDITS_PAYMENT = 'credits';

/** Prices are DHB at the peg: one DHB is $0.001, so a job costs priceDhb × 1000 micro-dollars. */
const USD_MICROS_PER_DHB = 1000;

/** Whether a subscription-token balance of `usd` dollars pays a job of `priceDhb`. */
export function creditsCoverPrice(usd: number, priceDhb: number): boolean {
  return priceDhb > 0 && Math.round(usd * 1_000_000) >= Math.ceil(priceDhb * USD_MICROS_PER_DHB);
}

/** The Studio balance in micro-dollars. 0 when it can't be read. */
async function creditMicros(wallet: string): Promise<number> {
  try {
    const credits = await getSubscriptionCredits(wallet);
    return credits ? Math.round(credits.usd * 1_000_000) : 0;
  } catch {
    return 0;
  }
}

/**
 * The AI treasury. Same address as web's `AI_TREASURY` and the edge function's
 * `AI_TREASURY_ADDRESS` default — a transfer anywhere else cannot be verified.
 */
export const AI_TREASURY = '0xbf3039b0bb672b268e8384e30d81b1e6a8a43b2c';

/** Chains the payment verifier looks at. Anything else is unverifiable. */
export const PAYMENT_CHAIN_IDS: number[] = [ChainId.BASE_MAINNET, ChainId.BSC_MAINNET];

const CHAIN_LABELS: Record<number, string> = {
  [ChainId.BASE_MAINNET]: 'Base',
  [ChainId.BSC_MAINNET]: 'BNB Chain',
};

/**
 * Free starter images the wallet has left. Read when a paywall opens; a failed
 * read just means no free option is shown.
 */
export function useFreeImages(enabled: boolean) {
  const [state, setState] = useState<{ remaining: number; models: string[] }>({ remaining: 0, models: [] });
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getFreeImages()
      .then((res) => { if (!cancelled) setState({ remaining: res.remaining ?? 0, models: res.models ?? [] }); })
      .catch(() => { if (!cancelled) setState({ remaining: 0, models: [] }); });
    return () => { cancelled = true; };
  }, [enabled]);
  return state;
}

/**
 * Server quote for a job, re-run whenever anything that moves the price
 * changes. `enabled` exists so a closed paywall does not quote.
 */
export function useJobQuote(request: AiQuoteRequest | null, enabled = true) {
  const { t: _copy } = _useCopy();
  const [priceDhb, setPriceDhb] = useState(0);
  const [priceUsd, setPriceUsd] = useState(0);
  const [settledKey, setSettledKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const key = request
    ? [
        request.kind,
        request.modelId,
        request.durationSeconds ?? '',
        request.quality ?? '',
        request.quantity ?? 1,
        request.resolution ?? '',
        request.hasEndFrame ?? false,
        request.hasAudioReferences ?? false,
        request.hasVideoReferences ?? false,
        request.hasInlineMedia ?? false,
      ].join('|')
    : '';

  useEffect(() => {
    if (!enabled || !request?.modelId) { setSettledKey(''); return; }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    quoteAiJob(request)
      .then((res) => {
        if (cancelled) return;
        setPriceDhb(res.priceDhb ?? 0);
        setPriceUsd(res.priceUsd ?? 0);
        setSettledKey(key);
      })
      .catch((err) => {
        if (cancelled) return;
        setPriceDhb(0);
        setPriceUsd(0);
        setSettledKey(key);
        setError(errorLine(err, _copy("copy.c5f61bfe1310", { defaultValue: "Could not price this run" })));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // `key` collapses every price-moving field; `request` itself is a new
    // object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, _copy]);

  const current = enabled && !!key && settledKey === key;
  return { priceDhb: current ? priceDhb : 0, priceUsd: current ? priceUsd : 0,
    isLoading: enabled && !!key && (!current || isLoading), error: current ? error : null };
}

export interface JobPaymentState {
  bankedDhb: number;
  /**
   * What one job can be paid from: the larger of DHB held on the connected
   * chain and the in-app balance. 0 while unknown.
   */
  walletDhb: number;
  /** Studio balance plus in-app tokens: what a top-up adds to. */
  inAppDhb: number;
  /** Subscription-token balance in dollars, or 0 while unknown. */
  creditsUsd: number;
  isLoading: boolean;
  /** Null when the connected chain is one the verifier reads. */
  unsupportedChain: string | null;
  /**
   * Pay `priceDhb` for the job about to run. Returns the transfer hash, or
   * `CREDITS_PAYMENT` when subscription tokens cover it.
   */
  payForJob: (priceDhb: number, options?: { purpose?: 'job' | 'voice' }) => Promise<string>;
  refresh: () => void;
}

/**
 * Pay for one job on chain.
 *
 * One deliberate difference from web: web picks Base or BNB by balance and
 * switches the wallet's chain. There is no chain-switch path in this app's
 * provider, so this pays on whichever of the two chains is already connected
 * and says so plainly when it is neither, rather than signing a transfer the
 * verifier will never find.
 */
/** The in-app token balance when in-app tokens are on (1 token = 1 DHB); 0 otherwise. */
async function appTokenBalance(): Promise<number> {
  try {
    if (!(await getAppTokensConfig())?.enabled) return 0;
    const balance = Number((await getMyAppTokens()).balance);
    return Number.isFinite(balance) ? balance : 0;
  } catch {
    return 0;
  }
}

/**
 * Pay a job from the in-app balance: what the Studio balance is missing moves
 * over from the tokens, and the job pays with credits. Works while the token
 * contract is paused. False when the two together can't cover it.
 */
async function payWithAppTokens(missingMicros: number): Promise<boolean> {
  const tokens = Math.ceil(missingMicros / USD_MICROS_PER_DHB);
  if ((await appTokenBalance()) < tokens) return false;
  try {
    await appTokensToAiCredits(tokens, newAppTokenKey());
    return true;
  } catch (err) {
    if (/not enough tokens/i.test(String((err as Error)?.message))) return false;
    throw err;
  }
}

export function useJobPayment(enabled = true): JobPaymentState {
  const { t: _copy } = _useCopy();
  const { account, chainId } = useWeb3Provider();
  const dhbAddress = chainId ? DHB_ADDRESSESS[chainId] : undefined;
  const tokenContract = useERC20Contract(dhbAddress);

  const [walletDhb, setWalletDhb] = useState(0);
  const [creditsUsd, setCreditsUsd] = useState(0);
  const [inAppDhb, setInAppDhb] = useState(0);
  const [bankedDhb, setBankedDhb] = useState(0);
  const [balanceAccount, setBalanceAccount] = useState<string | null>(null);
  const liveAccount = useRef(account);
  liveAccount.current = account;
  const [isLoading, setIsLoading] = useState(false);

  const supported = !!chainId && PAYMENT_CHAIN_IDS.includes(chainId);
  const unsupportedChain = supported
    ? null
    : _copy("copy.90a99eafd3e9", { defaultValue: "Switch to {{value1}} or {{value2}} to pay for this run.", value1: CHAIN_LABELS[ChainId.BASE_MAINNET], value2: CHAIN_LABELS[ChainId.BSC_MAINNET] });

  const refresh = useCallback(async () => {
    if (!account || !enabled) {
      setWalletDhb(0);
      setCreditsUsd(0);
      setInAppDhb(0);
      setBankedDhb(0);
      setBalanceAccount(null);
      return;
    }
    setIsLoading(true);
    try {
      const readOnChain = async (): Promise<number> => {
        if (!tokenContract || !supported) return 0;
        try {
          const raw = await tokenContract.balanceOf(account);
          const ethers = (ethersImport as any).ethers || ethersImport;
          const held = Number(ethers.utils.formatUnits(raw, 18));
          // Coins of a paused contract can't move, so they can't pay: counting
          // them hid the top-up and offered a transfer that always failed.
          return held > 0 && dhbAddress && await coinPaused(dhbAddress, chainId!) ? 0 : held;
        } catch (err) {
          // A flaky RPC reads as "no balance" rather than aborting the paywall.
          log.error('wallet DHB lookup failed:', err);
          return 0;
        }
      };
      // Three separate reads (chain, tokens, receipts) that do not depend on
      // each other: asked together, so the paywall waits for the slowest one
      // and not for all three in a row.
      // Subscription tokens pay a job on their own too, so the paywall may go
      // ahead when they cover it. Still one source per job: the larger.
      const [onChain, credits, receipts, appTokens] = await Promise.all([
        readOnChain(),
        getSubscriptionCredits(account).catch(() => null),
        listUnspentAiPayments(account).catch(() => []),
        appTokenBalance(),
      ]);
      if (liveAccount.current !== account) return;
      const usd = credits?.usd ?? 0;
      const banked = largestJobReceipt(account, account, receipts);
      setBalanceAccount(account);
      setBankedDhb(banked);
      setCreditsUsd(usd);
      // Studio balance and in-app tokens pay together (see payWithAppTokens).
      const inApp = (usd * 1_000_000) / USD_MICROS_PER_DHB + appTokens;
      setInAppDhb(inApp);
      setWalletDhb(Math.max(onChain, inApp, banked));
    } finally {
      if (liveAccount.current === account) setIsLoading(false);
    }
  }, [tokenContract, account, supported, enabled, dhbAddress, chainId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const payForJob = useCallback(
    async (priceDhb: number, { purpose = 'job' }: { purpose?: 'job' | 'voice' } = {}): Promise<string> => {
      // A voice session is spent down over many exchanges, so it neither
      // reuses a job's banked transfer nor is banked for a later job.
      if (!account) throw new Error(_copy("copy.63001ea22ed0", { defaultValue: "Connect your wallet to pay for a generation." }));
      if (!Number.isFinite(priceDhb) || priceDhb <= 0) throw new Error(_copy("copy.99c7a77baaf9", { defaultValue: "Nothing to pay." }));
      await apiClient.fetch('/auth/verify');
      if (liveAccount.current !== account) throw new Error(i18n.t('paywall.paymentFailed'));

      // Subscription tokens pay first when they cover the job: no signature,
      // no transfer and no particular chain. The generation function debits
      // the balance and refunds it if the job fails. Anything short falls
      // through to paying with DHB as before.
      const missing = Math.ceil(priceDhb * USD_MICROS_PER_DHB) - await creditMicros(account);
      if (liveAccount.current !== account) throw new Error(i18n.t('paywall.paymentFailed'));
      if (missing <= 0) return CREDITS_PAYMENT;

      // Then the in-app balance fills the gap: no signature, no transfer, no chain.
      if (await payWithAppTokens(missing)) return CREDITS_PAYMENT;
      if (liveAccount.current !== account) throw new Error(i18n.t('paywall.paymentFailed'));

      // Money already sent for a job that never ran is spent before asking for
      // more. The server is the record — not this device — so a payment
      // survives the app being killed, reinstalled or opened on another phone.
      try {
        const banked = purpose === 'voice' ? undefined : (await listUnspentAiPayments(account)).find(
          (p) => p.purpose !== 'voice' && p.remainingDhb >= priceDhb,
        );
        if (banked && liveAccount.current === account) return banked.txHash.toLowerCase();
      } catch (err) {
        // A ledger that cannot be read must not block a payment that can be
        // made. Worst case the user pays again and the old receipt keeps its
        // balance for next time.
        log.warn('could not read banked payments:', err);
      }

      // Round up: the treasury must receive at least the price, and being a
      // fraction short would leave the transfer one unit under it.
      if (liveAccount.current !== account) throw new Error(i18n.t('paywall.paymentFailed'));
      if (!supported) throw new Error(unsupportedChain || _copy("copy.f094d53f47f0", { defaultValue: "Unsupported chain." }));
      if (!tokenContract) throw new Error(_copy("copy.63001ea22ed0", { defaultValue: "Connect your wallet to pay for a generation." }));
      if (dhbAddress && await coinPaused(dhbAddress, chainId!)) throw new Error(i18n.t('tip.insufficientDhb'));
      const amount = Math.ceil(priceDhb);
      const ethers = (ethersImport as any).ethers || ethersImport;
      const amountWei = ethers.utils.parseUnits(String(amount), 18);

      const tx = await writeContractAA(tokenContract, 'transfer', [AI_TREASURY, amountWei], {
        context: 'AI generation payment',
      });
      // Held outside the try so a failure below can tell "nothing was signed"
      // from "a transfer is on chain and we lost sight of it".
      const submittedHash: string = String(tx?.hash || '').toLowerCase();

      let receipt: { status?: number; transactionHash?: string; hash?: string } | undefined;
      try {
        // wait() resolves with status 0 for a REVERTED transaction rather than
        // throwing, so ignoring the receipt would send a hash that paid nothing.
        receipt = await tx.wait(1);
      } catch (err) {
        // It rejects on a dropped connection as readily as on a real failure,
        // and on a phone that is the common case. The transfer is in the
        // mempool either way, so ask the server — it settles the question
        // against the chain and banks the receipt if it is real. Reporting
        // "payment failed" here is what turned mined transfers into lost money.
        log.warn('could not watch the transfer land:', err);
        if (submittedHash) {
          try {
            await recordAiPayment(submittedHash, account, purpose);
            refresh();
            return submittedHash;
          } catch (recordErr) {
            log.error('transfer could not be confirmed or recorded:', recordErr);
            throw new Error(i18n.t('paywall.transferUnconfirmed'));
          }
        }
        throw err;
      }

      if (receipt && receipt.status !== undefined && receipt.status !== 1) {
        throw new Error(_copy("copy.eee969c82647", { defaultValue: "The token transfer did not go through. Nothing has been charged." }));
      }
      const txHash: string = String(
        receipt?.transactionHash || receipt?.hash || submittedHash,
      ).toLowerCase();
      if (!txHash) throw new Error(_copy("copy.19193d550a1f", { defaultValue: "The transfer went through but isn't showing. Contact support." }));

      // The receipt is the point of no return: from here the money is the
      // payer's to spend even if the generation never runs. Never fatal — the
      // generation function records it the old way if it gets there first.
      try {
        await recordAiPayment(txHash, account, purpose);
      } catch (err) {
        log.warn('could not record payment yet:', err);
      }

      refresh();
      return txHash;
    },
    [supported, unsupportedChain, tokenContract, account, refresh, _copy, dhbAddress, chainId],
  );

  const currentBalance = balanceAccount === account;
  return { walletDhb: currentBalance ? walletDhb : 0, creditsUsd: currentBalance ? creditsUsd : 0,
    inAppDhb: currentBalance ? inAppDhb : 0,
    bankedDhb: currentBalance ? bankedDhb : 0, isLoading: isLoading || (!!account && !currentBalance), unsupportedChain, payForJob, refresh };
}
