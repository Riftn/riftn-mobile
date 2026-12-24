import { recordAcceptedFollow } from '../libs/accepted-follow-requests';
import { IS_APP_STORE_BUILD } from '../config/storefront';
import { CC_LICENSE_NAMES, DEFAULT_LICENSE_KEY, POST_LICENSES, getDefaultLicense, type PostLicense } from '../libs/post-license';
import { useTranslation as _useCopy } from 'react-i18next';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  ActivityIndicator,
  TouchableOpacity,
  FlatList,
} from 'react-native';
import { DeHubLoader } from '../components/DeHubLoader';
import ScreenHeader from '../components/ScreenHeader';
import {
  SettingsAnchor,
  SettingsScrollView,
} from '../components/Settings/SettingsAnchor';
import { getProfileViewDefault, getProfileViewReaderPref, type ProfileViewMode, type ProfileViewReaderPref } from '../libs/profileViewMode';
import Icon from '../components/ui/Icon';
import LoadErrorState from '../components/ui/LoadErrorState';
import CustomSwitch from '../components/ui/CustomSwitch';
import GlassModal from '../components/ui/GlassModal';
import { SheetScrollView } from '../components/ui/DraggableSheet';
import AccentButtonGradient from '../components/ui/AccentButtonGradient';
import Avatar from '../components/common/Avatar';
import { useUser, useAuthState, useAuthActions } from '../context/AuthContext';
import { useGateToHome } from '../hooks/useGateToHome';
import { useProfileViewWriter } from '../hooks/useSaveProfileView';
import { apiClient, toastSuccess, toastError } from '../libs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createLogger } from '../libs/logger';
import { openExternalLink } from '../libs/links.utils';
import { TV_APP_URL } from '../libs/tvApp';
import { AuthService } from '../services/auth.service';
import {
  acceptAllFollowRequests,
  rejectAllFollowRequests,
  getFollowRequests,
  acceptFollowRequest,
  rejectFollowRequest,
  getAccount,
} from '../services/user.service';
import { getAvatarUrl } from '../libs/misc';
import { ScreenNames } from '../navigation/ScreenNames';
import BlockedAccountsModal from '../components/Settings/BlockedAccountsModal';
import MutedAccountsModal from '../components/Settings/MutedAccountsModal';
import HiddenAccountsModal from '../components/Settings/HiddenAccountsModal';
import NotInterestedAccountsModal from '../components/Settings/NotInterestedAccountsModal';
import KeywordFiltersModal from '../components/Settings/KeywordFiltersModal';
import { getAiScrapingPreference, type AiScrapingPreference } from '../libs/ai-scraping';
import { getShowOnline } from '../libs/online-presence';
import { getShowLastSeen } from '../libs/last-seen';
import { getShowListening } from '../libs/now-playing';
import { TV_TIPS_CUSTOMS_KEY, tvTipsOn } from '../libs/tv-tips';
import { AUTO_CHAPTERS_KEY, autoChaptersShown } from '../libs/auto-chapters';
import GeoBlockingSection from '../components/Settings/GeoBlockingSection';
import DataPortabilitySection from '../components/Settings/DataPortabilitySection';
import {
  SettingsSection,
  SettingsLinkRow,
  SettingsToggleRow,
  Divider,
} from '../components/Settings/SettingsPrimitives';
import { useNewMemberSelf } from '../hooks/useNewMembers';
import WalletDeviceUnlockRow from '../components/Settings/WalletDeviceUnlockRow';
import TwoFactorSettingsRow from '../components/Settings/TwoFactorSettingsRow';
import ColdWalletRow from '../components/Settings/ColdWalletRow';
import LinkedWalletsRow from '../components/Settings/LinkedWalletsRow';
import RemixPermissionsSection from '../components/Settings/RemixPermissionsSection';
import AiConsentSection from '../components/Settings/AiConsentSection';
import { DEFAULT_PROFILE_TAB, PROFILE_DEFAULT_TAB_OPTIONS, parseDefaultProfileTab, type ProfileDefaultTab } from '../libs/profile-default-tab';
import ProfileCardsSection from '../components/Settings/ProfileCardsSection';
import { DISLIKES_VISIBILITY_KEY, dislikesArePublic } from '../libs/disliked-posts-store';
import { FOLLOWERS_LIST_VISIBILITY_KEY, FOLLOWING_LIST_VISIBILITY_KEY, LIKES_VISIBILITY_KEY, REPLIES_VISIBILITY_KEY, TIP_NAME_VISIBILITY_KEY, VISITS_VISIBILITY_KEY, followListsUpdate, likesArePublic, parseFollowLists, repliesArePublic, tipNameShown, visitsArePublic } from '../libs/profile-privacy';
import { useRtlRows } from '../libs/rtl-rows';

const logger = createLogger('PrivacySettings');

type FollowerVisibility = 'public' | 'counts-only' | 'hidden';
type PostVisibility = 'public' | 'private';

interface FollowRequest {
  requestId: string;
  requesterAddress: string;
  requesterUsername?: string;
  requesterDisplayName?: string;
  requesterAvatarImageUrl?: string;
}

