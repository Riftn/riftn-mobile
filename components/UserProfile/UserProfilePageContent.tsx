import { useAuthState } from "../../context/AuthContext";
import { countProfileVisit } from "../../services/premium.service";
import type { ProfileAsk } from "./useProfileChat";
import { usePerfProbe } from "../../libs/perfTrace";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { parseFollowLists } from "../../libs/profile-privacy";
import { Dimensions, Platform, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { storageImage } from "../../libs/cdnImage";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StackActions, useNavigation } from "@react-navigation/native";
import CollapsingProfileHeader from '../Profile/CollapsingProfileHeader';
import { useProfileCollapse } from '../Profile/useProfileCollapse';
import UserProfileSheetContent from "./UserProfileSheetContent";
import type { UserProfileBottomSheetProps } from './UserProfileBottomSheet';
import UnfollowSheet from "./UnfollowSheet";
import { useUserProfileData } from "../../hooks/useUserProfileData";
import { ScreenNames } from "../../navigation/ScreenNames";
import { TabBarHideProvider } from "../../context/TabBarHideContext";
import StandaloneTabBar from "../../navigation/StandaloneTabBar";
import SwipeBackBoundary from '../common/SwipeBackBoundary';
import { FrostedBackground } from "../ui/FrostedBackdrop";
import ImageViewerModal from "../common/ImageViewerModal";
import { ProfilePullFrame, useProfilePullRefresh } from "../Profile/ProfilePullRefresh";

