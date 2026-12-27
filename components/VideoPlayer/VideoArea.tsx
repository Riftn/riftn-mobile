import { TokenText } from "../common/TokenAmount";
import { ppvTokenLabel, tokenSlot } from '../../libs/token-label';
import { openWebPurchase } from "../common/WebPurchaseLink";
import { DIGITAL_PURCHASES_ENABLED, usePurchaseOfferVisible } from "../../config/storefront";
import { useAppTokensEnabled } from "../../hooks/useAppTokens";
import { isDhbSymbol } from "../../libs/dhb-symbols";
import React, { useMemo, useState, useCallback } from "react";
import { View, Text, ActivityIndicator, TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import VideoPlayerCore from "../VideoPlayerCore";
import type { LiveControl, LiveStart } from "../../libs/liveTimeshift";
import { toastInfo } from "../../libs";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useUser, useAuthState, useAuthActions, useProvider } from "../../context/AuthContext";
import PPVModal from "../PPV/PPVModal";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import { ChainId, supportedChainIds } from "../../config/constants";
import { isSolanaChain } from "../../config/solana.constants";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useTranslation } from "react-i18next";

export interface VideoAreaProps {
  isTranscoding: boolean;
  isLockedOrPPV: boolean;
  lockedFetchLoading: boolean;
  effectiveVideoUrl: string | null | undefined;
  accessInfo?: any;
  streamInfo?: any; // minimal streamInfo (lock/ppv amounts)
  minter?: string;
  tokenId: number | string | undefined;
  onProgress?: (positionMs: number, durationMs: number) => void;
  /** See VideoPlayerCore — the live viewer draws its own scrub line. */
  seekRef?: React.MutableRefObject<((ratio: number) => void) | null>;
  replayControls?: {
    visible: boolean;
    togglePlayRef: React.Ref<() => void>;
    onPlayStateChange: (playing: boolean) => void;
    onReady: (durationMs: number) => void;
  };
  /** A live's pause / play / move-back (see VideoPlayerCore). */
  liveControlRef?: React.MutableRefObject<LiveControl | null>;
  /** Where a live opens: paused and how far behind (see VideoPlayerCore). */
  liveStart?: LiveStart | null;
  /** See VideoPlayerCore. */
  onPlaybackTrouble?: () => void;
  isLive?: boolean;
  suppressLoadingFeedback?: boolean;
  /** See VideoPlayerCore. */
  poster?: string | null;
  /** That picture is on screen, or there is none to wait for. */
  onPosterShown?: () => void;
  onPPVSuccess?: () => void;
  /** When true, video fills the entire container instead of using 16:9 aspect ratio */
  fullscreen?: boolean;
  /** Suppress the player's built-in top controls when an external header already provides close/mute. */
  hideTopControls?: boolean;
  /** Controlled mute — see VideoPlayerCore. */
  muted?: boolean;
  pictureFit?: "cover" | "contain";
  /** The source's picture size, once known. */
  onVideoSize?: (size: { width: number; height: number }) => void;
}

