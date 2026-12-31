import { CHIP_FADE, FadeEdgeRow } from "../components/ui/FadeEdgeRow";
import { recordAcceptedFollow } from '../libs/accepted-follow-requests';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from "../hooks/useSearchFieldMaterial";
import ThemePanel from '../components/ui/ThemePanel';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  Keyboard,
  StyleSheet,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { useTranslation } from "react-i18next";
import { useRoute, RouteProp, useNavigation } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { ScreenNames } from "../navigation/ScreenNames";
import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import { useUser } from "../context/AuthContext";
import { useListInvites } from "../hooks/useListInvites";
import { closeListInvite } from "../services/list-invites.service";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import {
  getFollowList,
  FollowListItem,
  getFollowRequests,
  acceptFollowRequest,
  rejectFollowRequest,
  FollowRequestItem,
  removeFollower,
  followUser,
  followUsersBatch,
  FollowBatchResult,
  unfollowUser,
} from "../services/user.service";
import HidePersonSheet from "../components/Hide/HidePersonSheet";
import { blockUser } from "../services/block.service";
import ReportModal from "../components/common/ReportModal";
import NetworkPersonSheet, { type NetworkPersonAction } from "../components/Follow/NetworkPersonSheet";
import { CleanUpBar, useFollowingCleanUp } from "../components/Follow/FollowingCleanUp";
import { formatRelativeFromNow } from "../libs/date.util";
import NetworkLists from "../components/Follow/NetworkLists";
import {
  dropFromLists,
  dropPerson,
  findPerson,
  followedPeople,
  patchPeople,
  refreshNetwork,
  useNetworkCounts,
  useNetworkPeople,
  useSavedNetworkSort,
  warmNetworkPeople,
  type NetworkSort,
  type PeopleTab,
  type PeopleView,
} from "../hooks/useNetworkPeople";
import { useFollowGroups, FAVORITES_GROUP_ID, type FollowGroup } from "../libs/follow-groups";
import { KitButton, PageTabs, PageEmpty, PaneRow, ScenePane, useKitColors, useSideGap } from "../components/page/PageKit";
import { useSceneText } from "../theme/sceneText";
import { formatCount } from "../libs/format-count";
import { getAvatarUrl } from "../libs/misc";
import Avatar from "../components/common/Avatar";
import SwipeableRow, { type SwipeAction } from "../components/common/SwipeableRow";
import ScreenHeader from "../components/ScreenHeader";
import GlassFollowButton from "../components/ui/GlassFollowButton";
import { reportActionError } from "../libs/error-feedback";
import PrimaryButton from "../components/ui/PrimaryButton";
import GlassModal from "../components/ui/GlassModal";
import { FIELD_TEXT } from "../theme/inputs";
import { useAppTheme } from "../context/ThemeContext";
import { useFlatStyles } from "../components/page/openPage";
import { MINIMAL_HAIRLINE, MINIMAL_WASH } from "../theme/minimal";
import LoadErrorState from "../components/ui/LoadErrorState";
import Icon, { type IconName } from "../components/ui/Icon";
import { FollowBackAllButton, FollowBackAllSheet, type FollowBackAllStage } from "../components/Follow/FollowBackAllSheet";
import { playFollowBackChime, preloadFollowBackChime } from "../libs/follow-back-chime";
import { haptic } from "../libs/haptics";
import { toastError, toastInfo, toastWithAction } from "../libs/toast";
import { holdPerson } from "../libs/item-menu";
import NameBadge from "../components/common/NameBadge";
import { PAGE_LEAD } from "../libs/pageLead";
import { useAskAhead } from "../hooks/useAskAhead";
import { SceneGlass } from "../components/page/tileGlass";
import { personHandle, personName, someone } from "../libs/person-name";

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
/** What the tab bar can stand on: "Not following you back" is a filter with a tab of its own. */
type PaneKey = TabKey | "notFollowingBack";
type ListFilter = "all" | "inactive" | "notFollowingBack" | "notFollowedBack";
/** @riftn: every member follows it, so its followers open on the earliest members. */
const OFFICIAL_ACCOUNT_ADDRESS = "0x06da979225262715ed57449d0573329a1e685140";

const SORT_OPTIONS: { key: SortOption; labelKey: string; icon: IconName }[] = [
  { key: "recent", labelKey: "network.sortRecent", icon: "Clock" },
  { key: "oldest", labelKey: "network.sortOldest", icon: "Hourglass" },
  { key: "joined", labelKey: "network.sortJoined", icon: "Calendar" },
  { key: "az", labelKey: "network.sortAz", icon: "Type" },
  { key: "za", labelKey: "network.sortZa", icon: "Type" },
];