const UserProfilePageContent: React.FC<UserProfileBottomSheetProps & { onNavigateAway?: () => void }> = ({
  visible,
  onClose,
  onDismiss = onClose,
  onNavigateAway = onClose,
  usernameOrAddress,
  embedded = false,
}) => {
  usePerfProbe("ProfilePage");
  const [showUnfollowSheet, setShowUnfollowSheet] = useState(false);
  const openUnfollowSheet = useCallback(() => setShowUnfollowSheet(true), []);
  // Stable, so the memoised UnfollowSheet is skipped while it stays closed.
  const closeUnfollowSheet = useCallback(() => setShowUnfollowSheet(false), []);

  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  // On Android the profile window already reaches behind the system keys.
  // Padding them off left a bare strip of wallpaper under a hard edge; let
  // the page run under them instead, as Home does (lists keep 80pt spare).
  const runsUnderKeys = Platform.OS === "android";
  // Where the page really ends decides how far the bottom bar must rise to
  // clear the keys: the window's bottom edge is padded or not depending on
  // what sits under the profile. The page always starts at the top of the
  // screen (its cover runs under the status bar), so its height alone says
  // where it ends. Window coordinates were no good here: on Android they
  // start below the status bar, which left the bar short by that much.
  const [keysLift, setKeysLift] = useState(insets.bottom);
  const measureKeys = useCallback((event: LayoutChangeEvent) => {
    if (!runsUnderKeys) return;
    const h = event.nativeEvent.layout.height;
    if (!h) return;
    const keysTop = Dimensions.get("screen").height - insets.bottom;
    const lift = Math.max(0, Math.min(insets.bottom * 2, Math.round(h - keysTop)));
    setKeysLift((prev) => (Math.abs(prev - lift) > 1 ? lift : prev));
  }, [runsUnderKeys, insets.bottom]);
  // Still showing while it slides away: the provider clears the identifier
  // once the close has finished, so the page keeps its content (and scroll)
  // on the way out instead of swapping to a skeleton mid-slide.
  const showing = visible || !!usernameOrAddress;
  // The hook hands back a new object each render around the same six stable
  // values. Passed on as it was, it undid the memo on UserProfileSheetContent:
  // opening the unfollow sheet or the picture viewer redrew the whole profile.
  const { scrollY, tabsPinned, tabsNear, identityBottom, actionsBottom, onIdentityBottom, onActionsBottom } =
    useProfileCollapse(showing ? usernameOrAddress : null);
  const collapse = useMemo(
    () => ({ scrollY, tabsPinned, tabsNear, identityBottom, actionsBottom, onIdentityBottom, onActionsBottom }),
    [scrollY, tabsPinned, tabsNear, identityBottom, actionsBottom, onIdentityBottom, onActionsBottom],
  );

  // Shared profile data and actions for both embedded and standalone pages.
  const {
    loading,
    data,
    identitySeed,
    error,
    retry,
    reload,
    profileData,
    isFollowing,
    isFollowRequestPending,
    followsYou,
    followLoading,
    isPrivate,
    canViewContent,
    isOwnProfile,
    avatarUrl,
    avatarFullUrl,
    coverUrl,
    defaultBanner,
    stats,
    handleFollow,
    handleUnfollow,
    handleRemoveFollower,
    handleBlock,
    handleUnblock,
    youBlocked,
    blockedYou,
    isBlocked,
    blockLoading,
    handleOpenImage,
    viewerImages,
    closeImage,
    handleShare,
    handleMessage,
  } = useUserProfileData(showing, usernameOrAddress);

  // A profile someone stays on for a moment counts as a visit; a swipe past does not.
  const { isSignedIn } = useAuthState();
  const visitedAddress = profileData?.address;
  useEffect(() => {
    if (!visible || !isSignedIn || isOwnProfile || !visitedAddress) return;
    const timer = setTimeout(() => countProfileVisit(visitedAddress), 1500);
    return () => clearTimeout(timer);
  }, [visible, isSignedIn, isOwnProfile, visitedAddress]);


  // Pull down at the top to reload the header, counts and every tab's posts.
  const { width: windowWidth } = useWindowDimensions();
  const pull = useProfilePullRefresh(showing && !!profileData, collapse.scrollY, reload);
  const pullCover = coverUrl && coverUrl !== 'default-banner' ? { uri: storageImage(coverUrl, windowWidth) } : defaultBanner;

  const handleEditProfile = useCallback(() => {
    onNavigateAway();
    (navigation as any).navigate(ScreenNames.EditProfile);
  }, [onNavigateAway, navigation]);

  const registerScrollToTop = useCallback((_handler: (() => void) | null) => {}, []);
  const handleScroll = useCallback(() => {}, []);

  useEffect(() => {
    if (!visible) {
      setShowUnfollowSheet(false);
    }
  }, [visible]);

  const handleMessageWrapper = useCallback(() => {
    handleMessage(onNavigateAway);
  }, [handleMessage, onNavigateAway]);

  const [ask, handleAskAi] = useState<ProfileAsk | null>(null);
  useEffect(() => { handleAskAi(null); }, [usernameOrAddress, visible]);
  let chat: React.ReactNode = null;
  if (ask && !isBlocked && ask.handle.replace(/^@/, '') === profileData?.username?.replace(/^@/, '')) {
    const ProfileChat = (require('./ProfileChat') as typeof import('./ProfileChat')).default;
    chat = <ProfileChat ask={ask} close={() => handleAskAi(null)} />;
  }

  const followLists = useMemo(
    () => parseFollowLists((data as any)?.customs, data?.hideFollowers),
    [data],
  );
  const handleStatPress = useCallback((key: string) => {
    if (!profileData?.address) return;
    const initialTab = key === "following" ? "following" : "followers";
    onNavigateAway();
    // Push, not navigate: from a follow list, navigate reuses that screen with
    // its old tab and drops it from the back stack.
    navigation.dispatch(
      StackActions.push(ScreenNames.FollowList, {
        address: profileData.address,
        username: profileData.username,
        initialTab,
        hideFollowers: data?.hideFollowers,
        hideFollowersList: !followLists.showFollowersList,
        hideFollowingList: !followLists.showFollowingList,
        isOwnProfile: false,
      }),
    );
  }, [navigation, profileData, data, onNavigateAway, followLists]);

  const profileBar = (
    <CollapsingProfileHeader
      {...collapse}
      name={profileData?.displayName}
      handle={profileData?.username}
      cover={coverUrl && coverUrl !== 'default-banner' ? { uri: coverUrl } : defaultBanner}
      canGoBack
      onBackPress={onDismiss}
      showFollow={!!profileData && !loading && !isOwnProfile && !isBlocked}
      isFollowing={isFollowing}
      isPending={isFollowRequestPending}
      followLoading={followLoading}
      disableFollow={profileData?.disableActions}
      onFollow={handleFollow}
      onOpenUnfollow={openUnfollowSheet}
    />
  );
  if (embedded) {
    return (
      <SwipeBackBoundary onBack={onDismiss} enabled={visible && !viewerImages} allowIOS protectSideways>
      <View className="flex-1 bg-theme-neutrals-900">
        <ProfilePullFrame pull={pull} cover={pullCover}>
          <UserProfileSheetContent
          collapse={collapse}
          loading={loading}
          data={data}
          identitySeed={identitySeed}
          error={error}
          onRetry={retry}
          lookupName={usernameOrAddress}
          profileData={profileData}
          isFollowing={isFollowing}
          isFollowRequestPending={isFollowRequestPending}
          followsYou={followsYou}
          followLoading={followLoading}
          isPrivate={isPrivate}
          canViewContent={canViewContent}
          isOwnProfile={isOwnProfile}
          avatarUrl={avatarUrl}
          avatarFullUrl={avatarFullUrl}
          coverUrl={coverUrl}
          defaultBanner={defaultBanner}
          stats={stats}
          scrollEnabled
          isFullScreen
          registerScrollToTop={registerScrollToTop}
          onScroll={handleScroll}
          onFollow={handleFollow}
          onOpenUnfollow={openUnfollowSheet}
          onMessage={handleMessageWrapper}
          onAskAi={handleAskAi}
          onShare={handleShare}
          onOpenImage={handleOpenImage}
          onClose={onNavigateAway}
          onBack={onDismiss}
          onStatPress={handleStatPress}
          onEditProfile={handleEditProfile}
          youBlocked={youBlocked}
          blockedYou={blockedYou}
          isBlocked={isBlocked}
          blockLoading={blockLoading}
          onBlock={handleBlock}
          onUnblock={handleUnblock}
          onRemoveFollower={handleRemoveFollower}
        />
        </ProfilePullFrame>
        {profileBar}
          {chat}
        <UnfollowSheet
          visible={showUnfollowSheet && (isFollowing || isFollowRequestPending)}
          username={profileData?.username || usernameOrAddress || ""}
          followLoading={followLoading}
          onClose={closeUnfollowSheet}
          onUnfollow={handleUnfollow}
          isCancelRequest={isFollowRequestPending}
        />
        <ImageViewerModal images={viewerImages} onClose={closeImage} />
      </View>
      </SwipeBackBoundary>
    );
  }

  return (
      <FrostedBackground>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SwipeBackBoundary onBack={onDismiss} enabled={visible && !viewerImages} allowIOS protectSideways>
        {/* Its own nav state: a modal sits above the tabs, so the home bar is
            out of sight and this one hides with this profile's scroll. */}
        <TabBarHideProvider>
        <View
          onLayout={measureKeys}
          className="flex-1 bg-theme-neutrals-900"
          style={{ paddingTop: insets.top, paddingBottom: runsUnderKeys ? 0 : insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}
        >
          {/* Absolute header controls need a parent inside the safe area;
              top: 0 on the padded outer view still reaches the status bar. */}
          <View style={{ flex: 1 }}>
          <ProfilePullFrame pull={pull} cover={pullCover}>
            <UserProfileSheetContent
            collapse={collapse}
            loading={loading}
            data={data}
            identitySeed={identitySeed}
            error={error}
            onRetry={retry}
            lookupName={usernameOrAddress}
            profileData={profileData}
            isFollowing={isFollowing}
            isFollowRequestPending={isFollowRequestPending}
            followsYou={followsYou}
            followLoading={followLoading}
            isPrivate={isPrivate}
            canViewContent={canViewContent}
            isOwnProfile={isOwnProfile}
            avatarUrl={avatarUrl}
            avatarFullUrl={avatarFullUrl}
            coverUrl={coverUrl}
            defaultBanner={defaultBanner}
            stats={stats}
            scrollEnabled
            isFullScreen
            registerScrollToTop={registerScrollToTop}
            onScroll={handleScroll}
            onFollow={handleFollow}
            onOpenUnfollow={openUnfollowSheet}
            onMessage={handleMessageWrapper}
          onAskAi={handleAskAi}
            onShare={handleShare}
            onOpenImage={handleOpenImage}
            onClose={onNavigateAway}
            onBack={onDismiss}
            onStatPress={handleStatPress}
            onEditProfile={handleEditProfile}
            youBlocked={youBlocked}
            blockedYou={blockedYou}
            isBlocked={isBlocked}
            blockLoading={blockLoading}
            onBlock={handleBlock}
            onUnblock={handleUnblock}
            onRemoveFollower={handleRemoveFollower}
          />
          </ProfilePullFrame>
          {profileBar}
          {chat}
          {/* The page runs under the Android keys, so the bar lifts over them. */}
          <StandaloneTabBar onBeforeNavigate={onDismiss} onScreen={visible} overKeys={runsUnderKeys} keysLift={keysLift} />
          </View>
        </View>
        </TabBarHideProvider>
        </SwipeBackBoundary>
      </GestureHandlerRootView>
      <UnfollowSheet
        visible={showUnfollowSheet && (isFollowing || isFollowRequestPending)}
        username={profileData?.username || usernameOrAddress || ""}
        followLoading={followLoading}
        onClose={() => setShowUnfollowSheet(false)}
        onUnfollow={handleUnfollow}
        isCancelRequest={isFollowRequestPending}
      />
      <ImageViewerModal images={viewerImages} onClose={closeImage} />
      </FrostedBackground>
  );
};

export default UserProfilePageContent;
