// Stream / access validation utilities
//
// Server-first approach (YouTube / Netflix pattern):
// - `isOwner` from API → owner always bypasses all locks
// - `isUnlocked` from API → source of truth for PPV unlock status
// - Lock-content uses the in-app Tokens (balance + staked) plus the cross-chain
//   aggregated balance (wallet + staked) locally, the same sum the server checks
// - After on-the-spot PPV payment, caller re-fetches and the hook auto-recomputes

import { isNftGateUnlocked, nftGateIdOf, useNftGateVersion } from "./nft-gate";
import { useMemo } from "react";
import { useUser, useProvider } from "../context/AuthContext";
import {
  supportedTokens,
  supportedTokensForLockContent,
  defaultChainId as DEFAULT_CHAIN_ID,
  defaultTokenSymbol as DEFAULT_TOKEN_SYMBOL,
  ChainId,
} from "../config/constants";
import type { User } from "../context/AuthContext";
import { streamInfoKeys } from "../config/constants";
import { isHoldGated, isSubscriberGated } from "./content-gate";
import { isDhbHoldingsGate, ownedDhbHoldings } from "./holdings-gate";
import { useAppTokens } from "../hooks/useAppTokens";
import { translateCopy as _translateCopy } from "../i18n/copy";

export interface UserBalanceEntry {
  chainId: number;
  tokenAddress: string; // lowercase expected
  walletBalance?: number;
  staked?: number;
}

export interface UserInfoLite {
  walletAddress?: string;
  address?: string;
  username?: string;
  balanceData?: UserBalanceEntry[];
  /** In-app Tokens held, balance plus staked. */
  appTokens?: number;
  unlocked?: any; // list of unlocked tokenIds (for PPV)
}

export interface SupportedToken {
  address: string; // lowercase
  symbol: string;
  chainId: number;
  decimals?: number;
}

export interface StreamStatus {
  isFree: boolean;
  isLockedWithLockContent: boolean;
  isLockedWithPPV: boolean;
  /** Gated on a subscription to the creator, not on holdings. */
  isLockedWithSubscription: boolean;
  errMsg: string;
}

export interface StreamInfoShape {
  isLockContent?: boolean;
  lockContentChainIds?: number | number[];
  lockContentTokenSymbol?: string;
  lockContentAmount?: string | number;
  lockContentContractAddress?: string;
  /** Holders of this NFT id (or lockContentAmount of its fractions) only. */
  lockContentNftTokenId?: string;
  isPayPerView?: boolean;
  payPerViewTokenSymbol?: string;
  payPerViewAmount?: string | number;
  // other fields ignored for now
}

export interface NFTMetadataLike {
  tokenId?: string | number;
  minter?: string;
  description?: string;
  views?: number;
  tips?: number;
  createdAt?: string | number | Date;
  streamInfo?: StreamInfoShape;
  videoUrl?: string; // direct URL for free streams
  hlsUrl?: string; // HLS master playlist key, public posts only
  /** Server-provided: true when the authenticated user is the content creator */
  isOwner?: boolean;
  /** Server-provided: true when the authenticated user has already unlocked PPV */
  isUnlocked?: boolean;
  [key: string]: any; // allow forward compatibility
}

// (Deprecated) Kept for backward compatibility types only. No longer used externally.
export interface GetStreamAccessParamsLegacy {
  nftMetadata: NFTMetadataLike | null | undefined;
  userInfo: UserInfoLite | null;
  chainId: number;
  supportedTokens: SupportedToken[];
  supportedTokensForLockContent: SupportedToken[];
  defaultChainId: number;
  defaultTokenSymbol: string;
}

export interface StreamAccessResult {
  streamStatus: StreamStatus | null;
  lockTokenWithLockContent: SupportedToken | null;
  ppvToken: SupportedToken | null;
  playableVideoUrl: string | null; // only if free
}

// Helper to derive maximum staked amount across balanceData entries
export const maxStacked = (balanceData: any): number => {
  return (
    balanceData?.reduce(
      (max: number, item: any) => Math.max(max, item?.staked || 0),
      0
    ) ?? 0
  );
};

