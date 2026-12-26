import { useTranslation as _useCopy } from 'react-i18next';
/**
 * Username marketplace data layer
 * ===============================
 * Native port of web's `use-username-market.ts`, against the same
 * `/username_market/*` endpoints on the Riftn API — not Supabase. Handles live
 * in the accounts collection, so the marketplace lives with them.
 *
 * The buy path is the part with rules, and all three exist because the money
 * moves before the handle does:
 *
 * - **Nothing is priced here.** The server quotes the asking price and names
 *   the seller; the wallet sends exactly that, to exactly them. The dollar asking price is fixed.
 * - **The transfer must come from the account you are signed in as.** On Base
 *   and BNB that is the Safe, and `writeContractAA` sends from it — which is
 *   why the server matches the ERC-20 `Transfer` event's `from` rather than
 *   `tx.from`, the bundler. Any other chain signs as the owner EOA, a
 *   different backend account, so those chains are not offered.
 * - **The claim is retried, never abandoned.** Once the transfer is broadcast
 *   the buyer has paid, so a dropped response or a receipt the node has not
 *   caught up with cannot end the flow. The endpoint is idempotent precisely
 *   so this loop is safe.
 */

import { useCallback, useState } from 'react';
import i18n from 'i18next';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ethers } from 'ethers';
import { useAuthActions, useUser } from '../context/AuthContext';
import { useERC20Contract, useWeb3Provider } from './use-web3';
import { useIsScreenFocused } from './useFocusedInterval';
import { writeContractAA } from '../libs/aa.write';
import { toastError, toastSuccess } from '../libs/toast';
import { createLogger } from '../libs/logger';
import { ChainId, DHB_ADDRESSESS } from '../config/constants';
import {
  usernameMarketService,
  type BrowseUsernamesResult,
  type UsernameQuote,
  type UsernameSort,
} from '../services/username-market.service';

import { APP_TOKENS_QUERY_KEY } from './useAppTokens';
import { tokenPayErrorKey } from './useTokenCheckout';
import { buyWithTokens } from '../libs/token-purchase';
import { pollLoaded } from '../libs/poll-loaded';

const log = createLogger('useUsernameMarket');

/**
 * Chains a handle may be paid for on here.
 *
 * The server accepts Base and BNB. Both are also the only chains where
 * `AA_CHAIN_CONFIGS` gives the account a Safe — on anything else the same
 * wallet acts as its owner EOA, which is a different backend account, so the
 * payment would come from an address the server does not know as the buyer.
 */
export const PAYABLE_CHAIN_IDS: number[] = [ChainId.BASE_MAINNET, ChainId.BSC_MAINNET];

export const USERNAME_SORTS: { value: UsernameSort; labelKey: string }[] = [
  { value: 'newest', labelKey: 'newest' },
  { value: 'price_asc', labelKey: 'priceAsc' },
  { value: 'price_desc', labelKey: 'priceDesc' },
  { value: 'shortest', labelKey: 'shortest' },
];

/** How long the claim loop keeps asking before it hands the buyer the hash. */
const CLAIM_ATTEMPTS = 12;
const CLAIM_INTERVAL_MS = 3000;

export interface BrowseParams {
  search?: string;
  sort?: UsernameSort;
  minPriceUsd?: number;
  maxPriceUsd?: number;
}

/**
 * Price limits, token contracts and the current rate, refreshed every 30
 * seconds while the market is the screen being looked at. The three pollers
 * here used to run for as long as the screen sat anywhere in the stack — the
 * query client's focus check is wired to AppState, not to navigation, so
 * being on another tab did not count as away.
 */
export function useUsernameMarketConfig() {
  const focused = useIsScreenFocused();
  return useQuery({
    queryKey: ['username-market-config'],
    queryFn: () => usernameMarketService.config(),
    staleTime: 30 * 1000,
    refetchInterval: pollLoaded(focused ? 60 * 1000 : false),
    gcTime: 24 * 60 * 60 * 1000,
  });
}

export function useBrowseUsernames(params: BrowseParams) {
  const focused = useIsScreenFocused();
  return useQuery<BrowseUsernamesResult>({
    queryKey: [
      'username-market-browse',
      params.search || '',
      params.sort || 'newest',
      params.minPriceUsd ?? null,
      params.maxPriceUsd ?? null,
    ],
    queryFn: () => usernameMarketService.browse({ ...params, limit: 48 }),
    // Typing in the search box keeps the current grid on screen rather than
    // flashing an empty state between keystrokes.
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
    refetchInterval: pollLoaded(focused ? 60 * 1000 : false),
  });
}

export function useMyUsernameMarket(enabled: boolean) {
  const focused = useIsScreenFocused();
  return useQuery({
    queryKey: ['username-market-mine'],
    queryFn: () => usernameMarketService.mine(),
    enabled,
    staleTime: 30 * 1000,
    refetchInterval: pollLoaded(focused ? 60 * 1000 : false),
  });
}