const VideoArea: React.FC<VideoAreaProps> = ({
  isTranscoding,
  isLockedOrPPV,
  lockedFetchLoading,
  effectiveVideoUrl,
  accessInfo,
  streamInfo,
  minter,
  tokenId,
  onProgress,
  seekRef,
  replayControls,
  liveControlRef,
  liveStart,
  onPlaybackTrouble,
  isLive,
  suppressLoadingFeedback,
  poster,
  onPosterShown,
  onPPVSuccess,
  fullscreen,
  hideTopControls,
  muted,
  pictureFit,
  onVideoSize,
}) => {
  const showPurchaseOffer = usePurchaseOfferVisible();
  const { t } = useTranslation();
  const normalizedUrl: string | null =
    effectiveVideoUrl === undefined ? null : effectiveVideoUrl;
  const user = useUser();
  const { isSignedIn } = useAuthState();
  const { requireAuth, refreshUser } = useAuthActions();
  // Verify & Unlock: the gate is read from the user's balances, so a refresh
  // re-opens it when the viewer now holds enough.
  const [verifying, setVerifying] = useState(false);
  const verifyHoldings = useCallback(() => {
    if (!isSignedIn) {
      requireAuth(() => {});
      return;
    }
    setVerifying(true);
    Promise.resolve(refreshUser())
      .catch(() => {})
      .finally(() => setVerifying(false));
  }, [isSignedIn, requireAuth, refreshUser]);
  const { chainId } = useProvider();
  const navigation = useNavigation<any>();
  const { showUserProfile } = useUserProfileSheet();
  const userDhbBalance: number =
    (user?.tokenBalances?.DHB as number) || (user?.stakedDHB as number) || 0;
  const isFree = accessInfo?.streamStatus?.isFree === true;
  const minterAddress: string | undefined = useMemo(
    () =>
      minter ||
      accessInfo?.nft?.minter ||
      accessInfo?.minter ||
      accessInfo?.creator ||
      undefined,
    [minter, accessInfo]
  );
  const ppvAmount = streamInfo?.payPerViewAmount;
  const ppvSymbol = streamInfo?.payPerViewTokenSymbol;
  const [ppvOpen, setPpvOpen] = useState(false);
  const ppvChainIdsRaw: any = (streamInfo as any)?.payPerViewChainIds;
  const ppvChainIds: number[] = Array.isArray(ppvChainIdsRaw)
    ? (ppvChainIdsRaw as number[])
    : ppvChainIdsRaw != null
    ? [Number(ppvChainIdsRaw)]
    : [];
  // Solana PPV (#41) pays in SOL/SPL — no EVM chain switch needed.
  const isSolanaPpv = isSolanaChain(ppvChainIds[0]);
  const hasSupportedPPVChain = ppvChainIds.length === 0 || isSolanaPpv
    ? true
    : ppvChainIds.some((id) => supportedChainIds.includes(Number(id)));
  // Posts priced in our Tokens are paid from the in-app balance while Tokens
  // are on: no chain, wallet network or App Store purchase gate applies.
  const appTokensOn = useAppTokensEnabled();
  const ppvSymbolRaw = (streamInfo as any)?.payPerViewTokenSymbol as string | undefined;
  const ppvPaysInTokens = appTokensOn && !isSolanaPpv && (!ppvSymbolRaw || isDhbSymbol(ppvSymbolRaw));
  const isWrongChainForPPV = Boolean(
    !ppvPaysInTokens && !isSolanaPpv && isLockedOrPPV && ppvChainIds.length > 0 && chainId != null && !ppvChainIds.includes(Number(chainId))
  );

  const requiredChainLabel = useMemo(() => {
    if (!ppvChainIds.length) return "";
    const toLabel = (id: number) =>
      id === ChainId.BASE_MAINNET ? "Base" : id === ChainId.BSC_MAINNET ? "BSC" : t("copy.f68ce866a5b4", { defaultValue: "Chain {{value1}}", value1: id });
    return ppvChainIds.map(toLabel).reduce((list, label) => t("copy.2e95cd47e935", { defaultValue: "{{value1}} or {{value2}}", value1: list, value2: label }));
  }, [ppvChainIds, t]);

  // The active-chain switch lives on the Assets tab; Settings otherwise opens
  // on Profile.
  const goToSettings = useCallback(() => {
    navigation.navigate(ScreenNames.AccountSettings, { initialTab: "assets" });
  }, [navigation]);

  // openInApp centralized in libs/links.utils

  const handleSignIn = () => {
    requireAuth(() => {}); // triggers modal; no immediate action
  };

  const handleTopUp = (_neededAmt: any, _neededSymbol: string) => {
    navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" });
  };

  const handleUnlockPPV = (_ppvAmt: any, _ppvSymbol: string) => {
    console.log({
      _ppvAmt,
      _ppvSymbol,
      minterAddress,
      tokenId,
      ppvAmount,
      ppvSymbol,
    });
    requireAuth(() => setPpvOpen(true));
  };

  // Gate panels (sign in / PPV / locked / loading) fill the viewer when it is
  // fullscreen. As a fixed 16:9 box they sat jammed under the header with the
  // rest of the screen empty. Only their buttons take a tap: a swipe beside
  // them still goes to the next live.
  const gatePlainClass = fullscreen
    ? "flex-1 dark-surface bg-black items-center justify-center"
    : "w-full aspect-video dark-surface bg-black items-center justify-center";
  const gateClass = `${gatePlainClass} px-6`;

  // Transcoding state
  if (isTranscoding) {
    return (
      <View pointerEvents="box-none" className={gatePlainClass}>
        <Ionicons name="videocam" size={48} color="#8B8D90" />
        <Text className="text-theme-neutrals-300 mt-2 text-sm">
          {t("player.transcoding")}
        </Text>
      </View>
    );
  }

  // Live streams require sign in even if free
  if (isLive && !isSignedIn) {
    return (
      <View pointerEvents="box-none" className={gateClass}>
        <Ionicons name="log-in" size={46} color="#8B8D90" />
        <Text
          className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5"
          numberOfLines={3}
        >
          {t("player.signInToViewLive")}
        </Text>
        <TouchableOpacity
          onPress={handleSignIn}
          className="mt-4 min-h-[44px] items-center justify-center bg-white/10 border border-white/20 rounded-[10px] px-5"
          activeOpacity={0.85}
        >
          <Text className="text-white text-sm font-semibold">
            {t("common.signIn")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!isFree && !isSignedIn) {
    return (
      <View pointerEvents="box-none" className={gateClass}>
        <Ionicons name="log-in" size={46} color="#8B8D90" />
        <Text
          className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5"
          numberOfLines={3}
        >
          {t("player.signInToUnlock")}
        </Text>
        <TouchableOpacity
          onPress={handleSignIn}
          className="mt-4 min-h-[44px] items-center justify-center bg-white/10 border border-white/20 rounded-[10px] px-5"
          activeOpacity={0.85}
        >
          <Text className="text-white text-sm font-semibold">
            {t("common.signIn")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  // While awaiting locked NFT/access resolution
  if (isLockedOrPPV && lockedFetchLoading) {
    return (
      <View pointerEvents="box-none" className={gatePlainClass}>
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  // Post-fetch locked logic
  const status = accessInfo?.streamStatus || {};
  const isLockedWithLockContent = !!status?.isLockedWithLockContent;
  const isLockedWithPPV = !!status?.isLockedWithPPV;
  const isLockedWithSubscription = !!status?.isLockedWithSubscription;
  const missingPlayable = isLockedOrPPV && !normalizedUrl;

  if (missingPlayable) {
    // The App Store build offers no way through a holdings or PPV gate
    // (config/storefront, guideline 3.1.1), so it only says the post is locked.
    if (!DIGITAL_PURCHASES_ENABLED && (isLockedWithLockContent || (isLockedWithPPV && !ppvPaysInTokens))) {
      return (
        <View pointerEvents="box-none" className={gateClass}>
          <Ionicons name="lock-closed" size={46} color="#8B8D90" />
          <Text className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5" numberOfLines={3}>
            {t("storefront.unavailable")}
          </Text>
        </View>
      );
    }
    if (isLockedWithLockContent) {
      const neededAmt = streamInfo?.lockContentAmount ?? "—";
      const neededSymbol = streamInfo?.lockContentTokenSymbol || "";
      return (
        <View pointerEvents="box-none" className={gateClass}>
          <Ionicons name="lock-closed" size={46} color="#8B8D90" />
          <Text
            className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5"
            numberOfLines={3}
          >
            <TokenText text={t("player.holdAtLeast", { amount: formatCompactNumber(neededAmt), symbol: tokenSlot(neededSymbol) })} />
          </Text>
          <Text className="text-theme-neutrals-400 mt-2 text-[11px]">
            {t("player.yourDhbBalance", { amount: formatCompactNumber(userDhbBalance) })}
          </Text>
          <TouchableOpacity
            onPress={verifying ? undefined : verifyHoldings}
            className="mt-4 min-h-[44px] bg-white/15 border border-white/25 rounded-[10px] px-5 flex-row items-center"
            style={{ gap: 6, opacity: verifying ? 0.6 : 1 }}
            activeOpacity={0.85}
          >
            {verifying && <ActivityIndicator size="small" color="#fff" />}
            <Text className="text-white text-sm font-semibold">
              {verifying
                ? t("copy.48201f5584e2", { defaultValue: "Checking your balance…" })
                : t("copy.ff701a069af2", { defaultValue: "Verify & unlock" })}
            </Text>
          </TouchableOpacity>
          {showPurchaseOffer && (
          <TouchableOpacity
            onPress={() => (DIGITAL_PURCHASES_ENABLED ? handleTopUp(neededAmt, neededSymbol) : openWebPurchase("/app/buy"))}
            className="mt-2 min-h-[44px] items-center justify-center bg-white/10 border border-white/20 rounded-[10px] px-5"
            activeOpacity={0.85}
          >
            <Text className="text-white text-sm font-semibold">
              {t("dpay.topUp")}
            </Text>
          </TouchableOpacity>
          )}
        </View>
      );
    }
    if (isLockedWithPPV) {
      const ppvAmt = streamInfo?.payPerViewAmount ?? "—";
      const ppvSymbol = streamInfo?.payPerViewTokenSymbol || "";
      // If the PPV network(s) are not supported by this app, inform the user and block unlock
      if (!ppvPaysInTokens && ppvChainIds.length > 0 && !hasSupportedPPVChain) {
        return (
          <View pointerEvents="box-none" className={gateClass}>
            <Ionicons name="warning" size={46} color="#8B8D90" />
            <Text
              className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5"
              numberOfLines={3}
            >
              {t("player.networkUnavailable")}
            </Text>
            <Text className="text-theme-neutrals-400 mt-2 text-center text-xs leading-5" numberOfLines={3}>
              {t("player.ppvUnsupportedNetwork")}
            </Text>
          </View>
        );
      }
      if (isWrongChainForPPV) {
        return (
          <View pointerEvents="box-none" className={gateClass}>
            <Ionicons name="swap-horizontal" size={46} color="#8B8D90" />
            <Text
              className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5"
              numberOfLines={3}
            >
              {t("player.wrongNetwork")}
            </Text>
            <Text className="text-theme-neutrals-400 mt-2 text-center text-xs leading-5" numberOfLines={3}>
              {requiredChainLabel ? t("player.ppvRequiresChain", { chain: requiredChainLabel }) : t("player.ppvRequiresOtherChain")}
            </Text>
            <TouchableOpacity
              onPress={goToSettings}
              className="mt-4 min-h-[44px] items-center justify-center bg-white/10 border border-white/20 rounded-[10px] px-5"
              activeOpacity={0.85}
            >
              <Text className="text-white text-sm font-semibold">{t("player.openSettings")}</Text>
            </TouchableOpacity>
          </View>
        );
      }
      return (
        <View pointerEvents="box-none" className={gateClass}>
          <Ionicons name="pricetag" size={46} color="#8B8D90" />
          <Text
            className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5"
            numberOfLines={3}
          >
            <TokenText text={t("player.unlockPpvWith", { amount: formatCompactNumber(ppvAmt), symbol: tokenSlot(ppvSymbol) })} />
          </Text>
          <PPVModal
            open={ppvOpen}
            onOpenChange={setPpvOpen}
            tokenId={Number(tokenId)}
            toAddress={minterAddress as string}
            amount={ppvAmount as any}
            tokenSymbol={ppvSymbol as string}
            paymentChainId={ppvChainIds[0]}
            trigger={
              <TouchableOpacity
                onPress={() => handleUnlockPPV(ppvAmt, ppvSymbol)}
                className="mt-4 flex-row items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-5 py-2"
                activeOpacity={0.85}
              >
                <Ionicons name="pricetag-outline" size={16} color="#fff" />
                <Text className="text-white text-sm font-semibold">
                  {t("walletSetup.unlock")}
                </Text>
              </TouchableOpacity>
            }
            onSuccess={() => {
              setPpvOpen(false);
              onPPVSuccess?.();
            }}
          />
        </View>
      );
    }
    // Subscribers only. Unlike the two gates above there is nothing to pay
    // here — only the creator can grant it — so this says who to subscribe to
    // and sends them to the profile that sells the plans.
    if (isLockedWithSubscription) {
      return (
        <View pointerEvents="box-none" className={gateClass}>
          <Ionicons name="star" size={46} color="#8B8D90" />
          <Text
            className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5"
            numberOfLines={3}
          >
            {t("feedCard.subscribersOnly")}
          </Text>
          {minterAddress ? (
            <TouchableOpacity
              onPress={() => showUserProfile(minterAddress, { source: 'subscriber-gate' })}
              className="mt-4 min-h-[44px] items-center justify-center bg-white/10 border border-white/20 rounded-[10px] px-5"
              activeOpacity={0.85}
            >
              <Text className="text-white text-sm font-semibold">{t("player.viewPlans")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      );
    }
    return (
      <View pointerEvents="box-none" className={gateClass}>
        <Ionicons name="alert-circle" size={46} color="#8B8D90" />
        <Text
          className="text-theme-neutrals-200 mt-3 text-center text-sm leading-5"
          numberOfLines={3}
        >
          {t("player.resolveFailed")}
        </Text>
      </View>
    );
  }

  const containerClass = fullscreen
    ? "flex-1 dark-surface bg-black"
    : "w-full aspect-video dark-surface bg-black";

  return (
  <View className={containerClass} pointerEvents="auto">
      <VideoPlayerCore
        sourceUrl={normalizedUrl}
        // A live opened from a pause waits on its paused frame.
        autoplay={!(isLive && liveStart?.paused)}
        liveMode={!!isLive}
        suppressLoadingFeedback={suppressLoadingFeedback}
        poster={poster}
        onPosterShown={onPosterShown}
        hideTopControls={hideTopControls}
        hideControls={!!replayControls || (fullscreen && !!isLive)}
        externalControlsVisible={replayControls?.visible}
        togglePlayRef={replayControls?.togglePlayRef}
        onPlayStateChange={replayControls?.onPlayStateChange}
        onReady={replayControls?.onReady}
        fillContainer={fullscreen}
        muted={muted}
        pictureFit={pictureFit}
        onVideoSize={onVideoSize}
        tokenId={isLive ? undefined : tokenId}
        creator={isLive ? undefined : minterAddress}
        onProgress={onProgress}
        seekRef={seekRef}
        liveControlRef={liveControlRef}
        liveStart={liveStart}
        onPlaybackTrouble={onPlaybackTrouble}
      />
    </View>
  );
};

export default VideoArea;