/** Whether opening the post depends on how many Tokens the viewer holds. */
const isTokenHoldGate = (post: NFTMetadataLike | null | undefined): boolean => {
  const info = post?.streamInfo;
  return !!info && post?.isOwner !== true && isHoldGated(info.isLockContent, info.lockContentAmount) &&
    !nftGateIdOf(info) && isDhbHoldingsGate(
      info.lockContentTokenSymbol || DEFAULT_TOKEN_SYMBOL,
      info.lockContentContractAddress,
      toArray(info.lockContentChainIds ?? DEFAULT_CHAIN_ID),
    );
};

/** In-app Tokens held, balance plus staked. */
export const heldAppTokens = (account: { balance: string; staked?: string } | undefined): number =>
  account ? (Number(account.balance) || 0) + (Number(account.staked) || 0) : 0;

const toArray = <T>(v: T | T[] | undefined): T[] =>
  Array.isArray(v) ? v : v === undefined ? [] : [v];

export const computeStreamAccessInfo = (
  nftMetadata: NFTMetadataLike | null | undefined,
  userInfo: UserInfoLite | null,
  chainId: number
): StreamAccessResult => {
  // No metadata → nothing to resolve
  if (!nftMetadata)
    return {
      streamStatus: null,
      lockTokenWithLockContent: null,
      ppvToken: null,
      playableVideoUrl: null,
    };

  const streamStatus: StreamStatus = {
    isFree: true,
    isLockedWithLockContent: false,
    isLockedWithPPV: false,
    isLockedWithSubscription: false,
    errMsg: "",
  };
  let lockTokenWithLockContent: SupportedToken | null = null;
  let ppvToken: SupportedToken | null = null;
  const info = nftMetadata.streamInfo;

  if (nftMetadata.isOwner === true) {
    return {
      streamStatus,
      lockTokenWithLockContent: null,
      ppvToken: null,
      playableVideoUrl: nftMetadata.videoUrl || null,
    };
  }

  if (info && isHoldGated(info.isLockContent, info.lockContentAmount)) {
    streamStatus.isFree = false;

    if (nftGateIdOf(info)) {
      // Holders of one NFT: coin balances never count. Open once this device
      // has read the NFT balance on-chain (Verify & Unlock); the server checks
      // the same balance before it serves anything.
      streamStatus.isLockedWithLockContent = !isNftGateUnlocked(
        userInfo?.walletAddress || userInfo?.address,
        nftMetadata.tokenId,
      );
    } else if (!userInfo?.balanceData?.length && !userInfo?.appTokens) {
      // Not signed in / no balance data → locked
      streamStatus.isLockedWithLockContent = true;
    } else {
      const targetSymbol = info.lockContentTokenSymbol || DEFAULT_TOKEN_SYMBOL;
      const needed = Number(info.lockContentAmount || 0);
      const gateChains = toArray(info.lockContentChainIds ?? DEFAULT_CHAIN_ID);
      const isDhb = isDhbHoldingsGate(targetSymbol, info.lockContentContractAddress, gateChains);

      // Aggregate wallet + staked across ALL chains for the target token
      let totalBalance = isDhb ? ownedDhbHoldings(userInfo.balanceData) + (userInfo.appTokens || 0) : 0;
      userInfo.balanceData?.forEach((entry) => {
        if (isDhb || !gateChains.includes(entry.chainId)) return;
        const tokenItem = supportedTokensForLockContent.find(
          (t) =>
            t.address.toLowerCase() === entry.tokenAddress.toLowerCase() &&
            t.chainId === entry.chainId
        );
        if (!tokenItem || tokenItem.symbol !== targetSymbol) return;
        if (info.lockContentContractAddress &&
          info.lockContentContractAddress.toLowerCase() !== entry.tokenAddress.toLowerCase()) return;
        totalBalance += Number(entry.walletBalance) || 0;
      });

      streamStatus.isLockedWithLockContent = totalBalance < needed;
    }

    // Resolve lock token on the active chain for UI display
    lockTokenWithLockContent =
      supportedTokens.find(
        (t) =>
          t.chainId === chainId &&
          t.symbol === (info.lockContentTokenSymbol || DEFAULT_TOKEN_SYMBOL)
      ) || null;
  }

  if (info?.isPayPerView) {
    streamStatus.isFree = false;

    // Check local payment state: patchUser writes tokenId into user.unlocked after purchase
    const tokenId = nftMetadata.tokenId != null ? String(nftMetadata.tokenId) : null;
    const locallyUnlocked =
      tokenId != null &&
      Array.isArray(userInfo?.unlocked) &&
      userInfo.unlocked.some((id: any) => String(id) === tokenId);

    if (nftMetadata.isUnlocked === true || locallyUnlocked) {
      streamStatus.isLockedWithPPV = false;
    } else {
      streamStatus.isLockedWithPPV = true;
    }

    // Resolve PPV token for the payment UI
    ppvToken =
      supportedTokens.find(
        (t) =>
          t.chainId === chainId &&
          t.symbol === (info.payPerViewTokenSymbol || DEFAULT_TOKEN_SYMBOL)
      ) || null;
  }

  // The subscriber gate is decided entirely by the server: it stamps
  // alreadySubscribed on each of the post's plans for this viewer, so unlike
  // the holdings gate there is nothing local to weigh. Owners returned above.
  if (isSubscriberGated((nftMetadata as any).plansDetails, false)) {
    streamStatus.isFree = false;
    streamStatus.isLockedWithSubscription = true;
  }

  const isPlayable =
    !streamStatus.isLockedWithLockContent && !streamStatus.isLockedWithPPV &&
    !streamStatus.isLockedWithSubscription;
  const playableVideoUrl = isPlayable ? nftMetadata.videoUrl || null : null;

  return { streamStatus, lockTokenWithLockContent, ppvToken, playableVideoUrl };
};