/**
 * Every username this account owns — the one it wears plus the vault.
 *
 * Separate from `useMyUsernameMarket` even though that carries `held` too: the
 * Assets screen wants only this, and pulling a seller's whole trade history to
 * render a list of names would be a waste on a screen most people open to check
 * one thing.
 */
export function useUsernameHoldings(enabled: boolean, owner?: string) {
  return useQuery({
    queryKey: owner ? ['username-holdings', owner] : ['username-holdings'],
    queryFn: () => usernameMarketService.holdings(),
    enabled,
    staleTime: 30 * 1000,
  });
}

/** Wear one of the names you own. Free, and reversible by switching back. */
export function useActivateUsernameHolding() {
  const { t: _copy } = _useCopy();
  const qc = useQueryClient();
  const { refreshUser } = useAuthActions();
  return useMutation({
    mutationFn: usernameMarketService.activateHolding,
    onSuccess: async (result) => {
      toastSuccess(i18n.t('usernames.youAreNow', { handle: result.username }));
      // The released case is the one irreversible thing about an otherwise
      // reversible action, and it only ever happens to the free signup handle.
      if (result.releasedUsername) {
        toastSuccess(
          `@${result.releasedUsername} was not a username you bought, so it is free again.`,
        );
      }
      // The signed-in user's own handle just changed, so everything rendering it
      // off a cache has to be told or the app keeps showing the old one.
      await refreshUser().catch(() => {});
      qc.invalidateQueries({ queryKey: ['username-holdings'] });
      qc.invalidateQueries({ queryKey: ['username-market-mine'] });
      qc.invalidateQueries({ queryKey: ['username-market-browse'] });
      qc.invalidateQueries({ queryKey: ['account'] });
      qc.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (err) => toastError(err, _copy("copy.efed4fbabf2a", { defaultValue: "Could not switch to that username" })),
  });
}

/** Give a held name back to the pool. There is no undo, so ask first. */
export function useReleaseUsernameHolding() {
  const { t: _copy } = _useCopy();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: usernameMarketService.releaseHolding,
    onSuccess: (_result, username) => {
      toastSuccess(`@${username} released`);
      qc.invalidateQueries({ queryKey: ['username-holdings'] });
      qc.invalidateQueries({ queryKey: ['username-market-mine'] });
      qc.invalidateQueries({ queryKey: ['username-market-browse'] });
    },
    onError: (err) => toastError(err, _copy("copy.ec3f63bdb486", { defaultValue: "Could not release that username" })),
  });
}

export function useCreateUsernameListing() {
  const { t: _copy } = _useCopy();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: usernameMarketService.createListing,
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['username-market-mine'] });
      qc.invalidateQueries({ queryKey: ['username-market-browse'] });
      toastSuccess(`@${result.username} is on the market`);
    },
    onError: (err) => toastError(err, _copy("copy.c7d6eda2cce9", { defaultValue: "Could not create that listing" })),
  });
}

export function useCancelUsernameListing() {
  const { t: _copy } = _useCopy();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: usernameMarketService.cancelListing,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['username-market-mine'] });
      qc.invalidateQueries({ queryKey: ['username-market-browse'] });
      toastSuccess(_copy("copy.fecd0f90ada2", { defaultValue: "Listing withdrawn" }));
    },
    onError: (err) => toastError(err, _copy("copy.9a0d8a96317a", { defaultValue: "Could not withdraw that listing" })),
  });
}

export type BuyStage = 'idle' | 'quoting' | 'paying' | 'confirming';

/**
 * quote → pay → claim, for one listing.
 *
 * Exposed as a stage rather than a boolean because the three steps fail in
 * very different ways and the buyer needs to know which one they are in: a
 * failure while quoting has cost them nothing, and a failure while confirming
 * has already cost them the handle's price.
 */
