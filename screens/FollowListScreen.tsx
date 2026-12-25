import { recordAcceptedFollow } from '../libs/accepted-follow-requests';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from "../hooks/useSearchFieldMaterial";
import ThemePanel from '../components/ui/ThemePanel';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Keyboard,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { DeHubLoader } from "../components/DeHubLoader";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useRoute, RouteProp, useNavigation } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ScreenNames } from "../navigation/ScreenNames";
import { useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import {
  getFollowList,
  FollowListItem,
  GetFollowListParams,
  FollowListResponse,
  getFollowRequests,
  acceptFollowRequest,
  rejectFollowRequest,
  FollowRequestItem,
  removeFollower,
  followUser,
  followUsersBatch,
  FollowBatchResult,
  unfollowUser,
  getNetworkCounts,
  type NetworkCounts,
} from "../services/user.service";
import { muteUser, unmuteUser } from "../services/mute.service";
import { blockUser } from "../services/block.service";
import ReportModal from "../components/common/ReportModal";
import NetworkPersonSheet, { type NetworkPersonAction } from "../components/Follow/NetworkPersonSheet";
import NetworkLists, { type NetworkSort } from "../components/Follow/NetworkLists";
import { useFollowGroups, FAVORITES_GROUP_ID, type FollowGroup } from "../libs/follow-groups";
import { PageTabs } from "../components/page/PageKit";
import { formatCount } from "../libs/format-count";
import { getAvatarUrl } from "../libs/misc";
import { truncate } from "../libs/strings.util";
import Avatar from "../components/common/Avatar";
import UserBadge from "../components/common/UserBadge";
import { PremiumMark } from "../components/Premium/PremiumMark";
import SwipeableRow, { type SwipeAction } from "../components/common/SwipeableRow";
import ScreenHeader from "../components/ScreenHeader";
import GlassFollowButton from "../components/ui/GlassFollowButton";
import { reportActionError } from "../libs/error-feedback";
import AccentButtonGradient from "../components/ui/AccentButtonGradient";
import GlassModal from "../components/ui/GlassModal";
import { FIELD_TEXT } from "../theme/inputs";
import { useAppTheme } from "../context/ThemeContext";
import { useFlatStyles } from "../components/page/openPage";
import { MINIMAL_HAIRLINE, MINIMAL_WASH } from "../theme/minimal";
import LoadErrorState from "../components/ui/LoadErrorState";
import Icon from "../components/ui/Icon";
import { FollowBackAllButton, FollowBackAllSheet, type FollowBackAllStage } from "../components/Follow/FollowBackAllSheet";
import { playFollowBackChime, preloadFollowBackChime } from "../libs/follow-back-chime";
import { haptic } from "../libs/haptics";
import { toastError, toastInfo, toastWithAction } from "../libs/toast";
import { holdPerson } from "../libs/item-menu";

type RouteParams = {
  FollowList: {
    address: string;
    username?: string;
    initialTab?: "friends" | "followers" | "following" | "requests" | "lists";
    hideFollowers?: boolean;
    /** Each list can be hidden on its own (customs.followersListVisibility / followingListVisibility). */
    hideFollowersList?: boolean;
    hideFollowingList?: boolean;
    isOwnProfile?: boolean;
    /** Opened from a grouped follow notification: how many followers are new. */
    newCount?: number;
    /** Usernames the notification named, so they are marked wherever they sort. */
    newUsernames?: string[];
  };
};

type TabKey = "friends" | "following" | "followers" | "requests" | "lists";
type SortOption = NetworkSort;
type ListFilter = "all" | "notFollowingBack" | "notFollowedBack";
/** Same key as web, so the pick is remembered per device. */
const SORT_STORAGE_KEY = "riftn.networkSort.v1";
const SORT_KEYS: SortOption[] = ["recent", "oldest", "joined", "az", "za"];
/** @riftn: every member follows it, so its followers open on the earliest members. */
const OFFICIAL_ACCOUNT_ADDRESS = "0x06da979225262715ed57449d0573329a1e685140";

/** What the viewer's own relationship to a listed account is. */
interface Relationship {
  isFollowing: boolean;
  followsYou: boolean;
  isPending: boolean;
}

const SORT_OPTIONS: { key: SortOption; labelKey: string; icon: string }[] = [
  { key: "recent", labelKey: "network.sortRecent", icon: "time-outline" },
  { key: "oldest", labelKey: "network.sortOldest", icon: "hourglass-outline" },
  { key: "joined", labelKey: "network.sortJoined", icon: "calendar-outline" },
  { key: "az", labelKey: "network.sortAz", icon: "text-outline" },
  { key: "za", labelKey: "network.sortZa", icon: "text-outline" },
];

const PAGE_LIMIT = 20;

// Fallback only. The API stamps every row with isFollowing/followsYou for the
// authenticated viewer; if it ever answers without them we page the viewer's
// own following list instead, capped so a phone never fires more than this.
const FALLBACK_PAGES = 3;
const FALLBACK_PAGE_SIZE = 100;
const FOLLOW_BACK_ALL_REVEAL_THRESHOLD = 2;
const BULK_FOLLOW_CONCURRENCY = 4;
const BULK_FOLLOW_BATCH_SIZE = 50;

const lower = (value?: string | null) => (value || "").toLowerCase();

interface FollowUserRowProps {
  item: FollowListItem;
  relationship?: Relationship;
  isSelf: boolean;
  showFollowButton: boolean;
  onPress: (address: string) => void;
  onToggleFollow: (item: FollowListItem) => void;
  onLongPress?: (address: string) => void;
  /** Offer "Unfollow" on the row's left swipe (your own following list). */
  allowSwipeUnfollow?: boolean;
  /** One of the new followers a grouped notification was about. */
  isNew?: boolean;
  /** Show "Follows you" (off where everyone in the list follows you). */
  showFollowsYou?: boolean;
  /** Opens the row's ⋮ drawer. */
  onMore?: (item: FollowListItem) => void;
}

const FollowUserRow: React.FC<FollowUserRowProps> = React.memo(
  ({ item, relationship, isSelf, showFollowButton, onPress, onToggleFollow, onLongPress, allowSwipeUnfollow, isNew, showFollowsYou = true, onMore }) => {
    const { t } = useTranslation();
    const { isMinimal } = useAppTheme();
    const user = item.user;
    const displayName = user.displayName || user.username || truncate(user.address, 12, "..");
    const avatarUrl = getAvatarUrl(user.avatarImageUrl);
    const hasUsername = !!user.username;

    const handlePress = useCallback(() => {
      onPress(user.address);
    }, [onPress, user.address]);

    const handleLongPress = useCallback(() => {
      onLongPress?.(user.address);
    }, [onLongPress, user.address]);

    const handleFollow = useCallback(() => {
      onToggleFollow(item);
    }, [onToggleFollow, item]);

    const handleMore = useCallback(() => {
      onMore?.(item);
    }, [onMore, item]);

    /*
     * Removing a follower and unfollowing someone are the two things people
     * come to these lists to do, and until now the first one was hidden behind
     * a long press. The swipe is the discoverable route; the long press stays.
     */
    const swipeActions = useMemo<SwipeAction[]>(() => {
      if (isSelf) return [];
      if (onLongPress) {
        return [
          {
            key: "remove",
            label: t("follow.remove"),
            icon: "person-remove-outline",
            color: "#DC2626",
            onPress: () => onLongPress(user.address),
          },
        ];
      }
      if (allowSwipeUnfollow && relationship?.isFollowing) {
        return [
          {
            key: "unfollow",
            label: t("profileOptions.unfollow"),
            icon: "person-remove-outline",
            color: "#DC2626",
            onPress: () => onToggleFollow(item),
          },
        ];
      }
      return [];
    }, [isSelf, onLongPress, allowSwipeUnfollow, relationship?.isFollowing, user.address, onToggleFollow, item, t]);

    return (
      <SwipeableRow actions={swipeActions} backgroundClassName="bg-theme-background">
      <TouchableOpacity
        onPress={handlePress}
        onLongPress={onLongPress ? handleLongPress : () => holdPerson(user, handlePress)}
        delayLongPress={350}
        activeOpacity={0.6}
        className="flex-row items-center pl-4 pr-2 py-2.5"
        style={isNew ? { backgroundColor: isMinimal ? MINIMAL_WASH : 'rgba(255,255,255,0.08)' } : undefined}
      >
        {/* Rounded square, the same shape avatars take everywhere else in both
            apps. This row used to wrap it in a circular ring, which left a
            squared image sitting inside a circle. */}
        <Avatar uri={avatarUrl} size={44} name={displayName} />

        {/* Compact: name, then @handle and "Follows you" on one line. */}
        <View className="flex-1 ml-3 mr-2">
          <View className="flex-row items-center">
            <Text className="text-white font-semibold text-[15px] flex-shrink" style={{ lineHeight: 20 }} numberOfLines={1}>
              {displayName}
            </Text>
            <PremiumMark address={user.address} size={15} style={{ height: 20, marginLeft: 3 }}>
              <UserBadge user={user} size={15} lineHeight={20} />
            </PremiumMark>
          </View>
          <View className="flex-row items-center mt-0.5">
            {isNew && (
              <View
                className="rounded px-1.5 py-0.5 mr-2"
                style={{ borderWidth: 1, borderColor: "rgba(255,255,255,0.6)" }}
              >
                <Text className="text-white text-[10px] font-semibold">
                  {t("follow.new")}
                </Text>
              </View>
            )}
            {hasUsername && (
              <Text className="text-theme-neutrals-400 text-[13px] flex-shrink" numberOfLines={1}>
                @{user.username}
              </Text>
            )}
            {showFollowsYou && relationship?.followsYou && !isSelf && (
              <View className="bg-theme-neutrals-800 rounded px-1.5 py-0.5 ml-2">
                <Text className="text-theme-neutrals-300 text-[10px] font-medium">
                  {t("follow.followsYou")}
                </Text>
              </View>
            )}
          </View>
        </View>

        {showFollowButton && !isSelf ? (
          <GlassFollowButton
            isFollowing={!!relationship?.isFollowing}
            isPending={!!relationship?.isPending}
            isLoading={false}
            followsYou={!!relationship?.followsYou}
            onPress={handleFollow}
            style={{ minWidth: 88 }}
          />
        ) : !onMore ? (
          <Ionicons name="chevron-forward" size={20} color="#A1A1AA" />
        ) : null}
        {onMore && !isSelf ? (
          <TouchableOpacity
            onPress={handleMore}
            accessibilityRole="button"
            accessibilityLabel={t("network.moreFor", { name: displayName })}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            style={{ width: 36, height: 44, alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <Ionicons name="ellipsis-vertical" size={18} color="#A1A1AA" />
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>
      </SwipeableRow>
    );
  }
);

interface FollowRequestRowProps {
  item: FollowRequestItem;
  onAccept: (item: FollowRequestItem) => void;
  onReject: (item: FollowRequestItem) => void;
  onPress: (address: string) => void;
}

const FollowRequestRow: React.FC<FollowRequestRowProps> = React.memo(
  ({ item, onAccept, onReject, onPress }) => {
    const { t } = useTranslation();
    const displayName = item.user.displayName || item.user.username || truncate(item.user.address, 12, "..");
    const avatarUrl = getAvatarUrl(item.user.avatarImageUrl);

    const handlePress = useCallback(() => {
      onPress(item.user.address);
    }, [onPress, item.user.address]);

    const handleAccept = useCallback(() => {
      onAccept(item);
    }, [onAccept, item]);

    const handleReject = useCallback(() => {
      onReject(item);
    }, [onReject, item]);

    return (
      <View className="flex-row items-center px-4 py-3">
        <TouchableOpacity activeOpacity={0.6} onPress={handlePress}>
          <Avatar uri={avatarUrl} size={48} name={displayName} />
        </TouchableOpacity>

        <TouchableOpacity className="flex-1 ml-3 mr-3" activeOpacity={0.6} onPress={handlePress}>
          <View className="flex-row items-center">
            <Text className="text-white font-semibold text-[15px] flex-shrink" style={{ lineHeight: 20 }} numberOfLines={2}>
              {displayName}
            </Text>
            <PremiumMark address={item.user.address} size={15} style={{ height: 20, marginLeft: 3 }}>
              <UserBadge user={item.user} size={15} lineHeight={20} />
            </PremiumMark>
          </View>
          {item.user.username && (
            <Text className="text-theme-neutrals-400 text-[13px] mt-0.5" numberOfLines={1}>
              @{item.user.username}
            </Text>
          )}
        </TouchableOpacity>

        <View className="flex-row items-center gap-2">
          <AccentButtonGradient style={{ borderRadius: 8 }}>
            <TouchableOpacity
              onPress={handleAccept}
              className="px-4 py-2"
              style={{ backgroundColor: 'transparent' }}
              activeOpacity={0.85}
            >
              <Text className="text-white text-xs font-semibold">{t("follow.accept")}</Text>
            </TouchableOpacity>
          </AccentButtonGradient>
          <TouchableOpacity
            onPress={handleReject}
            className="bg-theme-neutrals-800 px-4 py-2 rounded-lg"
            activeOpacity={0.85}
          >
            <Text className="text-gray-400 text-xs font-semibold">{t("follow.decline")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
);

const HiddenFollowersMessage: React.FC<{ username?: string }> = ({ username }) => {
  const { t } = useTranslation();
  const { tile } = useFlatStyles();
  return (
    <View className="flex-1 items-center justify-center px-8">
      <ThemePanel className="bg-theme-neutrals-800/50 rounded-2xl p-6 mb-6" style={tile}>
        <Ionicons name="lock-closed" size={48} color="#A1A1AA" />
      </ThemePanel>
      <Text className="text-white text-xl font-bold text-center mb-2">
        {t("follow.privateTitle")}
      </Text>
      <Text className="text-gray-400 text-center text-base leading-6">
        {username
          ? t("follow.privateBody", { name: `@${username}` })
          : t("follow.privateBodyGeneric")}
      </Text>
    </View>
  );
};

const FollowListScreen: React.FC = () => {
  const { t } = useTranslation();
  const { isMinimal } = useAppTheme();
  const route = useRoute<RouteProp<RouteParams, "FollowList">>();
  const authUser = useUser();
  const { showUserProfile } = useUserProfileSheet();
  const navigation = useNavigation<any>();

  const {
    address,
    username,
    initialTab = "followers",
    hideFollowers = false,
    hideFollowersList = false,
    hideFollowingList = false,
    isOwnProfile = false,
    newCount = 0,
    newUsernames,
  } = route.params;

  const viewerAddress = authUser?.address;

  // Determine if we can show the list
  const isOwner = isOwnProfile || lower(authUser?.address) === lower(address);

  const isPrivateForTab = authUser?.isPrivate === true;
  const [activeTab, setActiveTab] = useState<TabKey>(
    (initialTab === "requests" && !(isOwner && isPrivateForTab)) || (initialTab === "lists" && !isOwner)
      ? "followers"
      : initialTab as TabKey
  );
  const tabHidden = activeTab === "followers"
    ? hideFollowersList
    : activeTab === "following"
      ? hideFollowingList
      : activeTab === "friends"
        ? hideFollowersList || hideFollowingList
        : false;
  const canViewList = isOwner || (!hideFollowers && !tabHidden);
  const [searchQuery, setSearchQuery] = useSurfaceDraft("screens/FollowListScreen.tsx:searchQuery", "");
  const searchMaterial = useSearchFieldMaterial(true);
  const { tile } = useFlatStyles();
  const isOfficialAccount = lower(address) === OFFICIAL_ACCOUNT_ADDRESS;
  const [sortOption, setSortOption] = useState<SortOption>(
    isOfficialAccount && activeTab === "followers" ? "oldest" : "recent"
  );
  // The last sort picked on this device (web keeps the same key).
  useEffect(() => {
    if (isOfficialAccount) return;
    AsyncStorage.getItem(SORT_STORAGE_KEY)
      .then((saved) => {
        if (saved && (SORT_KEYS as string[]).includes(saved)) setSortOption(saved as SortOption);
      })
      .catch(() => {});
  }, [isOfficialAccount]);
  useEffect(() => {
    if (isOfficialAccount) setSortOption(activeTab === "followers" ? "oldest" : "recent");
  }, [isOfficialAccount, activeTab]);
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [counts, setCounts] = useState<NetworkCounts | null>(null);
  const [menuPerson, setMenuPerson] = useState<FollowListItem | null>(null);
  const [reportTarget, setReportTarget] = useState<{ address: string; name: string } | null>(null);
  const [openList, setOpenList] = useState<FollowGroup | null>(null);
  const [hiddenRows, setHiddenRows] = useState<Set<string>>(() => new Set());
  const { groups, createGroup, renameGroup, deleteGroup, toggleMember, addMembers, removeMembers, toggleFavorite, moveGroup } =
    useFollowGroups(isOwner ? viewerAddress : null);
  const [showSortPicker, setShowSortPicker] = useState(false);

  const [data, setData] = useState<FollowListItem[]>([]);
  const [loading, setLoading] = useState(true);
  // First-page fetch failed — shown instead of the "no followers" empty state.
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [showFollowBackAll, setShowFollowBackAll] = useState(false);
  const [isFollowingBackAll, setIsFollowingBackAll] = useState(false);
  const [bulkFollowProgress, setBulkFollowProgress] = useState({ completed: 0, total: 0 });
  const [isFindingFollowBacks, setIsFindingFollowBacks] = useState(false);
  const [followBackSheet, setFollowBackSheet] = useState<{
    stage: FollowBackAllStage;
    candidates: FollowListItem[];
    followed: number;
    failed: number;
  } | null>(null);
  // The shake + chime play once each time the button first shows, not per render.
  const [followBackNudgeKey, setFollowBackNudgeKey] = useState(0);
  const followBackAnnouncedRef = useRef(false);
  /** Whether the confirm drawer is still up; closing it mid-run only hides it. */
  const followBackSheetOpenRef = useRef(false);
  const dataRef = useRef<FollowListItem[]>([]);
  const hasMoreRef = useRef(true);

  // Viewer's own relationship to each listed account, keyed by lowercased address.
  const [relationships, setRelationships] = useState<Record<string, Relationship>>({});
  const followingSetRef = useRef<Set<string> | null>(null);
  // Read by the follow handler so it can stay identity-stable. A handler that
  // closes over the maps is rebuilt on every toggle, which re-renders every
  // memoised row in the list instead of the one that changed.
  const relationshipsRef = useRef(relationships);
  relationshipsRef.current = relationships;
  dataRef.current = data;
  hasMoreRef.current = hasMore;
  // Follow taps never wait on the server. The row shows what was tapped at
  // once; `desiredFollowRef` holds the state the person last asked for and
  // `inFlightFollowRef` the rows with a call out, so a second tap while one is
  // in flight is queued instead of ignored, and only the last answer counts.
  const desiredFollowRef = useRef<Record<string, boolean>>({});
  const inFlightFollowRef = useRef<Set<string>>(new Set());
  // Rows "Follow back all" is sending right now; single taps wait for it.
  const bulkFollowRef = useRef<Set<string>>(new Set());
  const followBackStreakRef = useRef(0);

  // Follow requests state
  const [requestsData, setRequestsData] = useState<FollowRequestItem[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsRefreshing, setRequestsRefreshing] = useState(false);
  const [requestsPage, setRequestsPage] = useState(1);
  const [requestsHasMore, setRequestsHasMore] = useState(true);
  const [requestsLoadingMore, setRequestsLoadingMore] = useState(false);
  const [requestsCount, setRequestsCount] = useState(authUser?.pendingFollowRequests || 0);

  // Remove follower modal state
  const [removeTarget, setRemoveTarget] = useState<{ address: string; displayName: string } | null>(null);

  const isOwnFollowingList = isOwner && activeTab === "following";
  const isOwnFollowersList = isOwner && activeTab === "followers";
  const isOwnFriendsList = isOwner && activeTab === "friends";

  // Tab counts. Refreshed a moment after anything that changes them.
  const loadCounts = useCallback(() => {
    getNetworkCounts(address)
      .then(setCounts)
      .catch((error) => console.warn("[FollowListScreen] network counts failed:", error));
  }, [address]);
  useEffect(() => { loadCounts(); }, [loadCounts]);
  const countsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshCountsSoon = useCallback(() => {
    if (countsTimerRef.current) clearTimeout(countsTimerRef.current);
    countsTimerRef.current = setTimeout(loadCounts, 800);
  }, [loadCounts]);
  useEffect(() => () => {
    if (countsTimerRef.current) clearTimeout(countsTimerRef.current);
  }, []);
  // Decode the chime before it is needed, so it plays on the tap that earns it.
  useEffect(() => {
    if (isOwnFollowersList) preloadFollowBackChime();
  }, [isOwnFollowersList]);

  // Build tabs dynamically — only show "Requests" for own private profile
  const isPrivateAccount = authUser?.isPrivate === true;
  const tabs = useMemo(() => {
    const base: { key: TabKey | "notFollowingBack"; label: string; count?: number | null }[] = [
      { key: "friends", label: t("network.friends"), count: counts?.friends },
      { key: "following", label: t("follow.following"), count: counts?.following },
      { key: "followers", label: t("follow.followers"), count: counts?.followers },
    ];
    if (isOwner) {
      // Friends are mutual follows, so the difference covers every page.
      const count = typeof counts?.following === "number" && typeof counts.friends === "number"
        ? Math.max(0, counts.following - counts.friends)
        : null;
      base.push({ key: "notFollowingBack", label: t("network.notFollowingBack"), count });
    }
    if (isOwner && isPrivateAccount) {
      base.push({ key: "requests", label: t("follow.requests") });
    }
    if (isOwner) {
      base.push({ key: "lists", label: t("network.lists"), count: groups.length });
    }
    return base;
  }, [isOwner, isPrivateAccount, counts, groups.length, t]);

  // Debounce search
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const getSortParams = useCallback((sort: SortOption): { sortBy?: 'createdAt' | 'username' | 'displayName' | 'joined'; sortOrder?: "asc" | "desc" } => {
    switch (sort) {
      case "recent":
        return { sortBy: "createdAt", sortOrder: "desc" };
      case "oldest":
        return { sortBy: "createdAt", sortOrder: "asc" };
      case "joined":
        return { sortBy: "joined", sortOrder: "desc" };
      case "az":
        return { sortBy: "displayName", sortOrder: "asc" };
      case "za":
        return { sortBy: "displayName", sortOrder: "desc" };
      default:
        return {};
    }
  }, []);

  /**
   * Older API builds answer the follow list with profile fields only. Rather
   * than one is_following call per visible row, page the viewer's own following
   * list once per screen and reuse it. Capped: this is a stopgap, not the path.
   */
  const ensureFollowingSet = useCallback(async (): Promise<Set<string>> => {
    if (followingSetRef.current) return followingSetRef.current;
    const set = new Set<string>();
    if (!viewerAddress) {
      followingSetRef.current = set;
      return set;
    }
    try {
      for (let p = 1; p <= FALLBACK_PAGES; p++) {
        const res = await getFollowList({
          address: viewerAddress,
          type: "following",
          page: p,
          limit: FALLBACK_PAGE_SIZE,
        });
        for (const entry of res.result?.items || []) {
          if (entry.user?.address) set.add(lower(entry.user.address));
        }
        if (!res.result?.pagination?.hasMore) break;
      }
    } catch (error) {
      console.warn("[FollowListScreen] following cache failed:", error);
    }
    followingSetRef.current = set;
    return set;
  }, [viewerAddress]);

  /**
   * Fold a page of rows into the relationship map. Server flags win; what the
   * list itself proves (your own following list means you follow every row)
   * comes next; the cached set is the last resort.
   */
  const mergeRelationships = useCallback(
    (items: FollowListItem[], followingSet?: Set<string> | null) => {
      setRelationships((prev) => {
        const next = { ...prev };
        for (const entry of items) {
          const user = entry.user;
          const key = lower(user?.address);
          if (!key) continue;

          const serverFollowing = typeof user.isFollowing === "boolean" ? user.isFollowing : undefined;
          const serverFollowsYou = typeof user.followsYou === "boolean" ? user.followsYou : undefined;

          const cached = followingSet ? followingSet.has(key) : prev[key]?.isFollowing;
          next[key] = {
            isFollowing: isOwnFollowingList || isOwnFriendsList
              ? serverFollowing ?? true
              : serverFollowing ?? cached ?? false,
            followsYou: isOwnFollowersList || isOwnFriendsList
              ? serverFollowsYou ?? true
              : serverFollowsYou ?? prev[key]?.followsYou ?? false,
            isPending: prev[key]?.isPending ?? false,
          };
        }
        return next;
      });
    },
    [isOwnFollowingList, isOwnFollowersList, isOwnFriendsList]
  );

  const fetchData = useCallback(
    async (pageNum: number, isRefresh = false) => {
      if (!canViewList || activeTab === "requests" || activeTab === "lists") {
        setLoading(false);
        return;
      }

      if (pageNum === 1) {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
      } else {
        setLoadingMore(true);
      }

      try {
        const sortParams = getSortParams(sortOption);
        const params: GetFollowListParams = {
          address,
          type: activeTab as "friends" | "following" | "followers",
          filter: listFilter === "all" ? undefined : listFilter,
          page: pageNum,
          limit: PAGE_LIMIT,
          search: debouncedSearch || undefined,
          sortBy: sortParams.sortBy,
          sortOrder: sortParams.sortOrder,
        };

        const response: FollowListResponse = await getFollowList(params);
        if (pageNum === 1) setLoadError(false);

        if (response.result?.items) {
          const items = response.result.items;
          if (pageNum === 1) {
            setData(items);
          } else {
            setData((prev) => [...prev, ...items]);
          }
          setHasMore(response.result.pagination.hasMore);
          setTotalCount(response.result.pagination.totalCount);
          setPage(pageNum);

          const missingFlags = items.some(
            (entry) => typeof entry.user?.isFollowing !== "boolean"
          );
          if (missingFlags && !isOwnFollowingList && viewerAddress) {
            mergeRelationships(items);
            const set = await ensureFollowingSet();
            mergeRelationships(items, set);
          } else {
            mergeRelationships(items);
          }
        }
      } catch (error) {
        console.error("[FollowListScreen] fetchData error:", error);
        if (pageNum === 1) setLoadError(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [
      address,
      activeTab,
      debouncedSearch,
      sortOption,
      listFilter,
      getSortParams,
      canViewList,
      mergeRelationships,
      ensureFollowingSet,
      isOwnFollowingList,
      viewerAddress,
    ]
  );

  // Initial load and refetch on tab/search/sort change
  useEffect(() => {
    if (activeTab === "requests" || activeTab === "lists") {
      // Requests and Lists load their own rows.
      return;
    }
    if (canViewList) {
      setPage(1);
      setHasMore(true);
      fetchData(1);
    } else {
      setLoading(false);
    }
  }, [activeTab, debouncedSearch, sortOption, listFilter, fetchData, canViewList]);

  // Follow requests data fetching
  const fetchRequests = useCallback(
    async (pageNum: number, isRefresh = false) => {
      if (pageNum === 1) {
        if (isRefresh) {
          setRequestsRefreshing(true);
        } else {
          setRequestsLoading(true);
        }
      } else {
        setRequestsLoadingMore(true);
      }

      try {
        const response = await getFollowRequests(pageNum, PAGE_LIMIT);
        const items = response.items || [];
        const pagination = response.pagination;

        if (pageNum === 1) {
          setRequestsData(items);
        } else {
          setRequestsData((prev) => [...prev, ...items]);
        }
        setRequestsHasMore(pagination?.hasMore ?? false);
        setRequestsCount(pagination?.totalCount ?? items.length);
        setRequestsPage(pageNum);
      } catch (error) {
        console.error("[FollowListScreen] fetchRequests error:", error);
      } finally {
        setRequestsLoading(false);
        setRequestsRefreshing(false);
        setRequestsLoadingMore(false);
      }
    },
    []
  );

  // Load requests when requests tab is active
  useEffect(() => {
    if (activeTab === "requests" && isOwner) {
      setRequestsPage(1);
      setRequestsHasMore(true);
      fetchRequests(1);
    }
  }, [activeTab, isOwner, fetchRequests]);

  const handleAcceptRequest = useCallback(async (item: FollowRequestItem) => {
    // Optimistic remove
    setRequestsData((prev) => prev.filter((r) => r.requestId !== item.requestId));
    setRequestsCount((prev) => Math.max(0, prev - 1));
    try {
      await acceptFollowRequest(item.requestId);
      recordAcceptedFollow(authUser?.walletAddress || viewerAddress, item.requestId);
    } catch (e) {
      console.error("[FollowListScreen] acceptRequest error:", e);
      // Revert
      setRequestsData((prev) => [item, ...prev]);
      setRequestsCount((prev) => prev + 1);
    }
  }, [authUser?.walletAddress, viewerAddress]);

  const handleRejectRequest = useCallback(async (item: FollowRequestItem) => {
    // Optimistic remove
    setRequestsData((prev) => prev.filter((r) => r.requestId !== item.requestId));
    setRequestsCount((prev) => Math.max(0, prev - 1));
    try {
      await rejectFollowRequest(item.requestId);
    } catch (e) {
      console.error("[FollowListScreen] rejectRequest error:", e);
      // Revert
      setRequestsData((prev) => [item, ...prev]);
      setRequestsCount((prev) => prev + 1);
    }
  }, []);

  /**
   * Counted on the tap, not when the server answers, so the button, its
   * shake, the chime and the buzz all land on the same frame as the finger.
   * Only announced when someone is still left to follow back.
   */
  const recordFollowBack = useCallback((tappedKey: string) => {
    followBackStreakRef.current += 1;
    if (followBackStreakRef.current < FOLLOW_BACK_ALL_REVEAL_THRESHOLD) return;
    setShowFollowBackAll(true);
    if (followBackAnnouncedRef.current) return;
    const othersLeft = hasMoreRef.current || dataRef.current.some((item) => {
      const key = lower(item.user.address);
      const relationship = relationshipsRef.current[key];
      return key !== tappedKey && !!relationship?.followsYou && !relationship.isFollowing && !relationship.isPending;
    });
    if (!othersLeft) return;
    followBackAnnouncedRef.current = true;
    playFollowBackChime();
    haptic.press();
    setFollowBackNudgeKey((key) => key + 1);
  }, []);

  /**
   * Follow / unfollow straight from the row. The button carries the state, so
   * this is the only place either list mutates a relationship.
   */
  const handleToggleFollow = useCallback(
    async (item: FollowListItem) => {
      const target = item.user.address;
      const key = lower(target);
      if (!viewerAddress || !target || key === lower(viewerAddress)) return;
      if (bulkFollowRef.current.has(key)) return;

      const shown = relationshipsRef.current[key];
      const wantFollow = !(shown?.isFollowing || shown?.isPending);
      const isFollowBack = isOwnFollowersList && !!shown?.followsYou && wantFollow;
      if (!isFollowBack) followBackStreakRef.current = 0;
      else recordFollowBack(key);

      // The row flips on this frame. Nothing else in the list changes.
      desiredFollowRef.current[key] = wantFollow;
      setRelationships((prev) => ({
        ...prev,
        [key]: {
          isFollowing: wantFollow,
          followsYou: prev[key]?.followsYou ?? false,
          isPending: false,
        },
      }));

      // A call is already out for this row: it picks up the new wish when it
      // lands, so taps never stack up requests or get dropped.
      if (inFlightFollowRef.current.has(key)) return;
      inFlightFollowRef.current.add(key);

      // What the server holds, as far as this screen knows.
      let serverFollowing = !!(shown?.isFollowing || shown?.isPending);
      let serverPending = !!shown?.isPending;
      try {
        while (desiredFollowRef.current[key] !== serverFollowing) {
          const next = desiredFollowRef.current[key];
          try {
            if (next) {
              const res = await followUser(viewerAddress, target);
              serverPending = res.status === "pending";
              if (!serverPending) followingSetRef.current?.add(key);
            } else {
              await unfollowUser(viewerAddress, target);
              serverPending = false;
              followingSetRef.current?.delete(key);
            }
            serverFollowing = next;
          } catch (e) {
            const message = String((e as { message?: unknown })?.message ?? "").toLowerCase();
            // The server already agrees with the tap (double tap from another
            // screen, a retried request): keep what the row shows.
            if (next && message.includes("already")) {
              serverPending = message.includes("pending");
              serverFollowing = true;
              continue;
            }
            if (!next && message.includes("not following")) {
              serverPending = false;
              serverFollowing = false;
              continue;
            }
            if (isFollowBack) followBackStreakRef.current = 0;
            console.warn("[FollowListScreen] follow toggle error:", e);
            desiredFollowRef.current[key] = serverFollowing;
            reportActionError(
              e,
              next ? t("toasts.failed_to_follow_user") : t("toasts.failed_to_unfollow")
            );
            break;
          }
        }
      } finally {
        inFlightFollowRef.current.delete(key);
        refreshCountsSoon();
        // Settle the row on what the server holds: a private account answers
        // "Requested", and a failed call puts the old state back.
        setRelationships((prev) => {
          const row = prev[key];
          const isFollowing = serverFollowing && !serverPending;
          if (row && row.isFollowing === isFollowing && !!row.isPending === serverPending) return prev;
          return {
            ...prev,
            [key]: {
              isFollowing,
              followsYou: row?.followsYou ?? false,
              isPending: serverPending,
            },
          };
        });
      }
    },
    [isOwnFollowersList, recordFollowBack, viewerAddress, t, refreshCountsSoon]
  );

  const getEntireFollowList = useCallback(async (type: "followers" | "following") => {
    const items: FollowListItem[] = [];
    if (!viewerAddress) return items;

    let pageNum = 1;
    let hasNextPage = true;
    while (hasNextPage) {
      const response = await getFollowList({
        address: viewerAddress,
        type,
        page: pageNum,
        limit: FALLBACK_PAGE_SIZE,
        sortBy: "createdAt",
        sortOrder: "desc",
      });
      const pageItems = response.result?.items || [];
      items.push(...pageItems);
      hasNextPage = pageItems.length > 0 && !!response.result?.pagination?.hasMore;
      pageNum += 1;
    }

    return items;
  }, [viewerAddress]);

  /** Everyone who follows you that you don't follow (or haven't asked to) yet. */
  const findFollowBackCandidates = useCallback(async () => {
    const [allFollowers, allFollowing] = await Promise.all([
      getEntireFollowList("followers"),
      getEntireFollowList("following"),
    ]);
    const followingAddresses = new Set(
      allFollowing.map((entry) => lower(entry.user.address)),
    );
    followingSetRef.current?.forEach((entry) => followingAddresses.add(entry));
    Object.entries(relationshipsRef.current).forEach(([key, relationship]) => {
      if (relationship.isFollowing || relationship.isPending) followingAddresses.add(key);
    });

    const candidates = Array.from(
      new Map(
        allFollowers
          .filter((entry) => {
            const key = lower(entry.user.address);
            return key && key !== lower(viewerAddress) && !followingAddresses.has(key);
          })
          .map((entry) => [lower(entry.user.address), entry]),
      ).values(),
    );

    followingSetRef.current ??= followingAddresses;
    return candidates;
  }, [getEntireFollowList, viewerAddress]);

  /** Follow every candidate back; resolves with how many worked and failed. */
  const runFollowBackAll = useCallback(async (candidates: FollowListItem[]) => {
    if (!viewerAddress || isFollowingBackAll) return null;
    setIsFollowingBackAll(true);
    setBulkFollowProgress({ completed: 0, total: candidates.length });

    try {
      let nextIndex = 0;
      let completed = 0;
      let failed = 0;

      // One request per 50 people. Falls back to one-by-one if the batch route isn't there.
      while (nextIndex < candidates.length) {
        const chunk = candidates.slice(nextIndex, nextIndex + BULK_FOLLOW_BATCH_SIZE);
        const keys = chunk.map((entry) => lower(entry.user.address));
        keys.forEach((key) => bulkFollowRef.current.add(key));
        let results: FollowBatchResult[] | null = null;
        try {
          results = await followUsersBatch(chunk.map((entry) => entry.user.address));
        } catch (error) {
          console.error("[FollowListScreen] follow back all batch error:", error);
        }
        keys.forEach((key) => bulkFollowRef.current.delete(key));
        if (!results) {
          if (completed === 0) break;
          failed += chunk.length;
          completed += chunk.length;
          nextIndex += chunk.length;
          setBulkFollowProgress({ completed, total: candidates.length });
          continue;
        }
        const byAddress = new Map(results.map((result) => [lower(result.address), result]));
        setRelationships((prev) => {
          const next = { ...prev };
          keys.forEach((key) => {
            const result = byAddress.get(key);
            if (!result?.ok) return;
            const isPending = result.status === "pending";
            next[key] = { isFollowing: !isPending, followsYou: true, isPending };
          });
          return next;
        });
        keys.forEach((key) => {
          const result = byAddress.get(key);
          if (!result?.ok) failed += 1;
          else if (result.status !== "pending") followingSetRef.current?.add(key);
        });
        completed += chunk.length;
        nextIndex += chunk.length;
        setBulkFollowProgress({ completed, total: candidates.length });
      }

      const worker = async () => {
        while (nextIndex < candidates.length) {
          const item = candidates[nextIndex++];
          const target = item.user.address;
          const key = lower(target);
          bulkFollowRef.current.add(key);

          try {
            const response = await followUser(viewerAddress, target);
            const isPending = response.status === "pending";
            setRelationships((prev) => ({
              ...prev,
              [key]: {
                isFollowing: !isPending,
                followsYou: true,
                isPending,
              },
            }));
            if (!isPending) followingSetRef.current?.add(key);
          } catch (error) {
            failed += 1;
            console.error("[FollowListScreen] follow back all error:", error);
          } finally {
            bulkFollowRef.current.delete(key);
            completed += 1;
            setBulkFollowProgress({ completed, total: candidates.length });
          }
        }
      };

      await Promise.all(
        Array.from(
          { length: Math.min(BULK_FOLLOW_CONCURRENCY, candidates.length) },
          () => worker(),
        ),
      );
      return { followed: candidates.length - failed, failed };
    } catch (error) {
      console.error("[FollowListScreen] follow back all error:", error);
      return null;
    } finally {
      setIsFollowingBackAll(false);
    }
  }, [isFollowingBackAll, viewerAddress]);

  /** Tap: count who's left, then ask in a small drawer. Nothing is followed until Follow back. */
  const handleFollowBackAll = useCallback(async () => {
    if (!isOwnFollowersList || !viewerAddress || isFollowingBackAll || isFindingFollowBacks) return;
    haptic.tap();
    setIsFindingFollowBacks(true);
    let candidates: FollowListItem[];
    try {
      candidates = await findFollowBackCandidates();
    } catch (error) {
      console.error("[FollowListScreen] follow back all list error:", error);
      reportActionError(error, t("follow.followBackAllFailed", "Could not follow anyone back"));
      return;
    } finally {
      setIsFindingFollowBacks(false);
    }
    if (candidates.length === 0) {
      toastInfo(t("follow.everyoneFollowedBack", "You already follow back everyone"));
      return;
    }
    followBackSheetOpenRef.current = true;
    setFollowBackSheet({ stage: "confirm", candidates, followed: 0, failed: 0 });
  }, [findFollowBackCandidates, isFindingFollowBacks, isFollowingBackAll, isOwnFollowersList, t, viewerAddress]);

  const confirmFollowBackAll = useCallback(async () => {
    const candidates = followBackSheet?.candidates;
    if (!candidates || isFollowingBackAll) return;
    haptic.tap();
    followBackSheetOpenRef.current = true;
    setFollowBackSheet({ stage: "working", candidates, followed: 0, failed: 0 });
    const result = await runFollowBackAll(candidates);
    const ok = !!result && result.followed > 0;
    if (ok) haptic.success();
    else haptic.error();
    // Closed while it worked: the sheet stays away and a toast says how it went.
    if (!followBackSheetOpenRef.current) {
      if (!ok) toastError(null, t("follow.followBackAllFailed", "Could not follow anyone back"));
      else toastInfo(t("follow.followedBackCount", { count: result.followed, defaultValue: "Followed back {{count}} people" }));
      return;
    }
    setFollowBackSheet(ok
      ? { stage: "done", candidates, ...result }
      : { stage: "failed", candidates, followed: 0, failed: candidates.length });
  }, [followBackSheet, isFollowingBackAll, runFollowBackAll, t]);

  const closeFollowBackSheet = useCallback(() => {
    followBackSheetOpenRef.current = false;
    setFollowBackSheet(null);
  }, []);

  const handleRemoveFollower = useCallback((followerAddress: string) => {
    const targetItem = data.find(
      (d) => lower(d.user.address) === lower(followerAddress)
    );
    const displayName =
      targetItem?.user.displayName || targetItem?.user.username || t("follow.thisUser");
    setRemoveTarget({ address: followerAddress, displayName });
  }, [data, t]);

  const handleConfirmRemoveFollower = useCallback(async () => {
    if (!removeTarget) return;
    const { address: followerAddress } = removeTarget;
    const targetItem = data.find(
      (d) => lower(d.user.address) === lower(followerAddress)
    );

    setRemoveTarget(null);

    // Optimistic removal from lists that only hold people who follow you.
    const dropsRow = activeTab === "followers" || activeTab === "friends";
    if (dropsRow) {
      setData((prev) => prev.filter(
        (d) => lower(d.user.address) !== lower(followerAddress)
      ));
      setTotalCount((prev) => Math.max(0, prev - 1));
    }
    try {
      await removeFollower(followerAddress);
      setRelationships((prev) => prev[lower(followerAddress)]
        ? { ...prev, [lower(followerAddress)]: { ...prev[lower(followerAddress)], followsYou: false } }
        : prev);
      toastInfo(t("network.removedFollower", { name: removeTarget.displayName }));
      refreshCountsSoon();
    } catch (e) {
      console.error("[FollowListScreen] removeFollower error:", e);
      reportActionError(e, t("network.actionFailed"));
      if (targetItem && dropsRow) {
        setData((prev) => [targetItem, ...prev]);
        setTotalCount((prev) => prev + 1);
      }
    }
  }, [removeTarget, data, t, refreshCountsSoon, activeTab]);

  const handleRefresh = useCallback(() => {
    if (activeTab === "requests") {
      fetchRequests(1, true);
      return;
    }
    if (canViewList) {
      followingSetRef.current = null;
      fetchData(1, true);
    }
  }, [fetchData, fetchRequests, canViewList, activeTab]);

  const handleLoadMore = useCallback(() => {
    if (activeTab === "requests") {
      if (!requestsLoadingMore && requestsHasMore && !requestsLoading) {
        fetchRequests(requestsPage + 1);
      }
      return;
    }
    if (!loadingMore && hasMore && !loading && canViewList) {
      fetchData(page + 1);
    }
  }, [activeTab, loadingMore, hasMore, loading, page, fetchData, canViewList, requestsLoadingMore, requestsHasMore, requestsLoading, requestsPage, fetchRequests]);

  const handleUserPress = useCallback(
    (userAddress: string) => {
      showUserProfile(userAddress);
    },
    [showUserProfile]
  );

  const handleTabChange = useCallback((tab: TabKey | "notFollowingBack") => {
    setActiveTab(tab === "notFollowingBack" ? "following" : tab);
    setListFilter(tab === "notFollowingBack" ? "notFollowingBack" : "all");
    setSearchQuery.complete(searchQuery, "");
    setDebouncedSearch("");
    setShowSortPicker(false);
    followBackStreakRef.current = 0;
    followBackAnnouncedRef.current = false;
    setShowFollowBackAll(false);
  }, [setSearchQuery, searchQuery]);

  const handleSortChange = useCallback((option: SortOption) => {
    setSortOption(option);
    setShowSortPicker(false);
    if (!isOfficialAccount) AsyncStorage.setItem(SORT_STORAGE_KEY, option).catch(() => {});
  }, [isOfficialAccount]);

  const handleMore = useCallback((item: FollowListItem) => {
    Keyboard.dismiss();
    setMenuPerson(item);
  }, []);

  /** Everything the row's ⋮ drawer can do. */
  const handlePersonAction = useCallback(
    async (action: NetworkPersonAction, item: FollowListItem) => {
      const target = item.user;
      const key = lower(target.address);
      const name = target.displayName || target.username || truncate(target.address, 12, "..");
      const close = () => setMenuPerson(null);
      switch (action) {
        case "profile":
          close();
          showUserProfile(target.address);
          return;
        case "message":
          close();
          navigation.navigate(ScreenNames.Chat, {
            targetAddress: key,
            title: name,
            targetUser: {
              address: key,
              username: target.username,
              displayName: target.displayName,
              avatarImageUrl: target.avatarImageUrl,
            },
          });
          return;
        case "favorite": {
          const on = toggleFavorite(key);
          if (on === null) return;
          haptic.tap();
          toastInfo(on ? t("network.favorited", { name }) : t("network.unfavorited", { name }));
          return;
        }
        case "removeFromList":
          if (openList) {
            toggleMember(openList.id, key);
            toastInfo(t("network.removedFromList", { name, list: openList.name }));
          }
          close();
          return;
        case "mute":
          close();
          try {
            await muteUser(target.address);
            toastWithAction("success", t("network.muted", { name }), t("common.undo"), () => {
              unmuteUser(target.address).catch((e) => reportActionError(e, t("network.actionFailed")));
            });
          } catch (e) {
            reportActionError(e, t("network.actionFailed"));
          }
          return;
        case "unfollow":
          close();
          if (!relationshipsRef.current[key]?.isFollowing && !relationshipsRef.current[key]?.isPending) return;
          handleToggleFollow(item);
          toastWithAction("success", t("network.unfollowed", { name }), t("common.undo"), () => {
            if (!relationshipsRef.current[key]?.isFollowing) handleToggleFollow(item);
          });
          return;
        case "removeFollower":
          close();
          setRemoveTarget({ address: target.address, displayName: name });
          return;
        case "report":
          close();
          setReportTarget({ address: target.address, name });
          return;
        case "block":
          close();
          try {
            await blockUser(target.address);
            haptic.success();
            setHiddenRows((prev) => new Set(prev).add(key));
            setData((prev) => prev.filter((d) => lower(d.user.address) !== key));
            setTotalCount((prev) => Math.max(0, prev - 1));
            toastInfo(t("network.blocked", { name }));
            refreshCountsSoon();
          } catch (e) {
            reportActionError(e, t("network.actionFailed"));
          }
          return;
      }
    },
    [handleToggleFollow, navigation, openList, refreshCountsSoon, showUserProfile, t, toggleFavorite, toggleMember]
  );

  const handleToggleList = useCallback((groupId: string, address: string) => {
    haptic.tap();
    toggleMember(groupId, address);
  }, [toggleMember]);

  const handleCreateListWith = useCallback((name: string, address: string) => {
    if (createGroup(name, address)) haptic.success();
  }, [createGroup]);

  const dismissKeyboard = useCallback(() => {
    Keyboard.dismiss();
    setShowSortPicker(false);
  }, []);

  // Followers a grouped notification was about. The list is newest first by
  // default, so the top rows are the new ones; named usernames are marked
  // wherever a search or another sort puts them.
  const newUsernameSet = useMemo(
    () => new Set((newUsernames || []).map((name) => lower(name))),
    [newUsernames]
  );
  const marksNew = isOwnFollowersList && (newCount > 0 || newUsernameSet.size > 0);
  const topRowsAreNew = marksNew && sortOption === "recent" && !debouncedSearch;

  const renderItem = useCallback(
    ({ item, index }: { item: FollowListItem; index: number }) => {
      const key = lower(item.user.address);
      const isNew = marksNew && (
        newUsernameSet.has(lower(item.user.username)) ||
        (topRowsAreNew && index < newCount)
      );
      return (
        <FollowUserRow
          item={item}
          relationship={relationships[key]}
          isSelf={!!viewerAddress && key === lower(viewerAddress)}
          showFollowButton={!!viewerAddress}
          onPress={handleUserPress}
          onToggleFollow={handleToggleFollow}
          onLongPress={isOwnFollowersList ? handleRemoveFollower : undefined}
          allowSwipeUnfollow={isOwner && activeTab === "following"}
          isNew={isNew}
          showFollowsYou={!isOwner || activeTab === "following"}
          onMore={viewerAddress ? handleMore : undefined}
        />
      );
    },
    [
      handleMore,
      marksNew,
      newUsernameSet,
      topRowsAreNew,
      newCount,
      handleUserPress,
      handleToggleFollow,
      handleRemoveFollower,
      isOwnFollowersList,
      isOwner,
      activeTab,
      relationships,
      viewerAddress,
    ]
  );

  // Rows inside a saved list (Lists tab): all people you follow.
  const renderListPerson = useCallback(
    (item: FollowListItem) => {
      const key = lower(item.user.address);
      return (
        <FollowUserRow
          item={item}
          relationship={relationships[key]}
          isSelf={!!viewerAddress && key === lower(viewerAddress)}
          showFollowButton={!!viewerAddress}
          onPress={handleUserPress}
          onToggleFollow={handleToggleFollow}
          onMore={handleMore}
        />
      );
    },
    [relationships, viewerAddress, handleUserPress, handleToggleFollow, handleMore]
  );

  const handleListMembersLoaded = useCallback((items: FollowListItem[]) => {
    setRelationships((prev) => {
      const next = { ...prev };
      for (const entry of items) {
        const key = lower(entry.user.address);
        if (!key) continue;
        next[key] = {
          isFollowing: typeof entry.user.isFollowing === "boolean" ? entry.user.isFollowing : prev[key]?.isFollowing ?? true,
          followsYou: typeof entry.user.followsYou === "boolean" ? entry.user.followsYou : prev[key]?.followsYou ?? false,
          isPending: prev[key]?.isPending ?? false,
        };
      }
      return next;
    });
  }, []);

  const renderRequestItem = useCallback(
    ({ item }: { item: FollowRequestItem }) => (
      <FollowRequestRow
        item={item}
        onAccept={handleAcceptRequest}
        onReject={handleRejectRequest}
        onPress={handleUserPress}
      />
    ),
    [handleAcceptRequest, handleRejectRequest, handleUserPress]
  );

  const keyExtractor = useCallback((item: FollowListItem) => item.user.address, []);
  const requestKeyExtractor = useCallback((item: FollowRequestItem) => item.requestId, []);

  // Minimal: full-width hairline instead of a rule indented past the avatar.
  const ItemSeparatorComponent = useCallback(() => (
    isMinimal ? (
      <View style={{ height: 1, backgroundColor: MINIMAL_HAIRLINE }} />
    ) : (
      <View className="h-[1px] bg-theme-neutrals-800/50 ml-[96px]" />
    )
  ), [isMinimal]);

  const ListFooterComponent = useMemo(() => {
    if (loadingMore) {
      return (
        <View className="py-6 items-center">
          <ActivityIndicator size="small" color="#fff" />
        </View>
      );
    }
    if (!hasMore && data.length > 0) {
      return (
        <View className="py-6 items-center">
          <Text className="text-zinc-400 text-sm">
            {activeTab === "followers"
              ? t("follow.noMoreFollowers")
              : activeTab === "following"
                ? t("follow.noMoreFollowing")
                : null}
          </Text>
        </View>
      );
    }
    return <View className="h-6" />;
  }, [loadingMore, hasMore, data.length, activeTab, t]);

  const ListEmptyComponent = useMemo(() => {
    if (loading) return null;
    if (loadError) {
      return <LoadErrorState message={t("follow.loadFailed")} onRetry={() => fetchData(1)} />;
    }
    const message = debouncedSearch
      ? t("follow.noMatches", { query: debouncedSearch })
      : listFilter === "notFollowingBack"
        ? t("network.noNotFollowingBack")
        : listFilter === "notFollowedBack"
          ? t("network.noNotFollowedBack")
          : activeTab === "friends"
            ? t("network.noFriendsDesc")
            : activeTab === "followers"
              ? t("follow.noFollowersYet")
              : t("follow.notFollowingAnyone");
    return (
      <View className="flex-1 items-center justify-center py-16">
        <ThemePanel className="bg-theme-neutrals-800/30 rounded-2xl p-5 mb-4" style={tile}>
          <Ionicons name="people-outline" size={40} color="#A1A1AA" />
        </ThemePanel>
        <Text className="text-gray-400 text-base text-center px-8">{message}</Text>
      </View>
    );
  }, [loading, loadError, fetchData, debouncedSearch, activeTab, listFilter, t, tile]);

  // Same name as the menu tile that opens it.
  const headerTitle = isOwner
    ? t("network.friends")
    : username ? `@${username}` : truncate(address, 12, "..");
  const filterOptions: { id: ListFilter; label: string }[] | null = isOwnFollowersList
      ? [{ id: "all", label: t("network.filterAll") }, { id: "notFollowedBack", label: t("network.notFollowedBack") }]
      : null;
  const hasVisibleFollowBacks = data.some((item) => {
    const key = lower(item.user.address);
    const relationship = relationships[key];
    return !!relationship?.followsYou && !relationship.isFollowing && !relationship.isPending;
  });

  const followBackButtonVisible = isOwnFollowersList && (listFilter === "notFollowedBack" || showFollowBackAll)
    && (hasVisibleFollowBacks || hasMore || isFollowingBackAll || isFindingFollowBacks);


  return (
    <View
      className="flex-1 bg-theme-background"
      style={{ paddingTop: 0 }}
    >
      {/* Header */}
      <ScreenHeader title={headerTitle} />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ flexGrow: 1 }}
        className="border-b border-theme-neutrals-800"
      >
        {tabs.map((tab) => {
          const isActive = listFilter === "notFollowingBack"
            ? tab.key === "notFollowingBack"
            : activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => handleTabChange(tab.key)}
              className="grow px-3 pt-2.5 pb-3 items-center"
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
            >
              {/* Count over the label; a blank line holds the height until it loads. */}
              <Text
                className={`font-bold text-[15px] ${isActive ? "text-white" : "text-gray-500"}`}
                numberOfLines={1}
              >
                {typeof tab.count === "number" ? formatCount(tab.count) : "\u00a0"}
              </Text>
              <View className="flex-row items-center gap-1">
                <Text
                  className={`font-semibold text-[13px] ${
                    isActive ? "text-white" : "text-gray-500"
                  }`}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
                {tab.key === "requests" && requestsCount > 0 && (
                  <View className="bg-white rounded-full min-w-[18px] h-[18px] items-center justify-center px-1">
                    <Text className="text-zinc-950 text-[10px] font-bold">
                      {requestsCount > 99 ? "99+" : requestsCount}
                    </Text>
                  </View>
                )}
              </View>
              {isActive && (
                <View className="absolute bottom-0 left-4 right-4 h-[2px] bg-white rounded-full" />
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Content */}
      {activeTab === "lists" && isOwner && viewerAddress ? (
        <NetworkLists
          viewerAddress={viewerAddress}
          groups={groups}
          sort={sortOption}
          onCreate={(name) => { if (createGroup(name)) haptic.success(); }}
          onRename={renameGroup}
          onDelete={deleteGroup}
          onMove={moveGroup}
          onOpenList={setOpenList}
          onMembersLoaded={handleListMembersLoaded}
          renderPerson={renderListPerson}
          ItemSeparatorComponent={ItemSeparatorComponent}
          hidden={hiddenRows}
          onAddMembers={addMembers}
          onRemoveMembers={removeMembers}
          onToast={toastInfo}
        />
      ) : !canViewList ? (
        <HiddenFollowersMessage username={username} />
      ) : activeTab === "requests" ? (
        /* Requests Tab Content */
        requestsLoading ? (
          <View className="flex-1 items-center justify-center">
            <DeHubLoader size={56} />
          </View>
        ) : (
          <FlatList
            data={requestsData}
            renderItem={renderRequestItem}
            keyExtractor={requestKeyExtractor}
            ItemSeparatorComponent={ItemSeparatorComponent}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={9}
            removeClippedSubviews={false}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.3}
            refreshControl={
              <DeHubRefreshControl
                refreshing={requestsRefreshing}
                onRefresh={handleRefresh}
                tintColor="#fff"
                progressBackgroundColor="#1a1a1a"
              />
            }
            ListFooterComponent={
              requestsLoadingMore ? (
                <View className="py-6 items-center">
                  <ActivityIndicator size="small" color="#fff" />
                </View>
              ) : null
            }
            ListEmptyComponent={
              <View className="flex-1 items-center justify-center py-16">
                <ThemePanel className="bg-theme-neutrals-800/30 rounded-2xl p-5 mb-4" style={tile}>
                  <Icon name="UserPlus" size={40} color="#A1A1AA" />
                </ThemePanel>
                <Text className="text-gray-400 text-base text-center px-8">
                  {t("follow.noRequests")}
                </Text>
              </View>
            }
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1 }}
          />
        )
      ) : (
        <>
          {/* Search and Sort Row */}
          <View className="px-4 py-3 flex-row items-center gap-3">
            <View className="flex-1 flex-row items-center bg-theme-neutrals-800/60 rounded-xl px-4 h-10" style={searchMaterial.surface}>
              <Ionicons name="search" size={18} color="#A1A1AA" />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={t("network.searchPlaceholder")}
                placeholderTextColor="#A1A1AA"
                className="flex-1 ml-2 text-white text-[15px]"
                returnKeyType="search"
                onSubmitEditing={dismissKeyboard}
                autoCorrect={false}
                autoCapitalize="none"
                  style={[FIELD_TEXT, SEARCH_INPUT_CLEAR]}
                  onFocus={searchMaterial.onFocus}
                  onBlur={searchMaterial.onBlur}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearchQuery.complete(searchQuery, "")}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close-circle" size={18} color="#A1A1AA" />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              onPress={() => setShowSortPicker(!showSortPicker)}
              className={`h-10 px-3 rounded-xl flex-row items-center ${
                showSortPicker ? "bg-white" : "bg-theme-neutrals-800/60"
              }`}
              style={showSortPicker ? undefined : tile}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t("network.sort")}
            >
              <Ionicons
                name="options-outline"
                size={20}
                color={showSortPicker ? "#000" : "#fff"}
              />
            </TouchableOpacity>
          </View>

          {filterOptions && (
            <View style={{ flexGrow: 0, flexShrink: 0, paddingBottom: 8 }}>
              <PageTabs
                tabs={filterOptions}
                value={listFilter}
                onChange={(id) => setListFilter(id)}
                size="sm"
                style={{ paddingTop: 0, paddingBottom: 0, paddingHorizontal: 16 }}
              />
            </View>
          )}

          {followBackButtonVisible && (
            <View className="px-4 pb-3">
              <FollowBackAllButton
                onPress={handleFollowBackAll}
                finding={isFindingFollowBacks}
                working={isFollowingBackAll}
                completed={bulkFollowProgress.completed}
                total={bulkFollowProgress.total}
                nudgeKey={followBackNudgeKey}
              />
            </View>
          )}

          {/* Sort Picker Dropdown */}
          {showSortPicker && (
            <View className="px-4 pb-3">
              <ThemePanel className="bg-theme-neutrals-800 rounded-xl overflow-hidden">
                {SORT_OPTIONS.map((option, index) => (
                  <TouchableOpacity
                    key={option.key}
                    onPress={() => handleSortChange(option.key)}
                    className={`px-4 py-3.5 flex-row items-center ${
                      index !== SORT_OPTIONS.length - 1 ? "border-b border-theme-neutrals-700/50" : ""
                    }`}
                    activeOpacity={0.6}
                  >
                    <Ionicons
                      name={option.icon as any}
                      size={20}
                      color={sortOption === option.key ? "#fff" : "#A1A1AA"}
                    />
                    <Text
                      className={`flex-1 ml-3 text-[15px] ${
                        sortOption === option.key ? "text-white font-medium" : "text-gray-400"
                      }`}
                    >
                      {t(option.labelKey)}
                    </Text>
                    {sortOption === option.key && (
                      <Ionicons name="checkmark-circle" size={20} color="#F4F4F5" />
                    )}
                  </TouchableOpacity>
                ))}
              </ThemePanel>
            </View>
          )}

          {/* Count indicator, plus how to get rid of a follower now that the
              row's button carries the follow state instead. */}
          {!loading && totalCount > 0 && (
            <View className="px-4 pb-2">
              <Text className="text-gray-500 text-sm font-medium">
                {t("network.peopleCount", { count: totalCount, n: formatCount(totalCount) })}
              </Text>
              {isOwnFollowersList && (
                <Text className="text-theme-neutrals-600 text-xs mt-0.5">
                  {t("follow.removeFollowerHint")}
                </Text>
              )}
            </View>
          )}

          {/* List */}
          {loading ? (
            <View className="flex-1 items-center justify-center">
              <DeHubLoader size={56} />
            </View>
          ) : (
            <FlatList
              data={data}
              renderItem={renderItem}
              keyExtractor={keyExtractor}
              ItemSeparatorComponent={ItemSeparatorComponent}
              initialNumToRender={12}
              maxToRenderPerBatch={10}
              windowSize={9}
              removeClippedSubviews={false}
              onEndReached={handleLoadMore}
              onEndReachedThreshold={0.3}
              refreshControl={
                <DeHubRefreshControl
                  refreshing={refreshing}
                  onRefresh={handleRefresh}
                  tintColor="#fff"
                  progressBackgroundColor="#1a1a1a"
                />
              }
              ListFooterComponent={ListFooterComponent}
              ListEmptyComponent={ListEmptyComponent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ flexGrow: 1 }}
            />
          )}
        </>
      )}

      <NetworkPersonSheet
        person={menuPerson}
        onClose={() => setMenuPerson(null)}
        isOwner={isOwner}
        isFollowing={!!(menuPerson && (relationships[lower(menuPerson.user.address)]?.isFollowing || relationships[lower(menuPerson.user.address)]?.isPending))}
        followsYou={!!(menuPerson && relationships[lower(menuPerson.user.address)]?.followsYou)}
        groups={groups}
        currentList={activeTab === "lists" ? openList : null}
        onAction={handlePersonAction}
        onToggleList={handleToggleList}
        onCreateList={handleCreateListWith}
      />

      {reportTarget ? (
        <ReportModal
          visible
          onClose={() => setReportTarget(null)}
          type="user"
          userId={reportTarget.address}
          userName={reportTarget.name}
        />
      ) : null}

      <FollowBackAllSheet
        stage={followBackSheet?.stage ?? null}
        count={followBackSheet?.candidates.length ?? 0}
        completed={bulkFollowProgress.completed}
        followed={followBackSheet?.followed ?? 0}
        failed={followBackSheet?.failed ?? 0}
        onConfirm={confirmFollowBackAll}
        onClose={closeFollowBackSheet}
      />

      {/* Remove Follower confirmation modal */}
      <GlassModal
        visible={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        presentation="center"
        maxHeight="40%"
        blurIntensity={50}
      >
        <View className="px-5 py-6 items-center">
          <View className="w-14 h-14 rounded-2xl bg-white/10 items-center justify-center mb-4">
            <Ionicons name="person-remove-outline" size={28} color="#fff" />
          </View>
          <Text className="text-white text-lg font-semibold text-center mb-2">
            {t("follow.removeFollowerTitle")}
          </Text>
          <Text className="text-theme-neutrals-400 text-sm text-center mb-6 leading-5">
            {t("follow.removeFollowerBody", {
              name: removeTarget?.displayName || t("follow.thisUser"),
            })}
          </Text>
          <View className="flex-row gap-3 w-full">
            <TouchableOpacity
              onPress={() => setRemoveTarget(null)}
              className="flex-1 bg-theme-neutrals-800 py-3 rounded-xl items-center"
              activeOpacity={0.7}
            >
              <Text className="text-white font-semibold">{t("follow.cancel")}</Text>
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
      <DeHubRefreshMark refreshing={refreshing || requestsRefreshing} />
    </View>
  );
};

export default FollowListScreen;
