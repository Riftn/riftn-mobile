import { recordAcceptedFollow } from '../libs/accepted-follow-requests';
import { IS_APP_STORE_BUILD } from '../config/storefront';
import { CC_LICENSE_NAMES, DEFAULT_LICENSE_KEY, POST_LICENSES, getDefaultLicense, type PostLicense } from '../libs/post-license';
import { useTranslation as _useCopy } from 'react-i18next';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  ActivityIndicator,
  TouchableOpacity,
  FlatList,
} from 'react-native';
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import ScreenHeader from '../components/ScreenHeader';
import {
  SettingsAnchor,
  SettingsScrollView,
} from '../components/Settings/SettingsAnchor';
import { getProfileViewDefault, getProfileViewReaderPref, type ProfileViewMode, type ProfileViewReaderPref } from '../libs/profileViewMode';
import Icon from '../components/ui/Icon';
import LoadErrorState from '../components/ui/LoadErrorState';
import GlassModal from '../components/ui/GlassModal';
import { SheetScrollView } from '../components/ui/DraggableSheet';
import PrimaryButton from '../components/ui/PrimaryButton';
import Avatar from '../components/common/Avatar';
import { useUser, useAuthState, useAuthActions } from '../context/AuthContext';
import { useGateToHome } from '../hooks/useGateToHome';
import { useProfileViewWriter } from '../hooks/useSaveProfileView';
import { apiClient, toastError } from '../libs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createLogger } from '../libs/logger';
import { openExternalLink } from '../libs/links.utils';
import { TV_APP_URL } from '../libs/tvApp';
import { AuthService } from '../services/auth.service';
import {
  acceptAllFollowRequests,
  rejectAllFollowRequests,
  allPendingFollowRequests,
  acceptFollowRequest,
  rejectFollowRequest,
  getAccount,
  type FollowRequestItem,
} from '../services/user.service';
import { getAvatarUrl } from '../libs/misc';
import { personName } from '../libs/person-name';
import { ScreenNames } from '../navigation/ScreenNames';
import { blockedAuthorCount, useBlockedAuthorsVersion } from '../libs/blocked-authors';
import BlockedAccountsModal from '../components/Settings/BlockedAccountsModal';
import MutedAccountsModal from '../components/Settings/MutedAccountsModal';
import HiddenAccountsModal from '../components/Settings/HiddenAccountsModal';
import NotInterestedAccountsModal from '../components/Settings/NotInterestedAccountsModal';
import CloseFriendsModal from '../components/Settings/CloseFriendsModal';
import KeywordFiltersModal from '../components/Settings/KeywordFiltersModal';
import { getAiScrapingPreference, type AiScrapingPreference } from '../libs/ai-scraping';
import { getShowOnline } from '../libs/online-presence';
import { getShowLastSeen } from '../libs/last-seen';
import { getShowListening } from '../libs/now-playing';
import { TV_TIPS_CUSTOMS_KEY, tvTipsOn } from '../libs/tv-tips';
import { AUTO_CHAPTERS_KEY, autoChaptersShown } from '../libs/auto-chapters';
import DataPortabilitySection from '../components/Settings/DataPortabilitySection';
import {
  SettingsOptionModal,
  SettingsSection,
  SettingsLinkRow,
  SettingsToggleRow,
  SettingTitle,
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
import SheetEmpty from '../components/ui/SheetEmpty';
import SheetTitle from '../components/ui/SheetTitle';

const logger = createLogger('PrivacySettings');

type FollowerVisibility = 'public' | 'counts-only' | 'hidden';
type PostVisibility = 'public' | 'private';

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
  // How many changes are on their way. They go one after the other, because each
  // sends the whole of `customs`; the switches stay free meanwhile.
  const [saves, setSaves] = useState(0);
  const saving = saves > 0;
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());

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
  // Which of the two answers is on its way: only that button turns.
  const [publicModalBusy, setPublicModalBusy] = useState<'accept' | 'decline' | null>(null);

  // Follow requests modal
  const [showRequestsModal, setShowRequestsModal] = useState(false);
  const [requests, setRequests] = useState<FollowRequestItem[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsFailed, setRequestsFailed] = useState(false);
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
  const [closeFriendsVisible, setCloseFriendsVisible] = useState(false);
  useBlockedAuthorsVersion();
  const blockedCount = blockedAuthorCount();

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

  // Two taps in a row: the second builds on the first, saved or not.
  const latestCustoms = useRef(customs);
  useEffect(() => { if (!saving) latestCustoms.current = customs; }, [customs, saving]);

  const optimisticPatch = useCallback(
    (updates: Record<string, any>) => {
      patchUser((prev: any) => ({ ...updates })).catch(() => {});
    },
    [patchUser]
  );

  // One save failed while another went through: ask what the account ended up with.
  const missed = useRef(false);
  useEffect(() => {
    if (saving || !missed.current) return;
    missed.current = false;
    void syncFromServer();
  }, [saving, syncFromServer]);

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
    setSaves((n) => n + 1);
    const mergedCustoms = customsUpdates ? { ...latestCustoms.current, ...customsUpdates } : undefined;
    if (mergedCustoms) latestCustoms.current = mergedCustoms;
    try {
      optimisticPatch(mergedCustoms ? { ...updates, customs: mergedCustoms } : updates);
      const sent = lastSave.current.then(() => AuthService.updateProfile(
        mergedCustoms ? { ...updates, customs: JSON.stringify(mergedCustoms) } : updates
      ));
      lastSave.current = sent.catch(() => {});
      await sent;
    } catch (error) {
      logger.error('Failed to update setting', error);
      toastError(error, t('settings.failedUpdateSetting'));
      // Back to what the account really has: the switches follow it once nothing is on its way.
      missed.current = true;
      const { hideFollowers, isPrivate, hideBadgeAndBalance } = initial;
      optimisticPatch({ hideFollowers, isPrivate, hideBadgeAndBalance, customs });
    } finally {
      setSaves((n) => n - 1);
    }
  }, [optimisticPatch, initial, customs, t]);

  const checkingRequests = useRef(false);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const handleTogglePrivate = useCallback(async (value: boolean) => {
    if (checkingRequests.current) return;
    if (!value && isPrivate) {
      checkingRequests.current = true;
      try {
        const pending = await allPendingFollowRequests();
        if (pending.length) {
          setPendingIds(pending.map(row => row.requestId));
          setShowPublicModal(true);
          return;
        }
      } catch (error) {
        toastError(error, t('settings.failedUpdateSetting'));
        return;
      } finally {
        checkingRequests.current = false;
      }
    }
    setIsPrivate(value);
    saveSetting({ isPrivate: value });
  }, [saveSetting, isPrivate, t]);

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
    setSaves((n) => n + 1);
    try {
      await writeProfileView(defaultProfileView ? { defaultProfileView, profileViewOthers } : { profileViewOthers });
    } catch (error) {
      toastError(error, t('settings.failedUpdateSetting'));
    } finally {
      setSaves((n) => n - 1);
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

  const pendingCount = showPublicModal ? pendingIds.length : ((user as any)?.pendingFollowRequests || 0);

  const handleAcceptAllAndGoPublic = useCallback(async () => {
    setPublicModalBusy('accept');
    try {
      await acceptAllFollowRequests(pendingIds);
      patchUser({ pendingFollowRequests: 0 });
      setShowPublicModal(false);
      setIsPrivate(false);
      await saveSetting({ isPrivate: false });
    } catch (error) {
      toastError(error, t('settings.failedAcceptRequests'));
    } finally {
      setPublicModalBusy(null);
    }
  }, [saveSetting, patchUser, pendingIds, t]);

  const handleRejectAllAndGoPublic = useCallback(async () => {
    setPublicModalBusy('decline');
    try {
      await rejectAllFollowRequests(pendingIds);
      patchUser({ pendingFollowRequests: 0 });
      setShowPublicModal(false);
      setIsPrivate(false);
      await saveSetting({ isPrivate: false });
    } catch (error) {
      toastError(error, t('settings.failedRejectRequests'));
    } finally {
      setPublicModalBusy(null);
    }
  }, [saveSetting, patchUser, pendingIds, t]);

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    setRequestsFailed(false);
    try {
      setRequests(await allPendingFollowRequests());
    } catch {
      setRequestsFailed(true);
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
          <LoadErrorState art="settings" onRetry={retryLoad} />
        ) : (
          <SettingsScrollView className="flex-1">
            <PageContentSkeleton shape="controls" count={9} style={{ paddingHorizontal: 0 }} />
          </SettingsScrollView>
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
              <SettingsToggleRow
                icon="Lock"
                label={t('settings.privateAccount')}
                description={t('settings.privateAccountOnlyFollowers')}
                value={isPrivate} onValueChange={handleTogglePrivate}
              />
              <SettingsToggleRow
                icon="EyeOff"
                label={t('settings.hideBadgeAndBalance')}
                description={t('settings.hideBadgeAndBalanceDesc')}
                value={hideBadgeAndBalance} onValueChange={handleTogglePrivateBalance}
              />
              <ActivityPrivacyToggle address={userAddressKey} />
              {hideBadgeAndBalance && (
                <View
                  accessibilityRole="alert"
                  className="mb-2 px-4 pb-1"
                >
                  <Text className="text-xs leading-5" style={{ color: '#F87171' }}>
                    {t('settings.tipsOffNote')}
                  </Text>
                </View>
              )}
              <SettingsAnchor id="show-online">
                <SettingsToggleRow icon="Radio" label={t('settings.showOnline')} value={showOnline} onValueChange={handleToggleShowOnline} />
              </SettingsAnchor>
              <SettingsAnchor id="show-last-seen">
                <SettingsToggleRow icon="History" label={t('settings.showLastSeen')} value={showLastSeen} onValueChange={handleToggleShowLastSeen} />
              </SettingsAnchor>
              <SettingsAnchor id="show-listening">
                <SettingsToggleRow
                  icon="Music"
                  label={t('settings.showListening')}
                  value={showListening} onValueChange={handleToggleShowListening}
                />
              </SettingsAnchor>
              <SettingsAnchor id="auto-chapters">
                <SettingsToggleRow
                  icon="ListVideo"
                  label={t('settings.autoChapters')}
                  value={autoChapters} onValueChange={handleToggleAutoChapters}
                />
              </SettingsAnchor>
              <SettingsAnchor id="show-likes">
                <SettingsToggleRow icon="Heart" label={t('settings.showLikes')} value={showLikes} onValueChange={handleToggleShowLikes} />
              </SettingsAnchor>
              <SettingsAnchor id="tip-name">
                <SettingsToggleRow
                  icon="Coins"
                  label={t('settings.showTipName')}
                  info={t('settings.showTipNameDesc')}
                  value={showTipName} onValueChange={handleToggleShowTipName}
                />
              </SettingsAnchor>
              <SettingsAnchor id="show-dislikes">
                <SettingsToggleRow
                  icon="ThumbsDown"
                  label={t('settings.showDislikes')}
                  value={showDislikes} onValueChange={handleToggleShowDislikes}
                />
              </SettingsAnchor>
              <SettingsAnchor id="show-replies">
                <SettingsToggleRow icon="Reply" label={t('settings.showReplies')} value={showReplies} onValueChange={handleToggleShowReplies} />
              </SettingsAnchor>
              <SettingsAnchor id="show-visits">
                <SettingsToggleRow icon="Eye" label={t('settings.showVisits')} value={showVisits} onValueChange={handleToggleShowVisits} />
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
            <Text className="mt-3 text-theme-neutrals-300 text-xs leading-5">
              {t('settings.onChainPublicWarning')}
            </Text>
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
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name="Eye" size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <Text className="text-white text-base leading-5 font-medium">{t('settings.defaultPostVisibility')}</Text>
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
                testID="settings-default-license"
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name="CreativeCommons" size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <SettingTitle label={t('postLicense.default')} />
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
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name="LayoutGrid" size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <SettingTitle label={t('settings.defaultProfileTab')} />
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
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name={defaultProfileView === 'list' ? 'List' : 'LayoutGrid'} size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <SettingTitle label={t('settings.defaultProfileView')} />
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
              >
                <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                  <Icon name={readerProfileView === 'list' ? 'List' : 'LayoutGrid'} size={20} color="#8B8D90" />
                </View>
                <View className="flex-1 mr-2">
                  <SettingTitle label={t('settings.readerProfileView')} />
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
              <SettingsToggleRow
                icon="Bot"
                label={t('settings.aiScraping.label')}
                info={aiScraping === 'allow' ? t('settings.aiScraping.hintAllow') : t('settings.aiScraping.hintDeny')}
                value={aiScraping === 'allow'} onValueChange={handleToggleAiScraping}
              />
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
              <SettingsToggleRow
                icon="Users"
                label={t('settings.showFollowersList')}
                value={followLists.followers} onValueChange={(v: boolean) => handleFollowListToggle('followers', v)}
              />
              <SettingsToggleRow
                icon="UserCheck"
                label={t('settings.showFollowingList')}
                value={followLists.following} onValueChange={(v: boolean) => handleFollowListToggle('following', v)}
              />
              <SettingsToggleRow
                icon="Hash"
                label={t('settings.showFollowCounts')}
                value={followLists.counts} onValueChange={(v: boolean) => handleFollowListToggle('counts', v)}
              />
            </View>
          </View>
        </SettingsAnchor>

        {/* Who may duet, stitch or react to your videos — web's Remixes rows. */}
        <RemixPermissionsSection address={userAddressKey} />

        {/* Streamer level + stream pet cards under your profile (Requests c131a094). */}
        <ProfileCardsSection />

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
                icon="UserPlus"
                label={t('settings.showAsNewMember', 'Show me as a new member')}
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
            onPress={() => navigation?.navigate(ScreenNames.ActiveSessions)}
          />
          <Divider />
          {/* Sits with Active sessions because it is the same subject: other
              devices signed into this account. */}
          <SettingsLinkRow
            icon="Tv"
            label={t('settings.signInTv')}
            onPress={() => navigation?.navigate(ScreenNames.SignInTv)}
          />
          <Divider />
          <SettingsLinkRow
            icon="Tv"
            label={t('settings.tvApp')}
            onPress={() => { void openExternalLink(TV_APP_URL); }}
          />
          <Divider />
          <SettingsLinkRow
            icon="Tv"
            label={t('settings.tvRequests')}
            onPress={() => navigation?.navigate(ScreenNames.TvRequests)}
          />
          <Divider />
          <SettingsAnchor id="tv-tips">
            <SettingsToggleRow
              icon="Tv"
              label={t('settings.tvTips')}
              info={t('settings.tvTipsDesc')}
              value={tvTips}
              onValueChange={handleToggleTvTips}
            />
          </SettingsAnchor>
          <Divider />
          <SettingsLinkRow
            icon="Star"
            label={t('stories.closeFriends')}
            onPress={() => setCloseFriendsVisible(true)}
          />
          <Divider />
          <SettingsLinkRow
            icon="EyeOff"
            label={t('hiddenAccounts.title')}
            onPress={() => setHiddenModalVisible(true)}
          />
          <Divider />
          <SettingsLinkRow
            icon="Funnel"
            label={t('keywordFilters.title')}
            onPress={() => setMutedWordsVisible(true)}
          />
        </SettingsSection>

        {/* Your data — web's Extract Data row. */}
        <SettingsAnchor id="your-data">
          <DataPortabilitySection />
        </SettingsAnchor>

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

      <CloseFriendsModal visible={closeFriendsVisible} onClose={() => setCloseFriendsVisible(false)} />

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
          <Text className="text-white font-bold text-lg text-center mb-2">
            {t('settings.switchToPublicTitle')}
          </Text>
          <Text className="text-theme-neutrals-300 text-sm text-center leading-5 mb-5">
            {pendingCount === 1
              ? t('settings.pendingFollowRequestSingular', { count: pendingCount })
              : t('settings.pendingFollowRequestPlural', { count: pendingCount })}
          </Text>
          <View className="gap-2">
            <PrimaryButton
              title={t('settings.acceptAllGoPublic')}
              onPress={handleAcceptAllAndGoPublic}
              loading={publicModalBusy === 'accept'}
              disabled={!!publicModalBusy}
            />
            <PrimaryButton
              neutral
              title={t('settings.declineAllGoPublic')}
              onPress={handleRejectAllAndGoPublic}
              loading={publicModalBusy === 'decline'}
              disabled={!!publicModalBusy}
            />
            <TouchableOpacity
              onPress={() => setShowPublicModal(false)}
              disabled={!!publicModalBusy}
              accessibilityRole="button"
              className="h-11 items-center justify-center"
              activeOpacity={0.7}
            >
              <Text className="text-theme-neutrals-300 font-medium text-sm">{t('common.cancel')}</Text>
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
        <View className="flex-1 pt-2">
          <SheetTitle>{t('settings.followRequests')}</SheetTitle>
          {requestsFailed && requests.length === 0 ? (
            <LoadErrorState onRetry={loadRequests} />
          ) : requestsLoading && requests.length === 0 ? (
            <View className="px-5"><PageContentSkeleton shape="rows" section style={{ paddingHorizontal: 0 }} /></View>
          ) : requests.length === 0 ? (
            <SheetEmpty icon="accounts" text={t('settings.noPendingRequests')} />
          ) : (
            <FlatList
              renderScrollComponent={(props) => <SheetScrollView {...props} />}
              data={requests}
              keyExtractor={item => item.requestId}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16 }}
              renderItem={({ item }) => {
                const busy = processingId === item.requestId;
                const name = personName(item.user);
                return (
                  <View className="flex-row items-center py-2 gap-3">
                    <Avatar uri={getAvatarUrl(item.user.avatarImageUrl)} size={40} name={name} />
                    <View className="flex-1">
                      <Text className="text-white text-base leading-5 font-medium" numberOfLines={1}>
                        {name}
                      </Text>
                      {!!item.user.displayName && !!item.user.username && (
                        <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>@{item.user.username}</Text>
                      )}
                    </View>
                    {busy ? (
                      <ActivityIndicator size="small" color="#F4F4F5" />
                    ) : (
                      <View className="flex-row gap-2">
                        <PrimaryButton size="sm" title={t('settings.accept')} onPress={() => handleAcceptOne(item.requestId)} />
                        <PrimaryButton size="sm" neutral title={t('settings.decline')} onPress={() => handleRejectOne(item.requestId)} />
                      </View>
                    )}
                  </View>
                );
              }}
            />
          )}
        </View>
      </GlassModal>


      <SettingsOptionModal
        visible={showPostVisModal}
        onClose={() => setShowPostVisModal(false)}
        title={t('settings.defaultPostVisibility')}
        value={defaultPostVisibility}
        options={[
          { value: 'public', label: t('settings.public'), description: t('settings.publicPostsDesc') },
          { value: 'private', label: t('settings.private'), description: t('settings.privatePostsDesc') },
        ]}
        onSelect={(value) => handlePostVisChange(value as PostVisibility)}
      />

      <SettingsOptionModal
        visible={showLicenseModal}
        onClose={() => setShowLicenseModal(false)}
        title={t('postLicense.default')}
        value={defaultLicense}
        options={POST_LICENSES.map((id) => ({
          value: id,
          label: id === 'all-rights-reserved' ? t('postLicense.allRightsReserved') : CC_LICENSE_NAMES[id],
          description: t(`postLicense.desc.${id}`),
        }))}
        onSelect={(value) => handleLicenseChange(value as PostLicense)}
        maxHeight="70%"
      />

      <SettingsOptionModal
        visible={showProfileTabModal}
        onClose={() => setShowProfileTabModal(false)}
        title={t('settings.defaultProfileTab')}
        value={defaultProfileTab}
        options={PROFILE_DEFAULT_TAB_OPTIONS}
        onSelect={(value) => handleProfileTabChange(value as ProfileDefaultTab)}
        maxHeight="70%"
      />

      <SettingsOptionModal
        visible={showProfileViewModal}
        onClose={() => setShowProfileViewModal(false)}
        title={t('settings.defaultProfileView')}
        value={defaultProfileView}
        options={[
          { value: 'grid', icon: 'LayoutGrid', label: t('profile.viewGrid') },
          { value: 'list', icon: 'List', label: t('profile.viewList') },
        ]}
        onSelect={(value) => handleProfileViewChange(value as ProfileViewMode)}
      />

      <SettingsOptionModal
        visible={showReaderViewModal}
        onClose={() => setShowReaderViewModal(false)}
        title={t('settings.readerProfileView')}
        value={readerProfileView}
        options={[
          { value: 'owner', icon: 'Users', label: t('settings.readerProfileViewOwner') },
          { value: 'grid', icon: 'LayoutGrid', label: t('profile.viewGrid') },
          { value: 'list', icon: 'List', label: t('profile.viewList') },
        ]}
        onSelect={(value) => handleReaderViewChange(value as ProfileViewReaderPref)}
      />
    </View>
  );
};

export default PrivacySettingsScreen;

function ActivityPrivacyToggle({ address }: { address: string }) {
  const { t } = useTranslation();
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
  return (
    <SettingsToggleRow
      icon="EyeOff"
      label={t('settings.activityPrivacy', 'Hide transactions from Activity')}
      info={t('settings.activityPrivacyHelp', 'Hide past and future transactions from the public Activity feed. On-chain records stay public.')}
      value={preference.data.hidden}
      onValueChange={(hidden) => save.mutate(hidden)}
      disabled={save.isPending || preference.isFetching}
    />
  );
}
