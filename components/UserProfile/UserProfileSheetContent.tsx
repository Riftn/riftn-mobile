import { RIFT_TIP_PURCHASES_AVAILABLE } from "../../hooks/useRiftTipCredits";
import { likesReceivedOf } from "../Profile/useProfileDislikesCount";
import { openWebPurchase } from "../common/WebPurchaseLink";
import type { useProfileCollapse } from '../Profile/useProfileCollapse';
import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, Text, TouchableOpacity, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED, usePurchaseOfferVisible } from "../../config/storefront";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import UserProfileSkeleton from "./UserProfileSkeleton";
import type { ProfileIdentitySeed } from "../../hooks/useUserProfileData";
import UserProfileHeader from "./UserProfileHeader";
import { ProfileSongProvider } from "../Profile/ProfileSongRow";
import { ProfileMuteRow } from "./ProfileMuteRow";
import { BioTagRemoveRow } from "./BioTagRemoveRow";
import PinnedCommunities from "../Communities/PinnedCommunities";
import UserProfileBottomContentTabs from "./UserProfileBottomContentTabs";
import { ProfilePostBgArtContext, ProfilePostBgContext, useResolvedPostBg } from "../Profile/PostBackground";
import { ProfileArticleTileContext, useResolvedArticleTile } from "../Profile/ArticleTile";
import GlassModal from "../ui/GlassModal";
import GlassTipSheet from "../Tip/GlassTipSheet";
import ConfirmBlockModal from "../common/ConfirmBlockModal";
import WhenOpened from "../ui/WhenOpened";
import ReportModal from "../common/ReportModal";
import LendBadgeSheet from "./LendBadgeSheet";
import type { ProfileAsk } from "./useProfileChat";
import ProfileAskAiRows, { AskAiMenuRow } from "./ProfileAskAiRows";
import Icon from "../ui/Icon";
import { copyToClipboard } from "../../libs";
import ShareToDmSheet from "../DM/ShareToDmSheet";
import { getProfileBadgeStyle, PINNED_BADGE_SIZE } from "../../libs/misc";
import BadgeArtwork from "../common/BadgeArtwork";
import StreamerBadge from "../Live/StreamerBadge";
import { useMutualFollowers } from "../../hooks/useMutualFollowers";
import { ShareLinks } from "../../navigation/linking.config";
import { withShareRef } from "../../libs/shareRef";
import { useCreatorPlans } from "../../hooks/useCreatorPlans";
import type { UserProfileLoadError } from "../../hooks/useUserProfileData";
import UsernameReserve from "./UsernameReserve";
import { apiClient } from "../../libs/api.client";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { isReservedUsername } from "../../libs/reserved-usernames";
import { getDefaultProfileTab } from "../../libs/profile-default-tab";
import { getProfileViewDefault } from "../../libs/profileViewMode";
import { dislikesArePublic } from '../../libs/disliked-posts-store';
import { likesArePublic, repliesArePublic } from '../../libs/profile-privacy';
import { booksRowShown } from '../../libs/profile-cards';
import { collectedIsPublic } from '../../hooks/useCollectedNfts';

const FallbackAvatar = require("../../assets/default-avatar.png");

interface UserProfileSheetContentProps {
  collapse?: ReturnType<typeof useProfileCollapse>;
  loading: boolean;
  data: any;
  /** What the tapped card showed, drawn by the skeleton until data arrives. */
  identitySeed?: ProfileIdentitySeed | null;
  profileData: any;
  isFollowing: boolean;
  isFollowRequestPending?: boolean;
  followsYou?: boolean;
  followLoading: boolean;
  isPrivate?: boolean;
  canViewContent?: boolean;
  isOwnProfile?: boolean;
  avatarUrl: string;
  /** Untouched original avatar, for Copy on the hold menu. */
  avatarFullUrl?: string;
  coverUrl: string;
  defaultBanner: any;
  stats: any[];
  scrollEnabled: boolean;
  isFullScreen: boolean;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  registerScrollToTop: (handler: (() => void) | null) => void;
  onFollow: () => void;
  onOpenUnfollow: () => void;
  onMessage: () => void;
  onShare: () => void;
  onOpenImage: (type: "avatar" | "cover") => void;
  onClose: () => void;
  /** Back in the pinned bar. Falls back to onClose. */
  onBack?: () => void;
  onStatPress?: (key: string) => void;
  onEditProfile?: () => void;
  youBlocked?: boolean;
  blockedYou?: boolean;
  isBlocked?: boolean;
  blockLoading?: boolean;
  onBlock?: () => void;
  onUnblock?: () => void;
  onRemoveFollower?: () => void;
  /** Why the profile could not be loaded, when it could not. */
  error?: UserProfileLoadError | null;
  onRetry?: () => void;
  /** The handle that was looked up, so a free name can be offered. */
  lookupName?: string | null;
  /** Ask AI rows in the ⋮ menu: closes the profile and sends this to the Assistant. */
  onAskAi?: (prompt: ProfileAsk) => void;
}