// Hook wrapper — builds UserInfoLite from auth context, delegates to pure fn
export const useStreamAccessInfo = (
  nftMetadata: NFTMetadataLike | null | undefined
): StreamAccessResult => {
  const user = useUser();
  const { chainId } = useProvider();
  const nftGateVersion = useNftGateVersion();
  // Asked for only when the post in hand is locked on Tokens held; every card shares one answer.
  const { data: appTokenAccount } = useAppTokens(isTokenHoldGate(nftMetadata));
  const appTokens = heldAppTokens(appTokenAccount);
  return useMemo(() => {
    // Prefer server-provided balanceData (per-chain wallet + staked).
    // Fall back to local tokenBalances if server data is missing.
    const balanceData: UserBalanceEntry[] =
      user?.balanceData?.length
        ? user.balanceData.map((e) => ({
            chainId: e.chainId,
            tokenAddress: (e.tokenAddress || "").toLowerCase(),
            walletBalance: e.walletBalance || 0,
            staked: e.staked || 0,
          }))
        : supportedTokens.filter(t => t.chainId === (chainId || DEFAULT_CHAIN_ID)).map((t) => ({
            chainId: t.chainId,
            tokenAddress: t.address.toLowerCase(),
            walletBalance: (user as any)?.tokenBalances?.[t.symbol] || 0,
            staked: t.symbol === 'DHB' ? (user as any)?.stakedDHB || 0 : 0,
          }));

    const userInfo: UserInfoLite | null = user
      ? {
          walletAddress: user.walletAddress || user.address,
          address: user.address,
          username: (user as any)?.username,
          unlocked: (user as any)?.unlocked,
          balanceData,
          appTokens,
        }
      : null;
    const activeChainId = chainId || DEFAULT_CHAIN_ID;
    return computeStreamAccessInfo(nftMetadata, userInfo, activeChainId);
  // nftGateVersion: a Verify & Unlock on an NFT lock re-reads the gate.
  }, [nftMetadata, user, chainId, nftGateVersion, appTokens]);
};

// Backwards compatible export name (components now treat it as a hook)
export const getStreamAccessInfo = useStreamAccessInfo;

export const isOwner = (
  nftMetadata: NFTMetadataLike | null | undefined,
  account: string | undefined | null
) => {
  if (!nftMetadata?.minter || !account) return false;
  return nftMetadata.minter.toLowerCase() === account.toLowerCase();
};