export function useBuyUsername(withTokens = false) {
  const { t: _copy } = _useCopy();
  const qc = useQueryClient();
  const user = useUser() as any;
  const { refreshUser } = useAuthActions();
  const { chainId } = useWeb3Provider();
  const [stage, setStage] = useState<BuyStage>('idle');

  // The chain the wallet is actually on. Switching is a full re-auth on this
  // app, so the buyer pays on the chain they are already signed in for rather
  // than being bounced through sign-in mid-purchase.
  const activeChainId = Number(chainId) || ChainId.BASE_MAINNET;
  const canPayHere = PAYABLE_CHAIN_IDS.includes(activeChainId);
  const tokenAddress = DHB_ADDRESSESS[activeChainId];
  const tokenContract = useERC20Contract(canPayHere ? tokenAddress : undefined);

  const getQuote = useMutation<UsernameQuote, Error, string>({
    mutationFn: async (listingId) => {
      setStage('quoting');
      try {
        return await usernameMarketService.quote(listingId);
      } finally {
        setStage('idle');
      }
    },
  });

  const buy = useMutation({
    mutationFn: async (quote: UsernameQuote) => {
      if (!quote.quoteId || Date.parse(quote.expiresAt) < Date.now() + 30_000) {
        throw new Error(_copy("copy.afeb474eaf8c", { defaultValue: "Refresh the checkout price before paying." }));
      }
      if (withTokens) {
        setStage('paying');
        return buyWithTokens(`username:${quote.listingId}`, (key) =>
          usernameMarketService.buyWithTokens({ listingId: quote.listingId, quoteId: quote.quoteId, key }));
      }
      if (!canPayHere) {
        throw new Error(_copy("copy.613d346e145b", { defaultValue: "Switch to Base or BNB Chain in Settings to buy a handle." }));
      }
      if (!tokenContract) throw new Error(_copy("copy.652a874aec99", { defaultValue: "Your wallet is not ready yet. Try again in a moment." }));
      if (!quote.chains.some((c) => c.chainId === activeChainId)) {
        throw new Error(_copy("copy.d37ad7829165", { defaultValue: "Tokens cannot be sent on this network." }));
      }

      const amountWei = ethers.utils.parseUnits(String(quote.priceDhb), 18);

      // Fail before signing if the balance cannot cover it, the same preflight
      // the transfer sheet runs — an opaque on-chain revert is a bad payment UX.
      const shortfallMessage = _copy("copy.4607c2cf1754", { defaultValue: "You need {{value1}} tokens to buy this handle.", value1: quote.priceDhb.toLocaleString('en-US') });
      try {
        const signerAddr = await tokenContract.signer?.getAddress?.();
        const bal = await tokenContract.balanceOf(signerAddr);
        if (bal && bal.lt(amountWei)) {
          throw new Error(shortfallMessage);
        }
      } catch (err: any) {
        // Only a real shortfall stops the flow; an unreadable balance is advisory.
        if (String(err?.message || '') === shortfallMessage) throw err;
      }

      setStage('paying');
      const res = await writeContractAA(
        tokenContract,
        'transfer',
        [quote.sellerAddress, amountWei],
        { context: 'username-purchase' },
      );

      let txHash: string = res?.hash ?? '';
      if (!txHash) {
        try {
          const receipt = await res?.wait?.(1);
          txHash = receipt?.transactionHash ?? '';
        } catch {
          // Fall through — with no hash there is nothing to claim against.
        }
      }
      if (!txHash) throw new Error(_copy("copy.f819def8e607", { defaultValue: "The payment was not submitted." }));

      // Past this line the buyer has paid. Giving up would strand a real
      // transfer with no handle behind it, so the loop runs to the end and then
      // hands them the hash rather than swallowing it.
      setStage('confirming');
      for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt++) {
        try {
          const result = await usernameMarketService.claim({
            listingId: quote.listingId,
            quoteId: quote.quoteId,
            txHash,
            chainId: activeChainId,
          });
          if (!result.pending) return result;
        } catch (err: any) {
          // A refusal from the server is final — underpaid, wrong chain, sold
          // to somebody else. Only a missing receipt is worth waiting on.
          log.warn('claim attempt failed', err?.message);
          throw new Error(_copy("copy.7df7a5aaeb96", { defaultValue: "{{value1}} (transaction {{value2}})", value1: err?.message || _copy("copy.50c1bea5bfee", { defaultValue: "Could not confirm the payment" }), value2: txHash }));
        }
        await new Promise((resolve) => setTimeout(resolve, CLAIM_INTERVAL_MS));
      }

      throw new Error(
        _copy("copy.84e927fbd5fe", { defaultValue: "Your payment went through but the handle is still confirming. Reopen this listing in a minute to finish claiming it (transaction {{value1}}).", value1: txHash }),
      );
    },
    onSuccess: async (result) => {
      setStage('idle');
      if (result.pending) return;

      // A buyer who already had a handle keeps it; the new one is in the vault.
      const wearing = result.activeUsername ?? result.username;
      toastSuccess(
        wearing === result.username
          ? i18n.t('usernames.youAreNow', { handle: result.username })
          : i18n.t('usernames.boughtToVaultToast', { handle: result.username }),
      );

      // The handle may have changed (a buyer who had none), and the vault and
      // the offer that was just paid for certainly did. A stale offers list is
      // what left "Pay and claim" on screen after paying.
      await refreshUser().catch(() => {});
      qc.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
      qc.invalidateQueries({ queryKey: ['username-holdings'] });
      qc.invalidateQueries({ queryKey: ['username-offers-mine'] });
      qc.invalidateQueries({ queryKey: ['username-market-browse'] });
      qc.invalidateQueries({ queryKey: ['username-market-mine'] });
      qc.invalidateQueries({ queryKey: ['account'] });
      qc.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (err) => {
      setStage('idle');
      if (withTokens) qc.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
      const refused = tokenPayErrorKey(err);
      if (refused) toastError(null, i18n.t(refused));
      else toastError(err, _copy("copy.dc1d3da1f19d", { defaultValue: "Could not complete that purchase" }));
    },
  });

  const reset = useCallback(() => setStage('idle'), []);

  return {
    getQuote,
    buy,
    stage,
    reset,
    activeChainId,
    canPayHere,
    myAddress: String(user?.walletAddress || user?.address || '').toLowerCase(),
  };
}