const PAGE_LIMIT = 20;
/** People still to be drawn when the next page is asked for: a hard flick passes about seventy. */
const PEOPLE_AHEAD = 48;

/** How many rows one request may ask for when every page is read. */
const WHOLE_LIST_PAGE = 100;
const FOLLOW_BACK_ALL_REVEAL_THRESHOLD = 2;
const BULK_FOLLOW_CONCURRENCY = 4;
const BULK_FOLLOW_BATCH_SIZE = 50;

const lower = (value?: string | null) => (value || "").toLowerCase();

interface FollowUserRowProps {
  item: FollowListItem;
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
  /** Set while cleaning up who you follow: the row ticks the person instead of opening them. */
  picked?: boolean;
  onPick?: (address: string) => void;
}

const FollowUserRow: React.FC<FollowUserRowProps> = React.memo(
  ({ item, isSelf, showFollowButton, onPress, onToggleFollow, onLongPress, allowSwipeUnfollow, isNew, showFollowsYou = true, onMore, picked, onPick }) => {
    const { t } = useTranslation();
    const kit = useKitColors();
    const picking = picked !== undefined;
    const { isMinimal } = useAppTheme();
    const user = item.user;
    const displayName = personName(user);
    const avatarUrl = getAvatarUrl(user.avatarImageUrl);
    const hasUsername = !!user.username;

    const handlePress = useCallback(() => {
      if (picking) onPick?.(user.address);
      else onPress(user.address);
    }, [picking, onPick, onPress, user.address]);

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
      if (isSelf || picking) return [];
      if (onLongPress) {
        return [
          {
            key: "remove",
            label: t("follow.remove"),
            icon: "UserMinus",
            color: "#DC2626",
            onPress: () => onLongPress(user.address),
          },
        ];
      }
      if (allowSwipeUnfollow && user.isFollowing) {
        return [
          {
            key: "unfollow",
            label: t("profileOptions.unfollow"),
            icon: "UserMinus",
            color: "#DC2626",
            onPress: () => onToggleFollow(item),
          },
        ];
      }
      return [];
    }, [isSelf, picking, onLongPress, allowSwipeUnfollow, user.isFollowing, user.address, onToggleFollow, item, t]);

    return (
      <SwipeableRow actions={swipeActions} backgroundClassName="bg-theme-background">
      <TouchableOpacity
        onPress={handlePress}
        onLongPress={picking ? undefined : onLongPress ? handleLongPress : () => holdPerson(user, handlePress)}
        accessibilityRole={picking ? "checkbox" : undefined}
        accessibilityState={picking ? { checked: picked } : undefined}
        accessibilityLabel={picking ? displayName : undefined}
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
            <NameBadge user={user} size={15} lineHeight={20} />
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
            {showFollowsYou && user.followsYou && !isSelf && (
              <View className="ml-2">
                <Text className="text-theme-neutrals-400 text-xs">
                  {t("follow.followsYou")}
                </Text>
              </View>
            )}
            {item.lastPostAt !== undefined && (
              <Text className="text-theme-neutrals-400 text-[13px]" style={hasUsername ? { marginLeft: 4 } : undefined} numberOfLines={1}>
                {hasUsername ? "· " : ""}{item.lastPostAt ? formatRelativeFromNow(item.lastPostAt) : t("profile.noPostsYet")}
              </Text>
            )}
          </View>
        </View>

        {picking ? (
          <View style={{ width: 22, height: 22, marginRight: 8, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center", borderColor: picked ? kit.activeBg : "rgba(255,255,255,0.4)", backgroundColor: picked ? kit.activeBg : "transparent" }}>
            {picked ? <Icon name="Check" size={15} color={kit.activeInk} /> : null}
          </View>
        ) : showFollowButton && !isSelf ? (
          <GlassFollowButton
            isFollowing={!!user.isFollowing}
            isPending={!!user.isPending}
            isLoading={false}
            followsYou={!!user.followsYou}
            onPress={handleFollow}
            style={{ minWidth: 88 }}
          />
        ) : !onMore ? (
          <Icon name="ChevronRight" size={20} color="#A1A1AA" />
        ) : null}
        {onMore && !isSelf && !picking ? (
          <TouchableOpacity
            onPress={handleMore}
            accessibilityRole="button"
            accessibilityLabel={t("network.moreFor", { name: displayName })}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            style={{ width: 36, height: 44, alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <Icon name="EllipsisVertical" size={18} color="#A1A1AA" />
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
    const displayName = personName(item.user);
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
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} activeOpacity={0.6} onPress={handlePress}>
          <Avatar uri={avatarUrl} size={48} name={displayName} />
        </TouchableOpacity>

        <TouchableOpacity className="flex-1 ml-3 mr-3" activeOpacity={0.6} onPress={handlePress}>
          <View className="flex-row items-center">
            <Text className="text-white font-semibold text-[15px] flex-shrink" style={{ lineHeight: 20 }} numberOfLines={2}>
              {displayName}
            </Text>
            <NameBadge user={item.user} size={15} lineHeight={20} />
          </View>
          {item.user.username && (
            <Text className="text-theme-neutrals-400 text-[13px] mt-0.5" numberOfLines={1}>
              @{item.user.username}
            </Text>
          )}
        </TouchableOpacity>

        <View className="flex-row items-center gap-2">
          <PrimaryButton size="sm" title={t("follow.accept")} onPress={handleAccept} />
          <PrimaryButton size="sm" neutral title={t("follow.decline")} onPress={handleReject} />
        </View>
      </View>
    );
  }
);

/** One tab's box. It keeps its views and its place while another tab is in front. */
function TabPane({ active, children }: { active: boolean; children: React.ReactNode }) {
  return (
    <View
      // Always a view of its own, or its pictures blink as it is shown.
      collapsable={false}
      style={active ? paneStyles.front : paneStyles.behind}
      pointerEvents={active ? "auto" : "none"}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
    >
      {children}
    </View>
  );
}

const paneStyles = StyleSheet.create({
  front: { flex: 1 },
  behind: { ...StyleSheet.absoluteFillObject, opacity: 0 },
});

// Minimal: full-width hairline instead of a rule indented past the avatar.
const RowLine: React.FC = () => {
  const { isMinimal } = useAppTheme();
  return (
    <PaneRow first={false} last={false}>
      {isMinimal ? (
        <View style={{ height: 1, backgroundColor: MINIMAL_HAIRLINE }} />
      ) : (
        <View className="h-[1px] bg-theme-neutrals-800/50 ml-[96px]" />
      )}
    </PaneRow>
  );
};

const personKey = (item: FollowListItem) => item.user.address;

interface PeoplePaneProps extends Pick<FollowUserRowProps, "onPress" | "onToggleFollow" | "onMore" | "onLongPress"> {
  active: boolean;
  /** What the tab in front shows. A tab behind it keeps its own last one. */
  view: PeopleView;
  viewer?: string;
  profile: string;
  isOwner: boolean;
  enabled: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  /** How many rows at the top are new. */
  newCount: number;
  newUsernames?: Set<string>;
  /** Who is ticked, while this list is being cleaned up. */
  picked?: ReadonlySet<string>;
  onPick?: (address: string) => void;
}

/** One of the people tabs. While another tab is in front nothing the screen does redraws it. */
const PeoplePane = React.memo(function PeoplePane({
  active, view: current, viewer, profile, isOwner, enabled, refreshing, onRefresh, newCount, newUsernames,
  onPress, onToggleFollow, onMore, onLongPress, picked, onPick,
}: PeoplePaneProps) {
  const { t } = useTranslation();
  const [view, setView] = useState(current);
  if (active && view !== current) setView(current);
  const people = useNetworkPeople(viewer, profile, view, active && enabled);
  const { items, loadMore } = people;
  // Whether a finger has moved this list yet.
  const reading = useRef(false);
  const startReading = useCallback(() => { reading.current = true; }, []);
  const personDrawn = useAskAhead(items.length, loadMore, PEOPLE_AHEAD);
  const ownFollowing = isOwner && view.tab === "following";

  const renderItem = useCallback(({ item, index }: { item: FollowListItem; index: number }) => {
    // Opening the list asks for what fills it. The rest once a finger moves it.
    if (reading.current) personDrawn(index);
    return (
      <PaneRow first={index === 0} last={index === items.length - 1}><FollowUserRow
        item={item}
        isSelf={!!viewer && lower(item.user.address) === lower(viewer)}
        showFollowButton={!!viewer}
        onPress={onPress}
        onToggleFollow={onToggleFollow}
        onLongPress={onLongPress}
        allowSwipeUnfollow={ownFollowing}
        isNew={index < newCount || !!newUsernames?.has(lower(item.user.username))}
        showFollowsYou={!isOwner || (ownFollowing && view.filter !== "inactive")}
        onMore={onMore}
        picked={picked?.has(lower(item.user.address))}
        onPick={onPick}
      /></PaneRow>
    );
  }, [items.length, viewer, onPress, onToggleFollow, onLongPress, onMore, isOwner, ownFollowing, newCount, newUsernames, personDrawn, view.filter, picked, onPick]);

  const emptyText = () => {
    if (view.search) return t("follow.noMatches", { query: view.search });
    if (view.filter === "inactive") return t("network.noInactive");
    if (view.filter === "notFollowingBack") return t("network.noNotFollowingBack");
    if (view.filter === "notFollowedBack") return t("network.noNotFollowedBack");
    if (view.tab === "friends") return t("network.noFriends");
    return view.tab === "followers" ? t("follow.noFollowersYet") : t("follow.notFollowingAnyone");
  };

  return (
    <TabPane active={active}>
      {people.isLoading ? <PageContentSkeleton count={10} /> : (
        <FlatList
          // Another sort, search or filter is another list: it starts at its top.
          key={`${view.sort}|${view.filter ?? ""}|${view.search}`}
          data={items}
          renderItem={renderItem}
          keyExtractor={personKey}
          ItemSeparatorComponent={RowLine}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={9}
          removeClippedSubviews={false}
          onScrollBeginDrag={startReading}
          onEndReached={loadMore}
          onEndReachedThreshold={PAGE_LEAD}
          refreshControl={
            <DeHubRefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#fff"
              progressBackgroundColor="#1a1a1a"
            />
          }
          ListFooterComponent={people.isLoadingMore
            ? <PageContentSkeleton section pane round count={2} style={{ paddingVertical: 12 }} />
            : <View className="h-6" />}
          ListEmptyComponent={people.failed
            ? <LoadErrorState art="communities" onRetry={() => void people.refetch()} />
            : <PageEmpty icon="communities" title={emptyText()} />}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: TAB_BAR_PAGE_END }}
        />
      )}
    </TabPane>
  );
}, (before, after) => !before.active && !after.active);

const HiddenFollowersMessage: React.FC = () => {
  const { t } = useTranslation();
  return <PageEmpty icon="lock" title={t("follow.privateTitle")} />;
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
  const kit = useKitColors();
  const side = { paddingHorizontal: useSideGap() };
  const { tile } = useFlatStyles();
  const sceneText = useSceneText();
  const isOfficialAccount = lower(address) === OFFICIAL_ACCOUNT_ADDRESS;
  // The last sort picked on this device (web keeps the same key).
  const savedSort = useSavedNetworkSort();
  const [officialSort, setOfficialSort] = useState<SortOption | null>(null);
  const defaultSort = useCallback(
    (tab: TabKey): SortOption => (isOfficialAccount
      ? tab === "followers" ? "oldest" : "recent"
      : savedSort.sort ?? "recent"),
    [isOfficialAccount, savedSort.sort],
  );
  const sortOption = (isOfficialAccount ? officialSort : null) ?? defaultSort(activeTab);
  const sortReady = isOfficialAccount || savedSort.ready;
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const queryClient = useQueryClient();
  const counts = useNetworkCounts(viewerAddress, address);
  const [menuPerson, setMenuPerson] = useState<FollowListItem | null>(null);
  const [reportTarget, setReportTarget] = useState<{ address: string; name: string } | null>(null);
  const [openList, setOpenList] = useState<FollowGroup | null>(null);
  const { groups, looks, ready: groupsReady, synced, editGroups, createGroup, renameGroup, deleteGroup, duplicateGroup, mergeGroups, setLook, toggleMember, addMembers, removeMembers, toggleFavorite, moveGroup } =
    useFollowGroups(isOwner ? viewerAddress : null);
  const invites = useListInvites((isOwner && viewerAddress) || "", synced, editGroups).data?.links;
  /** A link to a list that is gone would let people join nothing. */
  const closeInvites = (ids: string[]) => invites?.filter((l) => ids.includes(l.listId)).forEach((l) => { closeListInvite(l.listId).catch(() => {}); });
  const [showSortPicker, setShowSortPicker] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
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
  const requestsSeenRef = useRef(false);
  const [requestsRefreshing, setRequestsRefreshing] = useState(false);
  const [requestsPage, setRequestsPage] = useState(1);
  const [requestsHasMore, setRequestsHasMore] = useState(true);
  const [requestsLoadingMore, setRequestsLoadingMore] = useState(false);
  const [requestsCount, setRequestsCount] = useState(authUser?.pendingFollowRequests || 0);

  // Remove follower modal state
  const [hideTarget, setHideTarget] = useState<{ address: string; name: string } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ address: string; displayName: string } | null>(null);

  const isOwnFollowingList = isOwner && activeTab === "following";
  const isOwnFollowersList = isOwner && activeTab === "followers";
  const isOwnFriendsList = isOwner && activeTab === "friends";

  // Refreshed a moment after anything that changes the tabs.
  const countsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshCountsSoon = useCallback(() => {
    if (countsTimerRef.current) clearTimeout(countsTimerRef.current);
    countsTimerRef.current = setTimeout(() => refreshNetwork(queryClient, viewerAddress), 800);
  }, [queryClient, viewerAddress]);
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
      base.push({ key: "lists", label: t("network.lists"), count: groupsReady ? groups.length : null });
    }
    return base;
  }, [isOwner, isPrivateAccount, counts, groups.length, groupsReady, t]);

  const emptyTab = !searchQuery && listFilter === "all" && tabs.find((tab) => tab.key === activeTab)?.count === 0;

  // Debounce search
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const showsPeople = activeTab !== "requests" && activeTab !== "lists";
  const view = useMemo<PeopleView>(() => ({
    tab: showsPeople ? (activeTab as PeopleTab) : "following",
    sort: sortOption,
    search: showsPeople ? debouncedSearch.trim() : "",
    filter: showsPeople && listFilter !== "all" ? listFilter : undefined,
  }), [showsPeople, activeTab, sortOption, debouncedSearch, listFilter]);
  const people = useNetworkPeople(viewerAddress, address, view, showsPeople && canViewList && sortReady);
  const { items: data, hasMore, totalCount, isLoading: loading } = people;
  const shownRef = useRef({ data, hasMore });
  shownRef.current = { data, hasMore };
  // A server that counts inactive people can also unfollow many at once.
  const canCleanUp = isOwner && typeof counts?.inactive === "number";
  const cleaning = canCleanUp && isOwnFollowingList && listFilter !== "all";
  const cleanUp = useFollowingCleanUp(viewerAddress, address, view, cleaning);

  // Once the first tab is in, the others are read behind it.
  const firstTabIn = sortReady && (!showsPeople || !loading);
  const followersOpen = isOwner || !(hideFollowers || hideFollowersList);
  const followingOpen = isOwner || !(hideFollowers || hideFollowingList);
  useEffect(() => {
    if (!firstTabIn) return;
    const views: PeopleView[] = [];
    const add = (tab: PeopleTab, filter?: PeopleView["filter"]) => views.push({ tab, sort: defaultSort(tab), search: "", filter });
    if (followersOpen && followingOpen) add("friends");
    if (followingOpen) add("following");
    if (followersOpen) add("followers");
    if (isOwner) add("following", "notFollowingBack");
    warmNetworkPeople(queryClient, viewerAddress, address, views);
  }, [firstTabIn, followersOpen, followingOpen, isOwner, defaultSort, queryClient, viewerAddress, address]);

  // Tabs opened before stay drawn behind the one in view, so going back to one
  // shows it exactly as it was left.
  const pane: PaneKey = listFilter === "notFollowingBack" ? "notFollowingBack" : activeTab;
  const [visited, setVisited] = useState<PaneKey[]>([]);
  if (canViewList && !visited.includes(pane)) setVisited([...visited, pane]);

  // Follow requests data fetching
  const fetchRequests = useCallback(
    async (pageNum: number, isRefresh = false) => {
      if (pageNum === 1) {
        if (isRefresh) {
          setRequestsRefreshing(true);
        } else {
          setRequestsLoading(!requestsSeenRef.current);
        }
      } else {
        setRequestsLoadingMore(true);
      }

      try {
        const response = await getFollowRequests(pageNum, PAGE_LIMIT);
        const items = response.items || [];
        const pagination = response.pagination;

        if (pageNum === 1) {
          requestsSeenRef.current = true;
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
    const othersLeft = shownRef.current.hasMore || shownRef.current.data.some(({ user }) =>
      lower(user.address) !== tappedKey && user.followsYou && !user.isFollowing && !user.isPending);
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

      const shown = findPerson(queryClient, viewerAddress, key) ?? item.user;
      const wantFollow = !(shown?.isFollowing || shown?.isPending);
      const isFollowBack = isOwnFollowersList && !!shown?.followsYou && wantFollow;
      if (!isFollowBack) followBackStreakRef.current = 0;
      else recordFollowBack(key);

      // The row flips on this frame. Nothing else in the list changes.
      desiredFollowRef.current[key] = wantFollow;
      patchPeople(queryClient, viewerAddress, { [key]: { isFollowing: wantFollow, isPending: false } });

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
            } else {
              await unfollowUser(viewerAddress, target);
              serverPending = false;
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
        patchPeople(queryClient, viewerAddress, { [key]: { isFollowing: serverFollowing && !serverPending, isPending: serverPending } });
      }
    },
    [isOwnFollowersList, recordFollowBack, viewerAddress, t, refreshCountsSoon, queryClient]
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
        limit: WHOLE_LIST_PAGE,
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
    followedPeople(queryClient, viewerAddress).forEach((entry) => followingAddresses.add(entry));

    return Array.from(
      new Map(
        allFollowers
          .filter((entry) => {
            const key = lower(entry.user.address);
            return key && key !== lower(viewerAddress) && !followingAddresses.has(key);
          })
          .map((entry) => [lower(entry.user.address), entry]),
      ).values(),
    );
  }, [getEntireFollowList, queryClient, viewerAddress]);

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
        const followed: Parameters<typeof patchPeople>[2] = {};
        keys.forEach((key) => {
          const result = byAddress.get(key);
          if (!result?.ok) { failed += 1; return; }
          const isPending = result.status === "pending";
          followed[key] = { isFollowing: !isPending, followsYou: true, isPending };
        });
        patchPeople(queryClient, viewerAddress, followed);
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
            patchPeople(queryClient, viewerAddress, { [key]: { isFollowing: !isPending, followsYou: true, isPending } });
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
      refreshCountsSoon();
      return { followed: candidates.length - failed, failed };
    } catch (error) {
      console.error("[FollowListScreen] follow back all error:", error);
      return null;
    } finally {
      setIsFollowingBackAll(false);
    }
  }, [isFollowingBackAll, queryClient, refreshCountsSoon, viewerAddress]);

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
    const person = findPerson(queryClient, viewerAddress, followerAddress);
    setRemoveTarget({ address: followerAddress, displayName: person?.displayName || person?.username || t("follow.thisUser") });
  }, [queryClient, viewerAddress, t]);

  const handleConfirmRemoveFollower = useCallback(async () => {
    if (!removeTarget) return;
    const { address: followerAddress } = removeTarget;

    setRemoveTarget(null);

    // Gone at once from the tabs that only hold people who follow you.
    const putBack = dropPerson(queryClient, viewerAddress, address, followerAddress, ["followers", "friends"]);
    try {
      await removeFollower(followerAddress);
      patchPeople(queryClient, viewerAddress, { [lower(followerAddress)]: { followsYou: false } });
      toastInfo(t("network.removedFollower", { name: removeTarget.displayName }));
      refreshCountsSoon();
    } catch (e) {
      console.error("[FollowListScreen] removeFollower error:", e);
      reportActionError(e, t("network.actionFailed"));
      putBack();
    }
  }, [removeTarget, queryClient, viewerAddress, address, t, refreshCountsSoon]);

  const { refetch: refetchPeople } = people;
  const handleRefresh = useCallback(() => {
    if (activeTab === "requests") {
      fetchRequests(1, true);
      return;
    }
    if (canViewList) {
      setRefreshing(true);
      void refetchPeople().finally(() => setRefreshing(false));
    }
  }, [refetchPeople, fetchRequests, canViewList, activeTab]);

  const handleMoreRequests = useCallback(() => {
    if (!requestsLoadingMore && requestsHasMore && !requestsLoading) fetchRequests(requestsPage + 1);
  }, [requestsLoadingMore, requestsHasMore, requestsLoading, requestsPage, fetchRequests]);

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
    setOfficialSort(null);
  }, [setSearchQuery, searchQuery]);

  const { save: saveSort } = savedSort;
  const handleSortChange = useCallback((option: SortOption) => {
    if (isOfficialAccount) setOfficialSort(option);
    else saveSort(option);
    setShowSortPicker(false);
  }, [isOfficialAccount, saveSort]);

  const handleMore = useCallback((item: FollowListItem) => {
    Keyboard.dismiss();
    setMenuPerson(item);
  }, []);

  /** Everything the row's ⋮ drawer can do. */
  const handlePersonAction = useCallback(
    async (action: NetworkPersonAction, item: FollowListItem) => {
      const target = item.user;
      const key = lower(target.address);
      const name = personName(target);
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
          setHideTarget({ address: target.address, name });
          return;
        case "unfollow":
          close();
          if (!followedPeople(queryClient, viewerAddress).has(key)) return;
          handleToggleFollow(item);
          toastWithAction("success", t("network.unfollowed", { name }), t("common.undo"), () => {
            if (!findPerson(queryClient, viewerAddress, key)?.isFollowing) handleToggleFollow(item);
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
            dropPerson(queryClient, viewerAddress, address, key, ["friends", "following", "followers"]);
            dropFromLists(queryClient, viewerAddress, key);
            toastInfo(t("network.blocked", { name }));
            refreshCountsSoon();
          } catch (e) {
            reportActionError(e, t("network.actionFailed"));
          }
          return;
      }
    },
    [handleToggleFollow, navigation, openList, refreshCountsSoon, showUserProfile, t, toggleFavorite, toggleMember, queryClient, viewerAddress, address]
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

  // Rows inside a saved list (Lists tab): all people you follow.
  const renderListPerson = useCallback(
    (item: FollowListItem) => (
      <FollowUserRow
        item={item}
        isSelf={!!viewerAddress && lower(item.user.address) === lower(viewerAddress)}
        showFollowButton={!!viewerAddress}
        onPress={handleUserPress}
        onToggleFollow={handleToggleFollow}
        onMore={handleMore}
      />
    ),
    [viewerAddress, handleUserPress, handleToggleFollow, handleMore]
  );

  const renderRequestItem = useCallback(
    ({ item, index }: { item: FollowRequestItem; index: number }) => (
      <PaneRow first={index === 0} last={index === requestsData.length - 1}>
        <FollowRequestRow
          item={item}
          onAccept={handleAcceptRequest}
          onReject={handleRejectRequest}
          onPress={handleUserPress}
        />
      </PaneRow>
    ),
    [requestsData.length, handleAcceptRequest, handleRejectRequest, handleUserPress]
  );

  const requestKeyExtractor = useCallback((item: FollowRequestItem) => item.requestId, []);

  // Same name as the menu tile that opens it.
  const headerTitle = isOwner
    ? t("network.friends")
    : personHandle({ username }, someone());
  const filterOptions: { id: ListFilter; label: string; count?: number }[] | null = isOwnFollowersList
      ? [{ id: "all", label: t("network.filterAll") }, { id: "notFollowedBack", label: t("network.notFollowedBack") }]
      : canCleanUp && isOwnFollowingList && listFilter !== "notFollowingBack" && !emptyTab
      ? [{ id: "all", label: t("network.filterAll") }, { id: "inactive", label: t("network.inactive"), count: counts?.inactive || undefined }]
      : null;
  const hasVisibleFollowBacks = data.some(({ user }) => user.followsYou && !user.isFollowing && !user.isPending);
  const menuState = menuPerson ? findPerson(queryClient, viewerAddress, menuPerson.user.address) ?? menuPerson.user : null;

  const followBackButtonVisible = isOwnFollowersList && (listFilter === "notFollowedBack" || showFollowBackAll)
    && (hasVisibleFollowBacks || hasMore || isFollowingBackAll || isFindingFollowBacks);

  return (
    <View
      className="flex-1 bg-theme-background"
      style={{ paddingTop: 0 }}
    >
      {/* Header */}
      <ScreenHeader title={headerTitle} />

      <ScenePane pinned>
      <View className="border-b border-theme-neutrals-800"><FadeEdgeRow
        fadeWidth={CHIP_FADE}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ flexGrow: 1 }}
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
      </FadeEdgeRow></View>
      </ScenePane>

      {/* Content */}
      {showsPeople && canViewList ? (
        <>
          {/* Search and Sort Row: nothing to look through in an empty list. */}
          {!emptyTab && <View className="py-3 flex-row items-center gap-3" style={side}>
            <View className="flex-1 flex-row items-center border border-white/10 bg-white/5 rounded-xl px-4 h-10" style={searchMaterial.surface}>
              <SceneGlass />
              <Icon name="Search" size={18} color="#A1A1AA" />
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
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch")}
                  onPress={() => setSearchQuery.complete(searchQuery, "")}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Icon name="CircleX" size={18} color="#A1A1AA" />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              onPress={() => setShowSortPicker(!showSortPicker)}
              className={`h-10 px-3 rounded-xl flex-row items-center ${showSortPicker ? "" : "bg-theme-neutrals-800/60"}`}
              style={showSortPicker ? { backgroundColor: kit.activeBg } : tile}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t("network.sort")}
            >
              <Icon
                name="SlidersHorizontal"
                size={20}
                color={showSortPicker ? kit.activeInk : "#fff"}
              />
            </TouchableOpacity>
          </View>}

          {filterOptions && (
            <View style={{ flexGrow: 0, flexShrink: 0, paddingBottom: 8 }}>
              <PageTabs
                tabs={filterOptions}
                value={listFilter}
                onChange={(id) => setListFilter(id)}
                size="sm"
                style={{ paddingTop: 0, paddingBottom: 0, ...side }}
              />
            </View>
          )}

          {followBackButtonVisible && (
            <View className="pb-3" style={side}>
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
          {showSortPicker && !emptyTab && (
            <View className="pb-3" style={side}>
              <ThemePanel frost={10.5} className="bg-theme-neutrals-800 rounded-xl overflow-hidden">
                {SORT_OPTIONS.map((option, index) => (
                  <TouchableOpacity
                    key={option.key}
                    onPress={() => handleSortChange(option.key)}
                    className={`px-4 py-3.5 flex-row items-center ${
                      index !== SORT_OPTIONS.length - 1 ? "border-b border-theme-neutrals-700/50" : ""
                    }`}
                    activeOpacity={0.6}
                  >
                    <Icon
                      name={option.icon}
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
                      <Icon name="CircleCheck" size={20} color="#F4F4F5" />
                    )}
                  </TouchableOpacity>
                ))}
              </ThemePanel>
            </View>
          )}

          {/* The tab above already counts everyone; a search counts its matches. */}
          {!loading && !!debouncedSearch && totalCount > 0 ? (
            <Text className="px-4 pb-2 text-gray-500 text-sm font-medium" style={sceneText}>
              {t("network.peopleCount", { count: totalCount, n: formatCount(totalCount) })}
            </Text>
          ) : null}
        </>
      ) : null}
      <View className="flex-1">
        {canViewList ? null : <HiddenFollowersMessage />}
        {visited.map((key) => {
          const active = key === pane;
          if (key === "lists") {
            return isOwner && viewerAddress ? (
              <TabPane key={key} active={active}>
                <NetworkLists
                  active={active}
                  viewerAddress={viewerAddress}
                  groups={groups}
                  ready={groupsReady}
                  sort={sortOption}
                  onCreate={(name) => { if (createGroup(name)) haptic.success(); }}
                  onRename={renameGroup}
                  onDelete={(id) => { deleteGroup(id); closeInvites([id]); }}
                  onMove={moveGroup}
                  looks={looks}
                  onLook={setLook}
                  onDuplicate={duplicateGroup}
                  onMerge={(id, others, removeOthers) => { mergeGroups(id, others, removeOthers); if (removeOthers) closeInvites(others); }}
                  onOpenList={setOpenList}
                  renderPerson={renderListPerson}
                  ItemSeparatorComponent={RowLine}
                  onAddMembers={addMembers}
                  onRemoveMembers={removeMembers}
                  onToast={toastInfo}
                />
              </TabPane>
            ) : null;
          }
          if (key === "requests") {
            return (
              <TabPane key={key} active={active}>
                {requestsLoading ? <PageContentSkeleton count={8} /> : (
                <FlatList
                  data={requestsData}
                  renderItem={renderRequestItem}
                  keyExtractor={requestKeyExtractor}
                  ItemSeparatorComponent={RowLine}
                  initialNumToRender={12}
                  maxToRenderPerBatch={10}
                  windowSize={9}
                  removeClippedSubviews={false}
                  onEndReached={handleMoreRequests}
                  onEndReachedThreshold={PAGE_LEAD}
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
                      <PageContentSkeleton section pane round count={2} style={{ paddingVertical: 12 }} />
                    ) : null
                  }
                  ListEmptyComponent={
                    <PageEmpty icon="communities" title={t("follow.noRequests")} />
                  }
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ flexGrow: 1, paddingBottom: TAB_BAR_PAGE_END }}
                />
                )}
              </TabPane>
            );
          }
          return (
            <PeoplePane
              key={key}
              active={active}
              view={view}
              viewer={viewerAddress}
              profile={address}
              isOwner={isOwner}
              enabled={canViewList && sortReady}
              refreshing={refreshing}
              onRefresh={handleRefresh}
              newCount={topRowsAreNew ? newCount : 0}
              newUsernames={marksNew ? newUsernameSet : undefined}
              onPress={handleUserPress}
              onToggleFollow={handleToggleFollow}
              onLongPress={isOwnFollowersList ? handleRemoveFollower : undefined}
              onMore={viewerAddress ? handleMore : undefined}
              picked={cleaning && active ? cleanUp.picked : undefined}
              onPick={cleanUp.toggle}
            />
          );
        })}
      </View>
      {cleaning && data.length > 0 ? <CleanUpBar cleanUp={cleanUp} total={totalCount} /> : null}

      <NetworkPersonSheet
        person={menuPerson}
        onClose={() => setMenuPerson(null)}
        isOwner={isOwner}
        isFollowing={!!(menuState?.isFollowing || menuState?.isPending)}
        followsYou={!!menuState?.followsYou}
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

      <HidePersonSheet person={hideTarget} onClose={() => setHideTarget(null)} />

      {/* Remove Follower confirmation modal */}
      <GlassModal
        visible={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        presentation="center"
        maxHeight="40%"
      >
        <View className="px-5 py-6 items-center">
          <Text className="text-white text-lg font-semibold text-center mb-2">
            {t("follow.removeFollowerTitle")}
          </Text>
          <Text className="text-theme-neutrals-400 text-sm text-center mb-6 leading-5">
            {t("follow.removeFollowerBody", {
              name: removeTarget?.displayName || t("follow.thisUser"),
            })}
          </Text>
          <View className="flex-row gap-3 w-full">
            <KitButton variant="quiet" label={t("follow.cancel")} onPress={() => setRemoveTarget(null)} style={{ flex: 1 }} />
            <KitButton label={t("follow.remove")} onPress={handleConfirmRemoveFollower} style={{ flex: 1 }} />
          </View>
        </View>
      </GlassModal>
      <DeHubRefreshMark refreshing={refreshing || requestsRefreshing} />
    </View>
  );
};

export default FollowListScreen;