export default {
  getStreamAccessInfo,
  useStreamAccessInfo,
  isOwner,
  maxStacked,
};

export const lockAmountMin = 0.001;
export const bountyAmountMin = 0.001;

export const getTotalBountyAmount = (
  streamInfo: Record<string, any>,
): number => {
  const amt = Number(streamInfo?.[streamInfoKeys.addBountyAmount] || 0) || 0;
  const viewers = Number(streamInfo?.[streamInfoKeys.addBountyFirstXViewers] || 0) || 0;
  const comments = Number(streamInfo?.[streamInfoKeys.addBountyFirstXComments] || 0) || 0;
  const likes = Number(streamInfo?.[streamInfoKeys.addBountyFirstXLikes] || 0) || 0;
  const follows = Number(streamInfo?.[streamInfoKeys.addBountyFirstXFollows] || 0) || 0;
  return amt * (viewers + comments + likes + follows);
};

/** The whole "<field> for <feature> is invalid!" sentence for each field a mint checks. */
const INVALID_MINT_FIELD: Record<"lock" | "ppv" | "bounty", Record<string, () => string>> = {
  lock: {
    Amount: () => _translateCopy("copy.c6dcf35092e7", { defaultValue: "Amount for lock content is invalid!" }),
    Network: () => _translateCopy("copy.dcfcfab9aa05", { defaultValue: "Network for lock content is invalid!" }),
    Token: () => _translateCopy("copy.963ad3568bb8", { defaultValue: "Token for lock content is invalid!" }),
  },
  ppv: {
    Amount: () => _translateCopy("copy.e22cf9374727", { defaultValue: "Amount for pay per view is invalid!" }),
    Network: () => _translateCopy("copy.e7acf4bc1b06", { defaultValue: "Network for pay per view is invalid!" }),
    Token: () => _translateCopy("copy.d4eb6fda8fe3", { defaultValue: "Token for pay per view is invalid!" }),
  },
  bounty: {
    Amount: () => _translateCopy("copy.50b673fa43b4", { defaultValue: "Amount for bounty is invalid!" }),
    Network: () => _translateCopy("copy.2e1a46a3919a", { defaultValue: "Network for bounty is invalid!" }),
    Token: () => _translateCopy("copy.e6bae7d28e51", { defaultValue: "Token for bounty is invalid!" }),
  },
};