const PrivacySettingsScreen: React.FC<any> = ({ navigation, embedded }) => {
  const { t: _copy } = _useCopy();
  const user = useUser();
  const { patchUser } = useAuthActions();
  const writeProfileView = useProfileViewWriter();
  const { isSignedIn, needsUsername } = useAuthState();
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);
  const { t } = useTranslation();
  const rtl = useRtlRows();

  const {
    isNewMember,
    optedOut: newMemberOptedOut,
    isLoading: isNewMemberLoading,
    setOptedOut: setNewMemberOptedOut,
    isUpdating: isNewMemberUpdating,
  } = useNewMemberSelf();

  const handleNewMemberToggle = useCallback(
    async (visible: boolean) => {
      try {
        await setNewMemberOptedOut(!visible);
        toastSuccess(visible ? t('settings.newMemberShown') : t('settings.newMemberHidden'));
      } catch {
        toastError(t('settings.failedUpdateSetting'));
      }
    },
    [setNewMemberOptedOut],
  );

  const [loading, setLoading] = useState(true);
  // Loading only ends once a profile is in hand. If it never arrives the
  // screen used to spin forever; after a while it offers a retry instead.
  const [loadTimedOut, setLoadTimedOut] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);

  const [hideFollowers, setHideFollowers] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [hideBadgeAndBalance, setHideBadgeAndBalance] = useState(false);
  const [followerVisibility, setFollowerVisibility] = useState<FollowerVisibility>('public');
  const [defaultPostVisibility, setDefaultPostVisibility] = useState<PostVisibility>('public');
  const [defaultLicense, setDefaultLicense] = useState<PostLicense>('all-rights-reserved');
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [defaultProfileTab, setDefaultProfileTab] = useState<ProfileDefaultTab>(DEFAULT_PROFILE_TAB);
  const defaultProfileView = getProfileViewDefault(user);
  const readerProfileView = getProfileViewReaderPref(user);
  const [aiScraping, setAiScraping] = useState<AiScrapingPreference>('allow');
  const [showOnline, setShowOnline] = useState(false);
  const [showLastSeen, setShowLastSeen] = useState(false);
  const [showListening, setShowListening] = useState(true);
  const [tvTips, setTvTips] = useState(true);
  const [autoChapters, setAutoChapters] = useState(true);
  const [showDislikes, setShowDislikes] = useState(false);
  const [showTipName, setShowTipName] = useState(true);
  const [showLikes, setShowLikes] = useState(false);
  const [showVisits, setShowVisits] = useState(false);
  const [showReplies, setShowReplies] = useState(true);
  const [followLists, setFollowLists] = useState({ followers: true, following: true, counts: true });

  const [showPublicModal, setShowPublicModal] = useState(false);
  const [publicModalBusy, setPublicModalBusy] = useState(false);

  // Follow requests modal
  const [showRequestsModal, setShowRequestsModal] = useState(false);
  const [requests, setRequests] = useState<FollowRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Post visibility modal
  const [showPostVisModal, setShowPostVisModal] = useState(false);

  // Landing tab modal
  const [showProfileTabModal, setShowProfileTabModal] = useState(false);
  const [showProfileViewModal, setShowProfileViewModal] = useState(false);
  const [showReaderViewModal, setShowReaderViewModal] = useState(false);

  // Blocked accounts (web keeps this on the Privacy tab — `BlockedUsersSection`)
  const [blockedModalVisible, setBlockedModalVisible] = useState(false);
  const [mutedModalVisible, setMutedModalVisible] = useState(false);
  const [hiddenModalVisible, setHiddenModalVisible] = useState(false);
  const [notInterestedModalVisible, setNotInterestedModalVisible] = useState(false);
  const [mutedWordsVisible, setMutedWordsVisible] = useState(false);
  const blockedCount = ((user as any)?.blocklist?.blocked?.length || 0) as number;

  /**
   * Web stores follow visibility and default post visibility inside the
   * profile's `customs` blob (`followVisibility`, `defaultPostVisibility` —
   * see dehubweb src/hooks/use-privacy-settings.ts), not as top-level profile
   * fields. Mobile used to read and write top-level `showFollowersFollowing` /
   * `hideFollowerCounts` / `defaultPostVisibility`, which the API does not
   * persist — so nothing set here ever showed up on web.
   *
   * Read customs first and fall back to the legacy top-level fields so any
   * account that did get them written keeps its value on this first load.
   */
  const customs = useMemo(
    () => (((user as any)?.customs ?? {}) as Record<string, string>),
    [user]
  );

  const initial = useMemo(() => ({
    hideFollowers: (user as any)?.hideFollowers ?? false,
    isPrivate: (user as any)?.isPrivate ?? false,
    hideBadgeAndBalance: (user as any)?.hideBadgeAndBalance ?? false,
    followerVisibility: (() => {
      const fromCustoms = customs.followVisibility as FollowerVisibility | undefined;
      if (fromCustoms === 'hidden' || fromCustoms === 'counts-only' || fromCustoms === 'public') {
        return fromCustoms;
      }
      if ((user as any)?.hideFollowerCounts) return 'hidden' as FollowerVisibility;
      if ((user as any)?.showFollowersFollowing === false) return 'counts-only' as FollowerVisibility;
      // `hideFollowers` is the one flag the API does persist; web derives
      // 'hidden' from it when customs is absent.
      if ((user as any)?.hideFollowers) return 'hidden' as FollowerVisibility;
      return 'public' as FollowerVisibility;
    })(),
    defaultPostVisibility: ((customs.defaultPostVisibility ??
      (user as any)?.defaultPostVisibility ??
      'public') as PostVisibility),
    aiScraping: getAiScrapingPreference(customs),
    showOnline: getShowOnline(customs),
    showLastSeen: getShowLastSeen(customs),
    showListening: getShowListening(customs),
    tvTips: tvTipsOn(customs),
    autoChapters: autoChaptersShown(customs),
    showDislikes: dislikesArePublic(customs),
    showTipName: tipNameShown(customs),
    showLikes: likesArePublic(customs),
    showVisits: visitsArePublic(customs),
    showReplies: repliesArePublic(customs),
    followLists: (() => {
      const lists = parseFollowLists(customs, (user as any)?.hideFollowers === true);
      return { followers: lists.showFollowersList, following: lists.showFollowingList, counts: lists.showCounts };
    })(),
    defaultProfileTab: parseDefaultProfileTab(customs.defaultProfileTab),
    defaultLicense: getDefaultLicense(customs),
  }), [user, customs]);

  const userKey = useMemo(() => {
    return `${(user as any)?.hideFollowers}|${(user as any)?.isPrivate}|${(user as any)?.hideBadgeAndBalance}|${customs.followVisibility}|${customs.defaultPostVisibility}|${(user as any)?.hideFollowerCounts}|${(user as any)?.showFollowersFollowing}|${(user as any)?.defaultPostVisibility}|${customs.aiScraping}|${customs.showOnline}|${customs.showLastSeen}|${customs.showListening}|${customs.defaultProfileTab}|${customs[DISLIKES_VISIBILITY_KEY]}|${customs[LIKES_VISIBILITY_KEY]}|${customs[VISITS_VISIBILITY_KEY]}|${customs[TIP_NAME_VISIBILITY_KEY]}|${customs[REPLIES_VISIBILITY_KEY]}|${customs[FOLLOWERS_LIST_VISIBILITY_KEY]}|${customs[FOLLOWING_LIST_VISIBILITY_KEY]}|${customs[DEFAULT_LICENSE_KEY]}|${customs[AUTO_CHAPTERS_KEY]}|${customs[TV_TIPS_CUSTOMS_KEY]}`;
  }, [user, customs]);

  /**
   * The user held in memory comes from the copy saved on the phone at the last
   * sign-in, so on its own it can be days old. This screen must show what the
   * server has right now: a switch showing OFF while the account was ON is how
   * tips to dehub.io/camp were refused (2026-10-31). Read the account fresh
   * every time the screen opens and keep the loader up until it answers.
   */
  const [synced, setSynced] = useState(false);
  const syncFromServer = useCallback(async () => {
    const address = (user?.walletAddress || user?.address)?.toLowerCase();
    const key = user?.username || address;
    if (!key) return;
    try {
      const res: any = await getAccount(key);
      const core = res?.data?.result || res?.result || null;
      if (!core) throw new Error('empty account');
      await patchUser(current => (current.walletAddress || current.address)?.toLowerCase() !== address ? {} : ({
        hideFollowers: core.hideFollowers === true,
        isPrivate: core.isPrivate === true,
        // Absent on the server means off, so never keep an older cached value.
        hideBadgeAndBalance: core.hideBadgeAndBalance === true,
        defaultProfileView: core.defaultProfileView,
        profileViewOthers: core.profileViewOthers,
        ...(core.customs && typeof core.customs === 'object' ? { customs: core.customs } : {}),
      } as any));
      setSynced(true);
    } catch (error) {
      logger.warn('Privacy settings: fresh account read failed', error);
      setLoadTimedOut(true);
    }
  }, [user, patchUser]);
  const userAddressKey = (user as any)?.walletAddress || (user as any)?.address || '';
  useEffect(() => {
    if (userAddressKey) void syncFromServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userAddressKey]);

  useEffect(() => {
    if (saving) return;
    setHideFollowers(initial.hideFollowers);
    setIsPrivate(initial.isPrivate);
    setHideBadgeAndBalance(initial.hideBadgeAndBalance);
    setFollowerVisibility(initial.followerVisibility);
    setDefaultPostVisibility(initial.defaultPostVisibility);
    setDefaultLicense(initial.defaultLicense);
    setAiScraping(initial.aiScraping);
    setShowOnline(initial.showOnline);
    setShowLastSeen(initial.showLastSeen);
    setShowListening(initial.showListening);
    setTvTips(initial.tvTips);
    setAutoChapters(initial.autoChapters);
    setShowDislikes(initial.showDislikes);
    setShowTipName(initial.showTipName);
    setShowLikes(initial.showLikes);
    setShowVisits(initial.showVisits);
    setShowReplies(initial.showReplies);
    setFollowLists(initial.followLists);
    setDefaultProfileTab(initial.defaultProfileTab);
    if (user && synced) setLoading(false);
  }, [userKey, saving, synced]);

  useEffect(() => {
    if (!loading) return;
    const id = setTimeout(() => setLoadTimedOut(true), 10000);
    return () => clearTimeout(id);
  }, [loading, loadAttempt]);

  const retryLoad = useCallback(() => {
    setLoadTimedOut(false);
    setLoadAttempt((n) => n + 1);
    void syncFromServer();
  }, [syncFromServer]);

  const optimisticPatch = useCallback(
    (updates: Record<string, any>) => {
      patchUser((prev: any) => ({ ...updates })).catch(() => {});
    },
    [patchUser]
  );

  /**
   * `updates` are top-level profile fields; `customsUpdates` are merged into
   * the profile's `customs` blob. `AuthService.updateProfile` posts FormData,
   * so customs has to go over the wire as JSON — exactly what web's
   * `updateProfile` does (`formData.append("customs", JSON.stringify(...))`).
   * The in-memory user keeps the parsed object so reads stay uniform.
   */
  const saveSetting = useCallback(async (
    updates: Record<string, any>,
    customsUpdates?: Record<string, string>,
  ) => {
    setSaving(true);
    const mergedCustoms = customsUpdates ? { ...customs, ...customsUpdates } : undefined;
    try {
      optimisticPatch(mergedCustoms ? { ...updates, customs: mergedCustoms } : updates);
      await AuthService.updateProfile(
        mergedCustoms ? { ...updates, customs: JSON.stringify(mergedCustoms) } : updates
      );
      toastSuccess(t('settings.privacySettingUpdated'));
    } catch (error) {
      logger.error('Failed to update setting', error);
      toastError(error, t('settings.failedUpdateSetting'));
      optimisticPatch(initial);
      setHideFollowers(initial.hideFollowers);
      setIsPrivate(initial.isPrivate);
      setHideBadgeAndBalance(initial.hideBadgeAndBalance);
      setFollowerVisibility(initial.followerVisibility);
      setDefaultPostVisibility(initial.defaultPostVisibility);
    setDefaultLicense(initial.defaultLicense);
      setAiScraping(initial.aiScraping);
      setShowOnline(initial.showOnline);
      setShowLastSeen(initial.showLastSeen);
      setShowListening(initial.showListening);
      setTvTips(initial.tvTips);
      setAutoChapters(initial.autoChapters);
      setShowDislikes(initial.showDislikes);
      setShowTipName(initial.showTipName);
      setShowLikes(initial.showLikes);
      setShowVisits(initial.showVisits);
      setShowReplies(initial.showReplies);
      setFollowLists(initial.followLists);
      setDefaultProfileTab(initial.defaultProfileTab);
    } finally {
      setSaving(false);
    }
  }, [optimisticPatch, initial, customs, t]);

  const handleTogglePrivate = useCallback((value: boolean) => {
    if (!value && isPrivate && (user as any)?.pendingFollowRequests > 0) {
      setShowPublicModal(true);
      return;
    }
    setIsPrivate(value);
    saveSetting({ isPrivate: value });
  }, [saveSetting, isPrivate, user]);

  const handleToggleHideFollowers = useCallback((value: boolean) => {
    setHideFollowers(value);
    saveSetting({ hideFollowers: value });
  }, [saveSetting]);

  const handleTogglePrivateBalance = useCallback((value: boolean) => {
    setHideBadgeAndBalance(value);
    saveSetting({ hideBadgeAndBalance: value });
  }, [saveSetting]);

  const handlePostVisChange = useCallback((vis: PostVisibility) => {
    setDefaultPostVisibility(vis);
    setShowPostVisModal(false);
    saveSetting({}, { defaultPostVisibility: vis });
  }, [saveSetting]);

  // Same customs key and values as web (lib/post-license). New posts start with it.
  const handleLicenseChange = useCallback((license: PostLicense) => {
    setDefaultLicense(license);
    setShowLicenseModal(false);
    saveSetting({}, { [DEFAULT_LICENSE_KEY]: license });
  }, [saveSetting]);

  const handleProfileTabChange = useCallback((tab: ProfileDefaultTab) => {
    setDefaultProfileTab(tab);
    setShowProfileTabModal(false);
    saveSetting({}, { defaultProfileTab: tab });
  }, [saveSetting]);

  const saveProfileView = useCallback(async (profileViewOthers: ProfileViewReaderPref, defaultProfileView?: ProfileViewMode) => {
    setSaving(true);
    try {
      await writeProfileView(defaultProfileView ? { defaultProfileView, profileViewOthers } : { profileViewOthers });
      toastSuccess(t('settings.privacySettingUpdated'));
    } catch (error) {
      toastError(error, t('settings.failedUpdateSetting'));
    } finally {
      setSaving(false);
    }
  }, [writeProfileView, t]);

  const handleProfileViewChange = useCallback((view: ProfileViewMode) => {
    setShowProfileViewModal(false);
    void saveProfileView(view, view);
  }, [saveProfileView]);

  const handleReaderViewChange = useCallback((pref: ProfileViewReaderPref) => {
    setShowReaderViewModal(false);
    void saveProfileView(pref);
  }, [saveProfileView]);

  const handleToggleAiScraping = useCallback((value: boolean) => {
    const next: AiScrapingPreference = value ? 'allow' : 'deny';
    setAiScraping(next);
    saveSetting({}, { aiScraping: next });
  }, [saveSetting]);

  // Same customs key and values as web (lib/online-presence): 'on' | 'off'.
  const handleToggleShowOnline = useCallback((value: boolean) => {
    setShowOnline(value);
    saveSetting({}, { showOnline: value ? 'on' : 'off' });
  }, [saveSetting]);

  // Same customs key and values as web (lib/last-seen): 'on' | 'off'.
  const handleToggleShowLastSeen = useCallback((value: boolean) => {
    setShowLastSeen(value);
    saveSetting({}, { showLastSeen: value ? 'on' : 'off' });
  }, [saveSetting]);

  // Same customs key and values as web (lib/now-playing): absent/'on' = shown, 'off' = hidden.
  const handleToggleShowListening = useCallback((value: boolean) => {
    setShowListening(value);
    saveSetting({}, { showListening: value ? 'on' : 'off' });
  }, [saveSetting]);

  // Same customs key and values as web (lib/tv-tips): absent/'on' = straight from the TV, 'off' = ask here.
  const handleToggleTvTips = useCallback((value: boolean) => {
    setTvTips(value);
    saveSetting({}, { [TV_TIPS_CUSTOMS_KEY]: value ? 'on' : 'off' });
  }, [saveSetting]);

  const handleToggleAutoChapters = useCallback((value: boolean) => {
    setAutoChapters(value);
    saveSetting({}, { [AUTO_CHAPTERS_KEY]: value ? 'shown' : 'hidden' });
  }, [saveSetting]);

  // Same customs key and values as web: 'public' | 'private' (absent = private).
  const handleToggleShowTipName = useCallback((value: boolean) => {
    setShowTipName(value);
    saveSetting({}, { [TIP_NAME_VISIBILITY_KEY]: value ? 'public' : 'hidden' });
  }, [saveSetting]);

  const handleToggleShowDislikes = useCallback((value: boolean) => {
    setShowDislikes(value);
    saveSetting({}, { [DISLIKES_VISIBILITY_KEY]: value ? 'public' : 'private' });
  }, [saveSetting]);

  // Same customs key and values as web: 'public' | 'private' (absent = private).
  const handleToggleShowLikes = useCallback((value: boolean) => {
    setShowLikes(value);
    saveSetting({}, { [LIKES_VISIBILITY_KEY]: value ? 'public' : 'private' });
  }, [saveSetting]);

  const handleToggleShowVisits = useCallback((value: boolean) => {
    setShowVisits(value);
    saveSetting({}, { [VISITS_VISIBILITY_KEY]: value ? 'public' : 'private' });
  }, [saveSetting]);

  // Same customs key and values as web: 'public' | 'private' (absent = public).
  const handleToggleShowReplies = useCallback((value: boolean) => {
    setShowReplies(value);
    saveSetting({}, { [REPLIES_VISIBILITY_KEY]: value ? 'public' : 'private' });
  }, [saveSetting]);

  // Followers list, following list and the numbers each have their own switch.
  // Hiding the numbers hides both lists; opening a list brings the numbers back.
  const handleFollowListToggle = useCallback((which: 'followers' | 'following' | 'counts', value: boolean) => {
    const next = { ...followLists, [which]: value };
    if (which === 'counts' && !value) { next.followers = false; next.following = false; }
    if (which !== 'counts' && value) next.counts = true;
    setFollowLists(next);
    const update = followListsUpdate(next);
    setHideFollowers(update.hideFollowers);
    setFollowerVisibility(update.customs.followVisibility as FollowerVisibility);
    saveSetting({ hideFollowers: update.hideFollowers }, update.customs);
  }, [saveSetting, followLists]);

  const pendingCount = (user as any)?.pendingFollowRequests || 0;

  const handleAcceptAllAndGoPublic = useCallback(async () => {
    setPublicModalBusy(true);
    try {
      await acceptAllFollowRequests();
      patchUser({ pendingFollowRequests: 0 });
      setShowPublicModal(false);
      setIsPrivate(false);
      await saveSetting({ isPrivate: false });
    } catch (error) {
      toastError(error, t('settings.failedAcceptRequests'));
    } finally {
      setPublicModalBusy(false);
    }
  }, [saveSetting, patchUser]);

  const handleRejectAllAndGoPublic = useCallback(async () => {
    setPublicModalBusy(true);
    try {
      await rejectAllFollowRequests();
      patchUser({ pendingFollowRequests: 0 });
      setShowPublicModal(false);
      setIsPrivate(false);
      await saveSetting({ isPrivate: false });
    } catch (error) {
      toastError(error, t('settings.failedRejectRequests'));
    } finally {
      setPublicModalBusy(false);
    }
  }, [saveSetting, patchUser]);

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    try {
      const res = await getFollowRequests(1, 50);
      setRequests(res.items as any[]);
    } catch (e) {
      toastError(e, t('settings.failedLoadRequests'));
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  const handleOpenRequests = useCallback(() => {
    setShowRequestsModal(true);
    loadRequests();
  }, [loadRequests]);

  const handleAcceptOne = useCallback(async (reqId: string) => {
    setProcessingId(reqId);
    try {
      await acceptFollowRequest(reqId);
      recordAcceptedFollow(userAddressKey, reqId);
      setRequests(prev => prev.filter(r => r.requestId !== reqId));
      patchUser((prev: any) => ({ pendingFollowRequests: Math.max(0, (prev?.pendingFollowRequests || 1) - 1) }));
    } catch (e) {
      toastError(e, t('settings.failedAccept'));
    } finally {
      setProcessingId(null);
    }
  }, [patchUser, userAddressKey]);

  const handleRejectOne = useCallback(async (reqId: string) => {
    setProcessingId(reqId);
    try {
      await rejectFollowRequest(reqId);
      setRequests(prev => prev.filter(r => r.requestId !== reqId));
      patchUser((prev: any) => ({ pendingFollowRequests: Math.max(0, (prev?.pendingFollowRequests || 1) - 1) }));
    } catch (e) {
      toastError(e, t('settings.failedDecline'));
    } finally {
      setProcessingId(null);
    }
  }, [patchUser]);

  const postVisLabel: Record<PostVisibility, string> = {
    'public': t('settings.public'),
    'private': t('settings.private'),
  };

  if (loading) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        {!embedded && <ScreenHeader title={t('settings.accountPrivacy')} canGoBack />}
        {loadTimedOut ? (
          <LoadErrorState message={t('settings.failedLoadProfile')} onRetry={retryLoad} />
        ) : (
          <View className="flex-1 items-center justify-center">
            <DeHubLoader size={56} />
          </View>
        )}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      {!embedded && (
        <ScreenHeader
          title={t('settings.accountPrivacy')}
          canGoBack
          rightContent={saving ? <ActivityIndicator size="small" color="#F4F4F5" /> : undefined}
        />
      )}
      <SettingsScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 32 }}>

        {/* Account Visibility */}
        <SettingsAnchor id="account-visibility">
          <View className="mt-4">
            <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">
              {t('settings.accountVisibility')}
            </Text>
            <View className="-mx-4">
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="Lock" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className={`text-sm font-medium ${saving ? 'text-theme-neutrals-500' : 'text-theme-neutrals-100'}`}>
                      {t('settings.privateAccount')}
                    </Text>
                    <Text className={`text-xs mt-0.5 ${saving ? 'text-theme-neutrals-600' : 'text-theme-neutrals-500'}`}>
                      {t('settings.privateAccountOnlyFollowers')}
                    </Text>
                  </View>
                </View>
                <CustomSwitch value={isPrivate} onValueChange={handleTogglePrivate} disabled={saving} accessibilityLabel={t('settings.privateAccount')} />
              </View>
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="EyeOff" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.hideBadgeAndBalance')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                      {t('settings.hideBadgeAndBalanceDesc')}
                    </Text>
                  </View>
                </View>
                <CustomSwitch value={hideBadgeAndBalance} onValueChange={handleTogglePrivateBalance} disabled={saving} />
              </View>
              <ActivityPrivacyToggle address={userAddressKey} />
              {hideBadgeAndBalance && (
                <View
                  accessibilityRole="alert"
                  className="mx-4 mb-2 rounded-xl px-4 py-3"
                  style={{ borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)', backgroundColor: 'rgba(239,68,68,0.1)' }}
                >
                  <Text className="text-theme-neutrals-200 text-xs font-medium leading-5">
                    {t('settings.tipsOffNote')}
                  </Text>
                </View>
              )}
              <SettingsAnchor id="show-online">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="Radio" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.showOnline')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.showOnlineDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={showOnline} onValueChange={handleToggleShowOnline} disabled={saving} />
                </View>
              </SettingsAnchor>
              <SettingsAnchor id="show-last-seen">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="History" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.showLastSeen')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.showLastSeenDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={showLastSeen} onValueChange={handleToggleShowLastSeen} disabled={saving} />
                </View>
              </SettingsAnchor>
              <SettingsAnchor id="show-listening">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="Music" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.showListening')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.showListeningDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={showListening} onValueChange={handleToggleShowListening} disabled={saving} />
                </View>
              </SettingsAnchor>
              <SettingsAnchor id="auto-chapters">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="ListVideo" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.autoChapters')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.autoChaptersDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={autoChapters} onValueChange={handleToggleAutoChapters} disabled={saving} />
                </View>
              </SettingsAnchor>
              <SettingsAnchor id="show-likes">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="Heart" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.showLikes')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.showLikesDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={showLikes} onValueChange={handleToggleShowLikes} disabled={saving} />
                </View>
              </SettingsAnchor>
              <SettingsAnchor id="tip-name">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="Coins" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.showTipName')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.showTipNameDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={showTipName} onValueChange={handleToggleShowTipName} disabled={saving} />
                </View>
              </SettingsAnchor>
              <SettingsAnchor id="show-dislikes">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="ThumbsDown" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.showDislikes')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.showDislikesDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={showDislikes} onValueChange={handleToggleShowDislikes} disabled={saving} />
                </View>
              </SettingsAnchor>
              <SettingsAnchor id="show-replies">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="Reply" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.showReplies')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.showRepliesDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={showReplies} onValueChange={handleToggleShowReplies} disabled={saving} />
                </View>
              </SettingsAnchor>
              <SettingsAnchor id="show-visits">
                <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                  <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="Eye" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.showVisits')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {t('settings.showVisitsDesc')}
                      </Text>
                    </View>
                  </View>
                  <CustomSwitch value={showVisits} onValueChange={handleToggleShowVisits} disabled={saving} />
                </View>
              </SettingsAnchor>

              {isPrivate && pendingCount > 0 && (
                <>
                  <TouchableOpacity
                    onPress={handleOpenRequests}
                    activeOpacity={0.7}
                    className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center`}
                  >
                    <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                      <Icon name="UserPlus" size={20} color="#8B8D90" />
                    </View>
                    <View className="flex-1 mr-2">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.followRequests')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                        {pendingCount === 1
                          ? t('settings.pendingRequestCountSingular', { count: pendingCount })
                          : t('settings.pendingRequestCountPlural', { count: pendingCount })}
                      </Text>
                    </View>
                    <Icon name="ChevronRight" size={18} color="#6b7280" />
                  </TouchableOpacity>
                </>
              )}
            </View>
            <Text className="text-theme-neutrals-500 text-xs mt-2 mx-1">
              {t('settings.privateAccountNote')}
            </Text>
            <View className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
              <Text className="text-theme-neutrals-200 text-xs leading-5">
                {t('settings.onChainPublicWarning')}
              </Text>
            </View>
          </View>
        </SettingsAnchor>

        {/* Post Visibility */}
        <SettingsAnchor id="post-visibility">
          <View className="mt-6">
            <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">
              {t('settings.postVisibility')}
            </Text>
            <View className="-mx-4">
              <TouchableOpacity
                onPress={() => setShowPostVisModal(true)}
                activeOpacity={0.7}
                className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center`}
                disabled={saving}
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name="Eye" size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <Text className="text-white text-base leading-5 font-medium">{t('settings.defaultPostVisibility')}</Text>
                  <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                    {t('settings.newPostsDefaultDesc', { visibility: postVisLabel[defaultPostVisibility].toLowerCase() })}
                  </Text>
                </View>
                <View className="flex-row items-center">
                  <Text className="text-theme-neutrals-400 text-xs mr-2">{postVisLabel[defaultPostVisibility]}</Text>
                  <Icon name="ChevronRight" size={18} color="#6b7280" />
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowLicenseModal(true)}
                activeOpacity={0.7}
                className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center`}
                disabled={saving}
                testID="settings-default-license"
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name="CreativeCommons" size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <Text className="text-white text-base leading-5 font-medium">{t('postLicense.default')}</Text>
                  <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{t('postLicense.defaultDesc')}</Text>
                </View>
                <View className="flex-row items-center">
                  <Text className="text-theme-neutrals-400 text-xs mr-2">
                    {defaultLicense === 'all-rights-reserved' ? t('postLicense.allRightsReserved') : CC_LICENSE_NAMES[defaultLicense]}
                  </Text>
                  <Icon name="ChevronRight" size={18} color="#6b7280" />
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </SettingsAnchor>

        {/* Landing tab: which profile tab visitors see first */}
        <SettingsAnchor id="default-profile-tab">
          <View className="mt-6">
            <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">
              {t('settings.profile')}
            </Text>
            <View className="-mx-4">
              <TouchableOpacity
                onPress={() => setShowProfileTabModal(true)}
                activeOpacity={0.7}
                className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center`}
                disabled={saving}
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name="LayoutGrid" size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <Text className="text-white text-base leading-5 font-medium">{t('settings.defaultProfileTab')}</Text>
                  <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                    {t('settings.defaultProfileTabDesc')}
                  </Text>
                </View>
                <View className="flex-row items-center">
                  <Text className="text-theme-neutrals-400 text-xs mr-2">
                    {PROFILE_DEFAULT_TAB_OPTIONS.find((o) => o.value === defaultProfileTab)?.label}
                  </Text>
                  <Icon name="ChevronRight" size={18} color="#6b7280" />
                </View>
              </TouchableOpacity>
              <SettingsAnchor id="default-profile-view">
              <TouchableOpacity
                onPress={() => setShowProfileViewModal(true)}
                activeOpacity={0.7}
                className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center`}
                disabled={saving}
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name={defaultProfileView === 'list' ? 'List' : 'LayoutGrid'} size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <Text className="text-white text-base leading-5 font-medium">{t('settings.defaultProfileView')}</Text>
                  <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                    {t('settings.defaultProfileViewDesc')}
                  </Text>
                </View>
                <View className="flex-row items-center">
                  <Text className="text-theme-neutrals-400 text-xs mr-2">
                    {defaultProfileView === 'list' ? t('profile.viewList') : t('profile.viewGrid')}
                  </Text>
                  <Icon name="ChevronRight" size={18} color="#6b7280" />
                </View>
              </TouchableOpacity>
              </SettingsAnchor>
              <SettingsAnchor id="reader-profile-view">
              <TouchableOpacity
                onPress={() => setShowReaderViewModal(true)}
                activeOpacity={0.7}
                className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center`}
                disabled={saving}
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name={readerProfileView === 'list' ? 'List' : 'LayoutGrid'} size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <Text className="text-white text-base leading-5 font-medium">{t('settings.readerProfileView')}</Text>
                  <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                    {t('settings.readerProfileViewDesc')}
                  </Text>
                </View>
                <View className="flex-row items-center">
                  <Text className="text-theme-neutrals-400 text-xs mr-2">
                    {readerProfileView === 'list' ? t('profile.viewList') : readerProfileView === 'grid' ? t('profile.viewGrid') : t('settings.readerProfileViewOwner')}
                  </Text>
                  <Icon name="ChevronRight" size={18} color="#6b7280" />
                </View>
              </TouchableOpacity>
              </SettingsAnchor>
            </View>
          </View>
        </SettingsAnchor>

        {/* AI Scraping */}
        <SettingsAnchor id="ai-scraping">
          <View className="mt-6">
            <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">
              {t('settings.aiScraping.section')}
            </Text>
            <View className="-mx-4">
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="Bot" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.aiScraping.label')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                      {aiScraping === 'allow' ? t('settings.aiScraping.hintAllow') : t('settings.aiScraping.hintDeny')}
                    </Text>
                  </View>
                </View>
                <CustomSwitch value={aiScraping === 'allow'} onValueChange={handleToggleAiScraping} disabled={saving} />
              </View>
            </View>
          </View>
        </SettingsAnchor>

        {/* Follower Visibility */}
        <SettingsAnchor id="follower-visibility">
          <View className="mt-6">
            <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">
              {t('settings.followerVisibilitySection')}
            </Text>
            <View className="-mx-4">
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="Users" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.showFollowersList')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                      {t('settings.showFollowersListDesc')}
                    </Text>
                  </View>
                </View>
                <CustomSwitch value={followLists.followers} onValueChange={(v: boolean) => handleFollowListToggle('followers', v)} disabled={saving} />
              </View>
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="UserCheck" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.showFollowingList')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                      {t('settings.showFollowingListDesc')}
                    </Text>
                  </View>
                </View>
                <CustomSwitch value={followLists.following} onValueChange={(v: boolean) => handleFollowListToggle('following', v)} disabled={saving} />
              </View>
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="Hash" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.showFollowCounts')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                      {t('settings.showFollowCountsDesc')}
                    </Text>
                  </View>
                </View>
                <CustomSwitch value={followLists.counts} onValueChange={(v: boolean) => handleFollowListToggle('counts', v)} disabled={saving} />
              </View>
            </View>
            <Text className="text-theme-neutrals-500 text-xs mt-2 mx-1">
              {t('settings.followerVisibilityNote')}
            </Text>
          </View>
        </SettingsAnchor>

        {/* Who may duet, stitch or react to your videos — web's Remixes rows. */}
        <RemixPermissionsSection address={userAddressKey} />

        {/* Streamer level + stream pet cards under your profile (Requests c131a094). */}
        <ProfileCardsSection />

        {/* Profile discoverability — both switches are `comingSoon` on web too
            (`PrivacySettings` → Profile Visibility). */}
        {isNewMember && (
        <SettingsSection
          label={t('settings.profileVisibility')}
          icon="Globe"
          anchor="profile-visibility"
        >
          {/* Only rendered while it still does something: outside the 30-day
              window there is no row to update and no chip to hide, and a
              toggle that silently changes nothing is worse than no toggle. */}
          {isNewMember && (
            <>
              <SettingsToggleRow
                icon="Sparkles"
                label={t('settings.showAsNewMember', 'Show me as a new member')}
                description={t(
                  'settings.showAsNewMemberDesc',
                  'Lets other members see you just joined so they can welcome you. Ends automatically 30 days after you signed up.',
                )}
                value={!newMemberOptedOut}
                onValueChange={handleNewMemberToggle}
                disabled={isNewMemberUpdating || isNewMemberLoading}
              />
            </>
          )}
        </SettingsSection>
        )}

        {/* App Store 5.1.2(i): permission to send the user's data to
            third-party AI, asked once and changeable here. */}
        {IS_APP_STORE_BUILD && <AiConsentSection />}

        {/* Account security — web's `Account Security` block plus its
            Active Sessions section. */}
        <SettingsSection
          label={t('settings.accountSecurity')}
          icon="ShieldCheck"
          anchor="account-security"
        >
          <TwoFactorSettingsRow />
          <Divider />
          <ColdWalletRow />
          <Divider />
          <LinkedWalletsRow />
          <Divider />
          <WalletDeviceUnlockRow />
          <Divider />
          <SettingsLinkRow
            icon="Smartphone"
            label={t('settings.activeSessions')}
            description={t('settings.activeSessionsDesc')}
            onPress={() => navigation?.navigate(ScreenNames.ActiveSessions)}
          />
          <Divider />
          {/* Sits with Active sessions because it is the same subject: other
              devices signed into this account. */}
          <SettingsLinkRow
            icon="Tv"
            label={t('settings.signInTv')}
            description={t('settings.signInTvDesc')}
            onPress={() => navigation?.navigate(ScreenNames.SignInTv)}
          />
          <Divider />
          <SettingsLinkRow
            icon="Tv"
            label={t('settings.tvApp')}
            description={t('settings.tvAppDesc')}
            onPress={() => { void openExternalLink(TV_APP_URL); }}
          />
          <Divider />
          <SettingsLinkRow
            icon="Tv"
            label={t('settings.tvRequests')}
            description={t('settings.tvRequestsDesc')}
            onPress={() => navigation?.navigate(ScreenNames.TvRequests)}
          />
          <Divider />
          <SettingsAnchor id="tv-tips">
            <SettingsToggleRow
              icon="Tv"
              label={t('settings.tvTips')}
              description={t('settings.tvTipsDesc')}
              value={tvTips}
              onValueChange={handleToggleTvTips}
              disabled={saving}
            />
          </SettingsAnchor>
          <Divider />
          <SettingsLinkRow
            icon="EyeOff"
            label={t('hiddenAccounts.title')}
            description={t('hiddenAccounts.desc')}
            onPress={() => setHiddenModalVisible(true)}
          />
          <Divider />
          <SettingsLinkRow
            icon="Funnel"
            label={t('keywordFilters.title')}
            description={t('keywordFilters.description')}
            onPress={() => setMutedWordsVisible(true)}
          />
        </SettingsSection>

        {/* Your data — web's Extract Data row. */}
        <SettingsAnchor id="your-data">
          <DataPortabilitySection />
        </SettingsAnchor>

        <SettingsAnchor id="geo-blocking">
          <GeoBlockingSection />
        </SettingsAnchor>

        <View className="mt-6 p-4 bg-white/5 rounded-xl flex-row items-start">
          <Icon name="Info" size={16} color="#6b7280" />
          <Text className="text-theme-neutrals-500 text-xs ml-2 flex-1">
            {t('settings.privacyHelpNote')}
          </Text>
        </View>
      </SettingsScrollView>

      <HiddenAccountsModal
        visible={hiddenModalVisible}
        onClose={() => setHiddenModalVisible(false)}
        blockedDescription={blockedCount > 0 ? _copy("copy.fbd1210fffc5", { defaultValue: "{{value1}} blocked", value1: blockedCount }) : t('settings.noneBlocked')}
        onPick={(list) => {
          setHiddenModalVisible(false);
          setTimeout(() => {
            if (list === 'muted') setMutedModalVisible(true);
            else if (list === 'blocked') setBlockedModalVisible(true);
            else setNotInterestedModalVisible(true);
          }, 300);
        }}
      />

      <NotInterestedAccountsModal
        visible={notInterestedModalVisible}
        onClose={() => setNotInterestedModalVisible(false)}
      />

      <BlockedAccountsModal
        visible={blockedModalVisible}
        onClose={() => setBlockedModalVisible(false)}
      />

      <MutedAccountsModal
        visible={mutedModalVisible}
        onClose={() => setMutedModalVisible(false)}
      />

      <KeywordFiltersModal visible={mutedWordsVisible} onClose={() => setMutedWordsVisible(false)} />

      {/* Go Public confirmation modal */}
      <GlassModal
        visible={showPublicModal}
        onClose={() => !publicModalBusy && setShowPublicModal(false)}
        presentation="center"
        maxHeight="60%"
        blurIntensity={30}
        dismissible={!publicModalBusy}
      >
        <View className="p-5">
          <View className="items-center mb-4">
            <View className="w-14 h-14 rounded-2xl bg-amber-500/20 items-center justify-center">
              <Icon name="Users" size={28} color="#D4D4D8" />
            </View>
          </View>
          <Text className="text-white font-bold text-lg text-center mb-2">
            {t('settings.switchToPublicTitle')}
          </Text>
          <Text className="text-theme-neutrals-300 text-sm text-center leading-5 mb-1">
            {pendingCount === 1
              ? t('settings.pendingFollowRequestSingular', { count: pendingCount })
              : t('settings.pendingFollowRequestPlural', { count: pendingCount })}
          </Text>
          <Text className="text-theme-neutrals-400 text-sm text-center leading-5 mb-5">
            {t('settings.switchToPublicDesc')}
          </Text>
          <View className="gap-3">
            <AccentButtonGradient style={{ borderRadius: 12 }}>
              <TouchableOpacity
                onPress={handleAcceptAllAndGoPublic}
                disabled={publicModalBusy}
                className="py-3 items-center"
                style={{ backgroundColor: 'transparent' }}
                activeOpacity={0.85}
              >
                {publicModalBusy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text className="text-white font-semibold text-sm">
                    {t('settings.acceptAllGoPublic')}
                  </Text>
                )}
              </TouchableOpacity>
            </AccentButtonGradient>
            <TouchableOpacity
              onPress={handleRejectAllAndGoPublic}
              disabled={publicModalBusy}
              className="bg-white/15 py-3 rounded-xl items-center border border-white/20"
              activeOpacity={0.85}
            >
              {publicModalBusy ? (
                <ActivityIndicator color="#F4F4F5" size="small" />
              ) : (
                <Text className="text-white/80 font-semibold text-sm">
                  {t('settings.declineAllGoPublic')}
                </Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setShowPublicModal(false)}
              disabled={publicModalBusy}
              className="py-3 rounded-xl items-center"
              activeOpacity={0.7}
            >
              <Text className="text-theme-neutrals-400 font-medium text-sm">{t('common.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </GlassModal>

      {/* Individual Follow Requests Modal */}
      <GlassModal
        visible={showRequestsModal}
        onClose={() => setShowRequestsModal(false)}
        presentation="bottom" dragFromContent
        maxHeight="80%"
        panelHeight="80%"
        blurIntensity={30}
      >
        <View className="flex-1">
          <View className="px-5 pt-4 pb-3 flex-row items-center justify-between border-b border-white/10">
            <Text className="text-white font-bold text-base">{t('settings.followRequests')}</Text>
            {requestsLoading && <ActivityIndicator size="small" color="#F4F4F5" />}
          </View>
          {requests.length === 0 && !requestsLoading ? (
            <View className="flex-1 items-center justify-center py-12">
              <Icon name="UserPlus" size={36} color="#4b5563" />
              <Text className="text-theme-neutrals-500 text-sm mt-3">{t('settings.noPendingRequests')}</Text>
            </View>
          ) : (
            <FlatList
              renderScrollComponent={(props) => <SheetScrollView {...props} />}
              data={requests}
              keyExtractor={item => item.requestId}
              contentContainerStyle={{ padding: 16, gap: 8 }}
              renderItem={({ item }) => {
                const busy = processingId === item.requestId;
                const avatarUri = item.requesterAvatarImageUrl
                  ? getAvatarUrl(item.requesterAvatarImageUrl)
                  : undefined;
                return (
                  <View className="flex-row items-center bg-theme-neutrals-800/60 rounded-xl px-3 py-3 gap-3">
                    <Avatar
                      uri={avatarUri === 'default-avatar' ? undefined : avatarUri}
                      size={40}
                      name={item.requesterDisplayName || item.requesterUsername}
                    />
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium" numberOfLines={1}>
                        {item.requesterDisplayName || item.requesterUsername || t('settings.unknown')}
                      </Text>
                      {item.requesterUsername && (
                        <Text className="text-theme-neutrals-500 text-xs">@{item.requesterUsername}</Text>
                      )}
                    </View>
                    {busy ? (
                      <ActivityIndicator size="small" color="#F4F4F5" />
                    ) : (
                      <View className="flex-row gap-2">
                        <TouchableOpacity
                          onPress={() => handleAcceptOne(item.requestId)}
                          hitSlop={{ top: 8, bottom: 8 }}
                          className="bg-theme-accent px-3 py-1.5 rounded-lg"
                          activeOpacity={0.7}
                        >
                          <Text className="text-theme-accent-foreground text-xs font-semibold">{t('settings.accept')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleRejectOne(item.requestId)}
                          hitSlop={{ top: 8, bottom: 8 }}
                          className="bg-theme-neutrals-700 px-3 py-1.5 rounded-lg"
                          activeOpacity={0.7}
                        >
                          <Text className="text-theme-neutrals-300 text-xs font-semibold">{t('settings.decline')}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              }}
            />
          )}
        </View>
      </GlassModal>


      {/* Post Visibility Picker */}
      <GlassModal scrollable
        visible={showPostVisModal}
        onClose={() => setShowPostVisModal(false)}
        presentation="bottom"
        maxHeight="40%"
        blurIntensity={30}
      >
        <View className="pb-4 pt-2">
          <Text className="text-theme-neutrals-400 text-xs text-center py-3 font-semibold uppercase tracking-widest">
            {t('settings.defaultPostVisibility')}
          </Text>
          {([
            { value: 'public', label: t('settings.public'), desc: t('settings.publicPostsDesc') },
            { value: 'private', label: t('settings.private'), desc: t('settings.privatePostsDesc') },
          ] as { value: PostVisibility; label: string; desc: string }[]).map(opt => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => handlePostVisChange(opt.value)}
              activeOpacity={0.7}
              className="flex-row items-center px-5 py-3.5"
            >
              <View className="flex-1">
                <Text className="text-white text-[15px] font-medium">{opt.label}</Text>
                <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{opt.desc}</Text>
              </View>
              {defaultPostVisibility === opt.value && (
                <Icon name="Check" size={18} color="#D4D4D8" />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </GlassModal>

      {/* Default License Picker */}
      <GlassModal scrollable
        visible={showLicenseModal}
        onClose={() => setShowLicenseModal(false)}
        presentation="bottom"
        maxHeight="70%"
        blurIntensity={30}
      >
        <View className="pb-4 pt-2">
          <Text className="text-theme-neutrals-400 text-xs text-center py-3 font-semibold uppercase tracking-widest">
            {t('postLicense.default')}
          </Text>
          {POST_LICENSES.map(id => (
            <TouchableOpacity
              key={id}
              onPress={() => handleLicenseChange(id)}
              activeOpacity={0.7}
              className="flex-row items-center px-5 py-3.5"
            >
              <View className="flex-1">
                <Text className="text-white text-[15px] font-medium">
                  {id === 'all-rights-reserved' ? t('postLicense.allRightsReserved') : CC_LICENSE_NAMES[id]}
                </Text>
                <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{t(`postLicense.desc.${id}`)}</Text>
              </View>
              {defaultLicense === id && (
                <Icon name="Check" size={18} color="#D4D4D8" />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </GlassModal>

      {/* Landing Tab Picker */}
      <GlassModal scrollable
        visible={showProfileTabModal}
        onClose={() => setShowProfileTabModal(false)}
        presentation="bottom"
        maxHeight="70%"
        blurIntensity={30}
      >
        <View className="pb-4 pt-2">
          <Text className="text-theme-neutrals-400 text-xs text-center py-3 font-semibold uppercase tracking-widest">
            {t('settings.defaultProfileTab')}
          </Text>
          {PROFILE_DEFAULT_TAB_OPTIONS.map(opt => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => handleProfileTabChange(opt.value)}
              activeOpacity={0.7}
              className={`${rtl ? "flex-row-reverse" : "flex-row"} items-center px-5 py-3.5`}
            >
              <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                <Icon name={opt.icon} size={18} color="#8B8D90" />
              </View>
              <Text className="flex-1 text-white text-[15px] font-medium">{opt.label}</Text>
              {defaultProfileTab === opt.value && (
                <Icon name="Check" size={18} color="#D4D4D8" />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </GlassModal>

      {/* Profile posts layout picker */}
      <GlassModal
        visible={showProfileViewModal}
        onClose={() => setShowProfileViewModal(false)}
        presentation="bottom" dragFromContent
        blurIntensity={30}
      >
        <View className="pb-4 pt-2">
          <Text className="text-theme-neutrals-400 text-xs text-center py-3 font-semibold uppercase tracking-widest">
            {t('settings.defaultProfileView')}
          </Text>
          {([
            { value: 'grid' as const, icon: 'LayoutGrid' as const, label: t('profile.viewGrid') },
            { value: 'list' as const, icon: 'List' as const, label: t('profile.viewList') },
          ]).map(opt => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => handleProfileViewChange(opt.value)}
              activeOpacity={0.7}
              className={`${rtl ? "flex-row-reverse" : "flex-row"} items-center px-5 py-3.5`}
            >
              <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                <Icon name={opt.icon} size={18} color="#8B8D90" />
              </View>
              <Text className="flex-1 text-white text-[15px] font-medium">{opt.label}</Text>
              {defaultProfileView === opt.value && (
                <Icon name="Check" size={18} color="#D4D4D8" />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </GlassModal>

      {/* Open other profiles as: picker */}
      <GlassModal
        visible={showReaderViewModal}
        onClose={() => setShowReaderViewModal(false)}
        presentation="bottom" dragFromContent
        blurIntensity={30}
      >
        <View className="pb-4 pt-2">
          <Text className="text-theme-neutrals-400 text-xs text-center py-3 font-semibold uppercase tracking-widest">
            {t('settings.readerProfileView')}
          </Text>
          {([
            { value: 'owner' as const, icon: 'Users' as const, label: t('settings.readerProfileViewOwner') },
            { value: 'grid' as const, icon: 'LayoutGrid' as const, label: t('profile.viewGrid') },
            { value: 'list' as const, icon: 'List' as const, label: t('profile.viewList') },
          ]).map(opt => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => handleReaderViewChange(opt.value)}
              activeOpacity={0.7}
              className={`${rtl ? "flex-row-reverse" : "flex-row"} items-center px-5 py-3.5`}
            >
              <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                <Icon name={opt.icon} size={18} color="#8B8D90" />
              </View>
              <Text className="flex-1 text-white text-[15px] font-medium">{opt.label}</Text>
              {readerProfileView === opt.value && (
                <Icon name="Check" size={18} color="#D4D4D8" />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </GlassModal>
    </View>
  );
};

export default PrivacySettingsScreen;

function ActivityPrivacyToggle({ address }: { address: string }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const client = useQueryClient();
  const queryKey = ['activity-privacy', address.toLowerCase()];
  const path = '/market/activity/privacy';
  const preference = useQuery({
    queryKey,
    enabled: !!address,
    queryFn: () => apiClient.get<{ hidden: boolean }>(path, { isAuthRequired: true, quiet: true }),
  });
  const save = useMutation({
    mutationFn: (hidden: boolean) =>
      apiClient.post<{ hidden: boolean }>(path, { hidden }, { isAuthRequired: true }),
    onSuccess: async (updated) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, updated);
      void client.resetQueries({ queryKey: ['market-activity'] });
    },
    onError: (error) => toastError(error, t('settings.failedUpdateSetting')),
  });
  if (typeof preference.data?.hidden !== 'boolean') return null;
  const title = t('settings.activityPrivacy', 'Hide transactions from Activity');
  return (
    <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
      <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
        <Icon name="EyeOff" size={20} color="#8B8D90" />
      </View>
      <View className="flex-1 pr-3">
        <Text className="text-white text-base leading-5 font-medium">{title}</Text>
        <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
          {t('settings.activityPrivacyHelp', 'Hide past and future transactions from the public Activity feed. On-chain records stay public.')}
        </Text>
      </View>
      <CustomSwitch
        value={preference.data.hidden}
        onValueChange={(hidden) => save.mutate(hidden)}
        disabled={save.isPending || preference.isFetching}
        accessibilityLabel={title}
      />
    </View>
  );
}