const UserProfileSheetContent: React.FC<UserProfileSheetContentProps> = ({
  collapse,
  loading,
  data,
  identitySeed,
  profileData,
  isFollowing,
  isFollowRequestPending,
  followsYou,
  followLoading,
  isPrivate,
  canViewContent,
  isOwnProfile = false,
  avatarUrl,
  avatarFullUrl,
  coverUrl,
  defaultBanner,
  stats,
  scrollEnabled,
  isFullScreen,
  onScroll,
  registerScrollToTop,
  onFollow,
  onOpenUnfollow,
  onMessage,
  onShare,
  onOpenImage,
  onClose,
  onBack = onClose,
  onStatPress,
  onEditProfile,
  youBlocked = false,
  blockedYou = false,
  isBlocked = false,
  blockLoading = false,
  onBlock,
  onUnblock,
  onRemoveFollower,
  error = null,
  onRetry,
  lookupName,
  onAskAi,
}) => {
  const showPurchaseOffer = usePurchaseOfferVisible();
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const viewer = useUser();
  const { requireAuth } = useAuthActions();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showLendBadge, setShowLendBadge] = useState(false);
  const [menuAskAi, setMenuAskAi] = useState(false);
  useEffect(() => { if (!showProfileMenu) setMenuAskAi(false); }, [showProfileMenu]);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [showReportUser, setShowReportUser] = useState(false);
  const [showRemoveFollowerConfirm, setShowRemoveFollowerConfirm] = useState(false);
  const [showTip, setShowTip] = useState(false);

  const profileAddress =
    profileData?.walletAddress || profileData?.address || data?.address || data?.walletAddress || "";
  // The owner's text-post backdrop (customs.postBg), on their text tiles.
  const postBg = useResolvedPostBg(profileAddress, (data as any)?.customs);
  const articleTile = useResolvedArticleTile(profileAddress, (data as any)?.customs);

  const paymentsHidden = data?.hideBadgeAndBalance === true && !isOwnProfile;

  // Plans drive the header Subscribe CTA. Reading them here (not inside the
  // tabs, which only fetch on the Subs tab being opened) is what lets the
  // button exist before anyone has gone looking for it.
  const { hasPinnedPlans: hasPlans, isLoading: plansLoading } = useCreatorPlans(
    !isOwnProfile && profileData?.address ? profileData.address : undefined,
  );

  // The Subs tab lives inside UserProfileBottomContentTabs; the header lives
  // here. One-shot request, cleared once the child has switched.
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const handleSubscribePress = useCallback(() => setPendingTab("subscribers"), []);
  const handlePendingTabConsumed = useCallback(() => setPendingTab(null), []);

  const { mutuals, totalCount: mutualsTotal } = useMutualFollowers({
    profileAddress: profileData?.address,
    enabled: !isOwnProfile && !!profileData?.address,
  });

  const handleOpenMenu = useCallback(() => {
    setShowProfileMenu(true);
  }, []);

  const pendingMenuAction = useRef<(() => void) | null>(null);
  const menuActionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (menuActionTimer.current) clearTimeout(menuActionTimer.current);
    pendingMenuAction.current = null;
  }, []);
  const runPendingMenuAction = useCallback(() => {
    const action = pendingMenuAction.current;
    pendingMenuAction.current = null;
    action?.();
  }, []);
  const closeMenuThen = useCallback((action: () => void) => {
    pendingMenuAction.current = action;
    setShowProfileMenu(false);
    if (Platform.OS !== "ios") {
      menuActionTimer.current = setTimeout(runPendingMenuAction, 200);
    }
  }, [runPendingMenuAction]);

  const handleBlockPress = useCallback(() => {
    closeMenuThen(() => setShowBlockConfirm(true));
  }, [closeMenuThen]);

  const handleReportPress = useCallback(() => {
    closeMenuThen(() => setShowReportUser(true));
  }, [closeMenuThen]);

  const handleRemoveFollowerPress = useCallback(() => {
    closeMenuThen(() => setShowRemoveFollowerConfirm(true));
  }, [closeMenuThen]);

  const handleConfirmRemoveFollower = useCallback(() => {
    onRemoveFollower?.();
    setShowRemoveFollowerConfirm(false);
  }, [onRemoveFollower]);

  const handleConfirmBlock = useCallback(() => {
    if (youBlocked) {
      onUnblock?.();
    } else {
      onBlock?.();
    }
    setShowBlockConfirm(false);
  }, [youBlocked, onBlock, onUnblock]);

  const handleMenuMessage = useCallback(() => {
    closeMenuThen(onMessage);
  }, [closeMenuThen, onMessage]);

  const handleMenuTip = useCallback(() => {
    if (paymentsHidden) return;
    closeMenuThen(() => requireAuth(() => setShowTip(true)));
  }, [closeMenuThen, paymentsHidden, requireAuth]);

  const handleAskAi = useCallback((prompt: ProfileAsk) => {
    if (!onAskAi) return;
    closeMenuThen(() => onAskAi(prompt));
  }, [closeMenuThen, onAskAi]);

  const handleMenuLendBadge = useCallback(() => {
    closeMenuThen(() => setShowLendBadge(true));
  }, [closeMenuThen]);

  const [shareDmOpen, setShareDmOpen] = useState(false);
  const shareSlug = profileData?.username || profileData?.address;
  const shareFromProfile = useCallback(() => {
    if (!shareSlug) return;
    if (viewer) setShareDmOpen(true);
    else onShare();
  }, [shareSlug, viewer, onShare]);
  const handleMenuShare = useCallback(() => closeMenuThen(shareFromProfile), [closeMenuThen, shareFromProfile]);

  const handleMenuCopyUrl = useCallback(() => {
    const slug = profileData?.username || profileData?.address;
    if (!slug) return;
    copyToClipboard(withShareRef(ShareLinks.profile(slug)));
    setShowProfileMenu(false);
  }, [profileData]);

  // dehub.io/<handle>.rss, served by the web worker. A private account has
  // none, so the row is not offered there.
  const handleMenuCopyRssFeed = useCallback(() => {
    const slug = profileData?.username || profileData?.address;
    if (!slug) return;
    copyToClipboard(`https://riftn.com/${encodeURIComponent(slug)}.rss`);
    setShowProfileMenu(false);
  }, [profileData]);

  const ProfileHeader = useMemo(() => {
    if (!profileData) return null;
    const rawDmSettings = (data as any)?.dmSettings ?? (data as any)?.dmSetting;
    const dmSettings = Array.isArray(rawDmSettings) ? rawDmSettings[0] : rawDmSettings;
    const messagesDisabled = dmSettings?.disables?.some((value: unknown) => {
      const status = String(value).toUpperCase();
      return status === "ALL" || status === "NEW_DM";
    });
    
    return (
      <View>
        <PinnedCommunities
          walletAddress={profileData.address || ""}
          isOwnProfile={!!isOwnProfile}
          onNavigate={onClose}
          renderHeader={(community) => <UserProfileHeader
          featuredCommunity={community}
          onIdentityBottom={collapse?.onIdentityBottom}
          onActionsBottom={collapse?.onActionsBottom}
          avatarUrl={avatarUrl}
          avatarFullUrl={avatarFullUrl}
          coverUrl={coverUrl}
          displayName={profileData.displayName}
          badge={profileData.badge}
          badgeImage={profileData.badgeImage}
        address={profileData.address}
          shortAddr={profileData.shortAddr}
          username={profileData.username}
          ensName={profileData.ensName}
          hasUsername={profileData.hasUsername}
          joinedDate={profileData.joinedDate}
          followsYou={followsYou}
          isPrivate={isPrivate}
          bio={data?.aboutMe}
          profileFields={(data as any)?.profileFields}
          experience={(data as any)?.experience}
          publicTimeZone={data?.customs?.publicTimeZone}
          customs={data?.customs as Record<string, unknown> | undefined}
          bioLanguage={(data as any)?.detectedLanguage}
          isFollowing={isFollowing}
          isFollowRequestPending={isFollowRequestPending}
          followLoading={followLoading}
          disableActions={profileData.disableActions}
          isOwnProfile={isOwnProfile}
          isBlocked={isBlocked}
          onFollow={onFollow}
          onOpenUnfollow={onOpenUnfollow}
          onOpenImage={onOpenImage}
          onShare={shareFromProfile}
          onMessage={isOwnProfile || messagesDisabled ? undefined : onMessage}
          onOpenOptions={isOwnProfile ? undefined : handleOpenMenu}
          onEditProfile={onEditProfile}
          stats={stats}
          onStatPress={onStatPress}
          FallbackAvatar={FallbackAvatar}
          FallbackBanner={defaultBanner}
          socials={data}
          mutuals={mutuals}
          mutualsTotal={mutualsTotal}
          hasPlans={showPurchaseOffer && hasPlans}
          plansLoading={showPurchaseOffer && plansLoading}
          onSubscribe={DIGITAL_PURCHASES_ENABLED
            ? handleSubscribePress
            : () => { openWebPurchase(`/${profileData?.username || profileData?.address || ""}`); }}
        />}
        />
        <View className="px-5 mt-2">
          {!isOwnProfile && youBlocked && (
            <View className="mt-3 bg-white/15 border border-white/20 rounded-xl px-4 py-3 flex-row items-center">
              <Ionicons name="ban-outline" size={18} color="#F4F4F5" />
              <View className="flex-1 ml-3">
                <Text className="text-white/80 text-sm font-medium">{t("profileOptions.youBlocked")}</Text>
                <Text className="text-white/80 text-xs mt-0.5">{t("profileOptions.youBlockedHint")}</Text>
              </View>
              <TouchableOpacity
                onPress={onUnblock}
                disabled={blockLoading}
                activeOpacity={0.8}
                className="bg-white/20 px-3 py-1.5 rounded-xl"
              >
                <Text className="text-white/80 text-xs font-semibold">
                  {blockLoading ? "..." : t("profileOptions.unblock")}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          {!isOwnProfile && blockedYou && !youBlocked && (
            <View className="mt-3 bg-theme-neutrals-800/50 border border-theme-neutrals-700 rounded-xl px-4 py-3 flex-row items-center">
              <Ionicons name="information-circle-outline" size={18} color="#9CA3AF" />
              <View className="flex-1 ml-3">
                <Text className="text-gray-400 text-sm font-medium">{t("profileOptions.blockedByThem")}</Text>
                <Text className="text-gray-500 text-xs mt-0.5">{t("profileOptions.blockedByThemHint")}</Text>
              </View>
            </View>
          )}
        </View>
      </View>
    );
  }, [
    collapse?.onIdentityBottom,
    collapse?.onActionsBottom,
    profileData,
    avatarUrl,
    coverUrl,
    defaultBanner,
    data,
    stats,
    isFollowing,
    isFollowRequestPending,
    followsYou,
    followLoading,
    isOwnProfile,
    onOpenImage,
    shareFromProfile,
    onMessage,
    handleOpenMenu,
    onFollow,
    onOpenUnfollow,
    onStatPress,
    youBlocked,
    blockedYou,
    isBlocked,
    blockLoading,
    onUnblock,
    isPrivate,
    canViewContent,
    mutuals,
    mutualsTotal,
    hasPlans,
    plansLoading,
    handleSubscribePress,
  ]);

  // Who the pinned bar shows. Kept between renders so the memoised tabs below
  // (every kept tab's list and header) are not redrawn when only a menu or a
  // sheet on this page opens or closes.
  const hideBadge = !!data?.hideBadgeAndBalance;
  const pinnedIdentity = useMemo(() => {
    if (!profileData) return undefined;
    return {
      showIdentity: !isOwnProfile,
      badges: <>
        {profileData.badge && profileData.badgeImage && !hideBadge && <BadgeArtwork source={profileData.badgeImage} style={getProfileBadgeStyle(profileData.badgeImage, PINNED_BADGE_SIZE, 17)} />}
        <StreamerBadge address={profileData.address} size={PINNED_BADGE_SIZE} />
      </>,
      name: profileData.displayName,
      handle: profileData.username,
      avatarUrl,
      showFollow: !isOwnProfile && !isBlocked,
      isFollowing,
      isPending: isFollowRequestPending,
      followLoading,
      disableFollow: profileData.disableActions,
      onFollow,
      onOpenUnfollow,
    };
  }, [profileData, hideBadge, isOwnProfile, avatarUrl, isBlocked, isFollowing, isFollowRequestPending, followLoading, onFollow, onOpenUnfollow]);

  // Without this a failed or empty lookup left the skeleton up for good.
  // A free name opened by somebody signed out: offer "Reserve now".
  const reserveName = (lookupName || "").trim().replace(/^@+/, "");
  if (
    !data &&
    error === "notFound" &&
    !viewer &&
    /^[a-z0-9_-]{1,30}$/i.test(reserveName) &&
    !/^0x[a-f0-9]{40}$/i.test(reserveName) &&
    !isReservedUsername(reserveName)
  ) {
    return (
      <MissingProfileGate username={reserveName}>
        <UsernameReserve username={reserveName} onSignUp={() => requireAuth(() => {})} signedIn={!!viewer} onTaken={onRetry} />
      </MissingProfileGate>
    );
  }

  if (!data && error) {
    const failed = error === "failed";
    const missing = (
      <View className="flex-1 items-center justify-center py-20 px-8">
        <View className="w-16 h-16 rounded-2xl bg-theme-neutrals-800 items-center justify-center mb-4">
          <Icon name={failed ? "WifiOff" : "UserRound"} size={32} color="#A1A1AA" />
        </View>
        <Text className="text-white text-lg font-semibold text-center mb-2">
          {t("profile.notFound")}
        </Text>
        <Text className="text-theme-neutrals-400 text-sm text-center leading-5">
          {failed ? t("profile.unableToLoad") : t("profile.doesNotExist")}
        </Text>
        {failed && onRetry ? (
          <TouchableOpacity
            onPress={onRetry}
            accessibilityRole="button"
            activeOpacity={0.8}
            className="mt-5 px-5 py-2 rounded-xl bg-theme-neutrals-800"
          >
            <Text className="text-theme-neutrals-100 text-sm font-medium">{t("common.tryAgain")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
    // A deactivated account keeps its name: say "Profile not available".
    return !failed && /^[a-z0-9_]{3,30}$/i.test(reserveName)
      ? <MissingProfileGate username={reserveName}>{missing}</MissingProfileGate>
      : missing;
  }

  if (loading || !data) {
    return (
      <View className="flex-1 p-2">
        <UserProfileSkeleton seed={identitySeed} />
      </View>
    );
  }

  if (!profileData) return null;

  /*
   * Single render tree: one UserProfileBottomContentTabs is always mounted
   * so InfiniteFeed keeps its data across collapsed ↔ fullscreen transitions
   * (no skeleton flash). In fullscreen the profile header is injected into
   * the FlatList header; in collapsed it sits above the tabs statically.
   */
  return (
    <ProfileSongProvider customs={data?.customs as Record<string, unknown> | undefined} isOwn={!!isOwnProfile}>
    <ProfilePostBgContext.Provider value={postBg}>
    <ProfilePostBgArtContext.Provider value={/^https?:/.test(avatarUrl || "") ? avatarUrl : null}>
    <ProfileArticleTileContext.Provider value={articleTile}>
    <View className="flex-1">
      {shareDmOpen && shareSlug && (
        <ShareToDmSheet visible url={ShareLinks.profile(shareSlug)} onClose={() => setShareDmOpen(false)} onSystemShare={onShare} />
      )}
      {!isFullScreen && ProfileHeader}
      <UserProfileBottomContentTabs
        pinnedIdentity={pinnedIdentity}
        profileScrollY={collapse?.scrollY}
        profileActionsBottom={collapse?.actionsBottom}
        profileTabsPinned={collapse?.tabsPinned}
        profileTabsNear={collapse?.tabsNear}
        address={profileData.address}
        onClose={onClose}
        onBack={onBack}
        scrollEnabled={isFullScreen}
        isFullScreen={isFullScreen}
        onScroll={onScroll}
        registerScrollToTop={registerScrollToTop}
        isPrivate={isPrivate}
        canViewContent={isBlocked ? false : canViewContent}
        isFollowRequestPending={isFollowRequestPending}
        onFollow={onFollow}
        isOwnProfile={isOwnProfile}
        onEditProfile={onEditProfile}
        profileHeader={isFullScreen ? ProfileHeader : undefined}
        isBlocked={isBlocked}
        youBlocked={youBlocked}
        blockedYou={blockedYou}
        pendingTab={pendingTab}
        defaultTab={getDefaultProfileTab(data)}
        defaultView={getProfileViewDefault(data)}
        showBooks={booksRowShown((data as any)?.customs)}
        showDislikesTab={dislikesArePublic((data as any)?.customs)}
        showLikesTab={likesArePublic((data as any)?.customs)}
        showReplies={repliesArePublic((data as any)?.customs)}
        showCollectedTab={collectedIsPublic((data as any)?.customs)}
        likesReceived={likesReceivedOf(data)}
        hasCustomOrder={!!(data as any)?.profileOrderAt}
        onPendingTabConsumed={handlePendingTabConsumed}
      />
      {!isFullScreen && <View style={{ height: 40 }} />}

      <WhenOpened open={showProfileMenu}>{() => (
        <GlassModal scrollable
          visible={showProfileMenu}
          onClose={() => setShowProfileMenu(false)}
          onDismiss={runPendingMenuAction}
          presentation="bottom"
          maxHeight="80%"
          blurIntensity={50}
        >
          <View className="pb-4 pt-2" style={{ backgroundColor: "rgba(10,10,12,0.85)" }}>
            {menuAskAi && onAskAi ? (
              <ProfileAskAiRows
                username={profileData?.username || ""}
                avatarUrl={avatarUrl}
                isFollowing={isFollowing}
                postsCount={(data as any)?.post_count ?? (data as any)?.uploads ?? null}
                onBack={() => setMenuAskAi(false)}
                onAsk={handleAskAi}
              />
            ) : (
            <>
            {onAskAi && !isOwnProfile && !isBlocked && profileData?.hasUsername && (
              <AskAiMenuRow onPress={() => setMenuAskAi(true)} />
            )}
            <TouchableOpacity
              onPress={handleMenuMessage}
              activeOpacity={0.7}
              className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
            >
              <View className="w-5 h-5 items-center justify-center mr-3">
                <Icon name="MessageEnvelope" size={18} color="#fff" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-[15px] font-medium">{t("profileOptions.message")}</Text>
                <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                  {t("profileOptions.sendDm")}
                </Text>
              </View>
            </TouchableOpacity>

            <View className="mx-5 my-1 h-px bg-white/10" />

            {(showPurchaseOffer || TOKEN_SPENDING_ENABLED || RIFT_TIP_PURCHASES_AVAILABLE) && (
            <TouchableOpacity
              onPress={handleMenuTip}
              disabled={paymentsHidden}
              activeOpacity={0.7}
              className={`mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10 ${paymentsHidden ? "opacity-40" : ""}`}
            >
              <View className="w-5 h-5 items-center justify-center mr-3">
                <Icon name="HandCoins" size={18} color="#fff" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-[15px] font-medium">{paymentsHidden ? t("profileOptions.tipsDisabled") : t("profileOptions.sendTip")}</Text>
                <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                  {paymentsHidden ? t("profileOptions.privateBalanceMode") : t("profileOptions.sendTipTo", { name: profileData?.displayName || t("profileOptions.thisUser") })}
                </Text>
              </View>
            </TouchableOpacity>
            )}

            {/* Lending a badge is on every platform: badges come from in-app tokens. */}
            <View className="mx-5 my-1 h-px bg-white/10" />

            <TouchableOpacity
              onPress={handleMenuLendBadge}
              activeOpacity={0.7}
              className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
            >
              <View className="w-5 h-5 items-center justify-center mr-3">
                <Icon name="Award" size={18} color="#fff" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-[15px] font-medium">{t("settings.badgeDelegation")}</Text>
                <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                  {t("settings.badgeDelegationNoteAny")}
                </Text>
              </View>
            </TouchableOpacity>

            <View className="mx-5 my-1 h-px bg-white/10" />

            <TouchableOpacity
              onPress={handleMenuShare}
              activeOpacity={0.7}
              className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
            >
              <View className="w-5 h-5 items-center justify-center mr-3">
                <Icon name="Share2" size={18} color="#fff" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-[15px] font-medium">{t("profileOptions.shareProfile")}</Text>
                <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                  {t("profileOptions.shareProfileHint")}
                </Text>
              </View>
            </TouchableOpacity>

            <View className="mx-5 my-1 h-px bg-white/10" />

            <TouchableOpacity
              onPress={handleMenuCopyUrl}
              activeOpacity={0.7}
              className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
            >
              <View className="w-5 h-5 items-center justify-center mr-3">
                <Icon name="Link" size={18} color="#fff" />
              </View>
              <View className="flex-1">
                <Text className="text-white text-[15px] font-medium">{t("profileOptions.copyProfileUrl")}</Text>
                <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                  {t("profileOptions.copyLinkHint")}
                </Text>
              </View>
            </TouchableOpacity>

            <View className="mx-5 my-1 h-px bg-white/10" />

            {!isPrivate && (
              <>
                <TouchableOpacity
                  onPress={handleMenuCopyRssFeed}
                  activeOpacity={0.7}
                  className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
                >
                  <View className="w-5 h-5 items-center justify-center mr-3">
                    <Ionicons name="logo-rss" size={18} color="#fff" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-[15px] font-medium">{t("profileOptions.copyRssFeed")}</Text>
                    <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                      {t("profileOptions.copyRssFeedHint")}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View className="mx-5 my-1 h-px bg-white/10" />
              </>
            )}

            {followsYou && (
              <>
                <TouchableOpacity
                  onPress={handleRemoveFollowerPress}
                  activeOpacity={0.7}
                  className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
                >
                  <View className="w-5 h-5 items-center justify-center mr-3">
                    <Ionicons name="person-remove-outline" size={18} color="#fff" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-[15px] font-medium">
                      {t("profileOptions.removeFollower")}
                    </Text>
                    <Text className="text-theme-neutrals-500 text-xs mt-0.5">{t("profileOptions.removeFollowerHint", { name: profileData?.displayName || t("profileOptions.thisUser") })}</Text>
                  </View>
                </TouchableOpacity>

                <View className="mx-5 my-1 h-px bg-white/10" />
              </>
            )}

            {showProfileMenu && !isOwnProfile && !isBlocked && viewer && profileAddress && (
              <ProfileMuteRow address={profileAddress} viewerAddress={viewer.walletAddress || viewer.address || ""} />
            )}

            {showProfileMenu && !isOwnProfile && viewer && profileAddress && (
              <BioTagRemoveRow
                ownerAddress={profileAddress}
                bio={data?.aboutMe}
                viewerUsername={viewer.username}
                onDone={() => setShowProfileMenu(false)}
              />
            )}

            <TouchableOpacity
              onPress={handleBlockPress}
              activeOpacity={0.7}
              className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
            >
              <View className="w-5 h-5 items-center justify-center mr-3">
                <Ionicons
                  name={youBlocked ? "lock-open-outline" : "ban-outline"}
                  size={18}
                  color="#F4F4F5"
                />
              </View>
              <View className="flex-1">
                <Text style={{ color: "#F4F4F5" }} className="text-[15px] font-medium">
                  {youBlocked ? t("profileOptions.unblock") : t("profileOptions.block")}
                </Text>
                <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                  {youBlocked
                    ? t("profileOptions.allowInFeeds")
                    : t("profileOptions.hideContent")}
                </Text>
              </View>
            </TouchableOpacity>

            <View className="mx-5 my-1 h-px bg-white/10" />

            <TouchableOpacity
              onPress={handleReportPress}
              activeOpacity={0.7}
              className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
            >
              <View className="w-5 h-5 items-center justify-center mr-3">
                <Ionicons name="flag-outline" size={18} color="#D4D4D8" />
              </View>
              <View className="flex-1">
                <Text style={{ color: "#D4D4D8" }} className="text-[15px] font-medium">{t("postOptions.report")}
                </Text>
                <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                  {t("profileOptions.reportHint")}
                </Text>
              </View>
            </TouchableOpacity>
            </>
            )}
          </View>
        </GlassModal>
      )}</WhenOpened>

      <WhenOpened open={showRemoveFollowerConfirm}>{() => (
        <GlassModal
          visible={showRemoveFollowerConfirm}
          onClose={() => setShowRemoveFollowerConfirm(false)}
          presentation="center"
          maxHeight="40%"
          blurIntensity={50}
        >
          <View className="px-5 py-6 items-center">
            <View className="w-14 h-14 rounded-2xl bg-white/10 items-center justify-center mb-4">
              <Ionicons name="person-remove-outline" size={28} color="#fff" />
            </View>
            <Text className="text-white text-lg font-semibold text-center mb-2">
              {t("profileOptions.removeFollowerTitle")}
            </Text>
            <Text className="text-theme-neutrals-400 text-sm text-center mb-6 leading-5">
              {t("profileOptions.removeFollowerBody", { name: profileData?.displayName || t("profileOptions.thisUser") })}
            </Text>
            <View className="flex-row gap-3 w-full">
              <TouchableOpacity
                onPress={() => setShowRemoveFollowerConfirm(false)}
                className="flex-1 bg-theme-neutrals-800 py-3 rounded-xl items-center"
                activeOpacity={0.7}
              >
                <Text className="text-white font-semibold">{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmRemoveFollower}
                className="flex-1 bg-white/15 border border-white/25 py-3 rounded-xl items-center"
                activeOpacity={0.7}
              >
                <Text className="text-white font-semibold">{t("follow.remove")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </GlassModal>
      )}</WhenOpened>

      <WhenOpened open={showBlockConfirm}>
        {() => (
          <ConfirmBlockModal
            visible={showBlockConfirm}
            mode={youBlocked ? "unblock" : "block"}
            targetLabel={profileData?.displayName || t("copy.04f8996da763", { defaultValue: "user" })}
            onConfirm={handleConfirmBlock}
            onCancel={() => setShowBlockConfirm(false)}
            loading={blockLoading}
          />
        )}
      </WhenOpened>

      <WhenOpened open={showReportUser}>
        {() => (
          <ReportModal
            visible={showReportUser}
            onClose={() => setShowReportUser(false)}
            type="user"
            userId={profileData?.address}
            userName={profileData?.displayName}
          />
        )}
      </WhenOpened>

      <LendBadgeSheet
        visible={showLendBadge}
        onClose={() => setShowLendBadge(false)}
        address={profileData?.address}
        displayName={profileData?.displayName || profileData?.username}
      />

      {/* Built on the first Send tip, like the other sheets here: closed, it
          still ran its hooks and set up its payment contract on every profile. */}
      <WhenOpened open={showTip && !paymentsHidden}>
        {() => (
          <GlassTipSheet
            visible={showTip && !paymentsHidden}
            onClose={() => setShowTip(false)}
            toAddress={profileData?.address || ""}
            recipientName={profileData?.displayName}
            tipContext="user"
          />
        )}
      </WhenOpened>
    </View>
    </ProfileArticleTileContext.Provider>
    </ProfilePostBgArtContext.Provider>
    </ProfilePostBgContext.Provider>
    </ProfileSongProvider>
  );
};

/**
 * No profile came back for this name. If the server still counts the name
 * as taken (a deactivated account keeps its username) show "Profile not
 * available" instead of offering it; otherwise render the usual view.
 */
function MissingProfileGate({ username, children }: { username: string; children: React.ReactNode }) {
  const { t } = useTranslation();
  const [taken, setTaken] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    setTaken(null);
    apiClient
      .get<any>(`/username/check?username=${encodeURIComponent(username)}`, { isAuthRequired: false })
      .then((res) => { if (live) setTaken(res?.status === true && res.available === false); })
      .catch(() => { if (live) setTaken(false); });
    return () => { live = false; };
  }, [username]);
  if (taken === null) return <UserProfileSkeleton />;
  if (!taken) return <>{children}</>;
  return (
    <View className="flex-1 items-center justify-center py-20 px-8">
      <View className="w-16 h-16 rounded-2xl bg-theme-neutrals-800 items-center justify-center mb-4">
        <Icon name="UserRound" size={32} color="#A1A1AA" />
      </View>
      <Text className="text-white text-lg font-semibold text-center">
        {t("profile.unavailable")}
      </Text>
    </View>
  );
}

export default memo(UserProfileSheetContent);