export const isValidDataForMinting = (
  title: string,
  description: string,
  streamInfo: Record<string, string | number | boolean>,
  user: User | null,
  tokenBalances: any
) => {
  const t = String(title || "").trim();
  const d = String(description || "").trim();
  if (t.length < 3) return { isError: true, error: _translateCopy("copy.4d2d2ab0ce1c", { defaultValue: "Title is too short" }) };
  if (d.length < 3) return { isError: true, error: _translateCopy("copy.3988c2907917", { defaultValue: "Description is too short" }) };

  if (streamInfo[streamInfoKeys.isLockContent]) {
    let errorKey = "";
    const amount = Number(streamInfo[streamInfoKeys.lockContentAmount] || 0);
    if (!amount) errorKey = "Amount";
    if (!streamInfo[streamInfoKeys.lockContentChainIds]) errorKey = "Network";
    if (!streamInfo[streamInfoKeys.lockContentTokenSymbol]) errorKey = "Token";
    if (errorKey)
      return {
        isError: true,
        error: INVALID_MINT_FIELD.lock[errorKey](),
        errorKey: streamInfoKeys.lockContentAmount,
      };
    if (amount < lockAmountMin)
      return {
        isError: true,
        error: _translateCopy("copy.7b1032268e7d", { defaultValue: "Amount for lock content is too small!" }),
        errorKey: streamInfoKeys.lockContentAmount,
      };
  }

  if (streamInfo[streamInfoKeys.isPayPerView]) {
    let errorKey = "";
    const amount = Number(streamInfo[streamInfoKeys.payPerViewAmount] || 0);
    if (!amount) errorKey = "Amount";
    if (!streamInfo[streamInfoKeys.payPerViewChainIds]) errorKey = "Network";
    if (!streamInfo[streamInfoKeys.payPerViewTokenSymbol]) errorKey = "Token";
    if (errorKey)
      return {
        isError: true,
        error: INVALID_MINT_FIELD.ppv[errorKey](),
        errorKey: streamInfoKeys.payPerViewAmount,
      };
  }

  if (streamInfo[streamInfoKeys.isAddBounty]) {
    let errorKey = "";
    const amount = Number(streamInfo[streamInfoKeys.addBountyAmount] || 0);
    if (!amount) errorKey = "Amount";
    if (!streamInfo[streamInfoKeys.addBountyChainId]) errorKey = "Network";
    if (!streamInfo[streamInfoKeys.addBountyTokenSymbol]) errorKey = "Token";
    if (errorKey)
      return {
        isError: true,
        error: INVALID_MINT_FIELD.bounty[errorKey](),
        errorKey: streamInfoKeys.addBountyAmount,
      };

    const addBountyToken = supportedTokens.find(
      (e) =>
        e.symbol === streamInfo[streamInfoKeys.addBountyTokenSymbol] &&
        e.chainId === streamInfo[streamInfoKeys.addBountyChainId]
    );
    const addBountyTotalAmount = getTotalBountyAmount(streamInfo as any);
    if (!addBountyToken) {
      return {
        isError: true,
        error: _translateCopy("copy.a92e3fdb9b95", { defaultValue: "Token or Chain is not selected!" }),
        errorKey: streamInfoKeys.addBountyTokenSymbol,
      };
    }

    if (!addBountyTotalAmount || addBountyTotalAmount < bountyAmountMin) {
      return {
        isError: true,
        error: _translateCopy("copy.96f1ccf71438", { defaultValue: "You need to input correct bounty amount!" }),
        errorKey: addBountyToken.symbol,
      };
    }

    // Mobile tokenBalances may be by symbol; accept both address and symbol keys.
    const balanceByAddress = tokenBalances?.[addBountyToken.address] ?? undefined;
    const symbolKey = addBountyToken.symbol;
    const balanceBySymbol = (user as any)?.tokenBalances?.[symbolKey];
    const bountyTokenBalance = Number(balanceByAddress ?? balanceBySymbol ?? 0);
    if (bountyTokenBalance < addBountyTotalAmount) {
      return {
        isError: true,
        error: _translateCopy("copy.739990f19e2d", { defaultValue: "You need to have enough token balance to add bounty! Your balance is {{value1}} {{value2}}", value1: bountyTokenBalance, value2: addBountyToken.symbol }),
        errorKey: addBountyToken.symbol,
      };
    }
  }
  return { isError: false };
};

export const filteredStreamInfo = (info: Record<string, any> | null | undefined) => {
  const src = { ...(info || {}) } as Record<string, any>;
  const clean = (obj: Record<string, any>) => {
    Object.keys(obj).forEach((k) => {
      const v = obj[k];
      if (v === undefined || v === null || v === "") delete obj[k];
    });
  };
  if (!src[streamInfoKeys.isLockContent]) {
    delete src[streamInfoKeys.lockContentAmount];
    delete src[streamInfoKeys.lockContentTokenSymbol];
    delete src[streamInfoKeys.lockContentChainIds];
    delete src[streamInfoKeys.lockContentContractAddress];
  }
  if (!src[streamInfoKeys.isPayPerView]) {
    delete src[streamInfoKeys.payPerViewAmount];
    delete src[streamInfoKeys.payPerViewTokenSymbol];
    delete src[streamInfoKeys.payPerViewChainIds];
    delete src[streamInfoKeys.payPerViewContractAddress];
  }
  if (!src[streamInfoKeys.isAddBounty]) {
    delete src[streamInfoKeys.addBountyAmount];
    delete src[streamInfoKeys.addBountyTokenSymbol];
    delete src[streamInfoKeys.addBountyChainId];
    delete src[streamInfoKeys.addBountyFirstXViewers];
    delete src[streamInfoKeys.addBountyFirstXComments];
  }
  clean(src);
  return src;
};
