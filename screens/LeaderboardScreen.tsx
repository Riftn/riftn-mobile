import { metrics, explain, scoreText, personal, type Metric, type AudienceFields } from "../libs/audience-board";
import { rankLive, type LiveMetric } from "../libs/live-board";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  Image,
  Linking,
  TouchableOpacity,
  ActivityIndicator,
  ListRenderItem,
  Platform,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import Animated from "react-native-reanimated";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageTabs } from "../components/page/PageKit";
import { CollapsibleHeader } from "../components/common/CollapsibleHeader";
import { useCollapsibleScreen } from "../hooks/useCollapsibleScreen";
import LeaderboardCategoryPills, {
  DEFAULT_SORT_CATEGORY,
  SortCategory,
  PillKey,
} from "../components/Leaderboard/LeaderboardCategoryPills";
import LeaderboardTimePills, { TimePeriod } from "../components/Leaderboard/LeaderboardTimePills";
import LeaderboardSearchBar from "../components/Leaderboard/LeaderboardSearchBar";
import LeaderboardRowItem, {
  LBRow,
} from "../components/Leaderboard/LeaderboardRow";
import LeaderboardSkeleton from "../components/Leaderboard/LeaderboardSkeleton";
import {
  getLeaderboard,
  peekLeaderboard,
  refreshMyLeaderboardPosition,
  type LeaderboardUser,
} from "../services/leaderboard.service";
import { getAffiliateLeaderboard, getAffiliateLinkViewsLeaderboard } from "../services/affiliate-leaderboard";
import { getOgChallengeLeaderboard } from "../services/og-challenge-leaderboard";
import { applyLeaderboardRules } from "../libs/leaderboard-rules";
import { getAvatarUrl } from "../libs/misc";
import { toastError, toastInfo, toastSuccess } from "../libs/toast";
import { theme } from "../theme";
import { useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { ScreenNames } from "../navigation/ScreenNames";
import { useLeaderboardLive } from "../hooks/useLeaderboardLive";
import { holdPerson } from "../libs/item-menu";

// Fixed row height for getItemLayout: py-3.5 (14pt) either side of a 40pt avatar.
const ROW_HEIGHT = 68;
// Client-side cooldown on "Refresh my position"; the server holds a ten-minute one.
const REFRESH_ME_COOLDOWN_MS = 30_000;

type SortDirection = "desc" | "asc";
/** What the Affiliates board ranks on: people who joined, or visits to the invite link. */
type AffiliateMetric = "joined" | "views";

interface ListHeaderContentProps {
  sortCategory: SortCategory;
  onCategoryChange: (cat: PillKey) => void;
  period: TimePeriod;
  onPeriodChange: (period: TimePeriod) => void;
  searchQuery: string;
  onSearchChange: (text: string) => void;
  onSearchFocus: () => void;
  sortDirection: SortDirection;
  onToggleDirection: () => void;
  onRefreshMe: () => void;
  refreshMeBusy: boolean;
  refreshMeCooldown: boolean;
  showRefreshMe: boolean;
  affiliateMetric: AffiliateMetric;
  onAffiliateMetricChange: (metric: AffiliateMetric) => void;
  liveMetric: LiveMetric;
  onLiveMetricChange: (metric: LiveMetric) => void;
  metric: Metric;
  chooseMetric: (metric: Metric) => void;
  position: string;
}

/** What the OG Challenge board counts, with the way to an invite link. */
const OgChallengeNote: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  return (
    <View className="mx-4 mb-3 rounded-2xl border border-theme-neutrals-700 px-4 py-3">
      <Text className="text-white text-sm font-semibold">
        {t("leaderboard.ogChallengeTitle", "Bring back the OG holders")}
      </Text>
      <Text className="text-theme-neutrals-300 text-sm mt-1">
        {t(
          "leaderboard.ogChallengeBody",
          "Invite people who still hold tokens. When they join with your invite link and keep their tokens in their Riftn wallet, they count for you here.",
        )}
      </Text>
      <TouchableOpacity
        onPress={() => navigation.navigate(ScreenNames.Affiliate)}
        activeOpacity={0.7}
        accessibilityRole="button"
        hitSlop={{ top: 8, bottom: 8 }}
      >
        <Text className="text-white text-sm font-semibold mt-2 underline">
          {t("leaderboard.ogChallengeCta", "Get your invite link")}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const ListHeaderContent = React.memo<ListHeaderContentProps>(
  ({
    sortCategory,
    onCategoryChange,
    period,
    onPeriodChange,
    searchQuery,
    onSearchChange,
    onSearchFocus,
    sortDirection,
    onToggleDirection,
    onRefreshMe,
    refreshMeBusy,
    refreshMeCooldown,
    showRefreshMe,
    affiliateMetric,
    onAffiliateMetricChange,
    liveMetric,
    onLiveMetricChange,
    metric, chooseMetric, position,
  }) => {
    const { t } = useTranslation();
    const refreshDisabled = refreshMeBusy || refreshMeCooldown;
    return (
      <View>
        <LeaderboardCategoryPills active={sortCategory} onSelect={onCategoryChange} />
        {sortCategory === "affiliates" ? (
          <PageTabs<AffiliateMetric>
            size="sm"
            value={affiliateMetric}
            onChange={onAffiliateMetricChange}
            style={{ paddingHorizontal: 16, paddingTop: 2 }}
            tabs={[
              { id: "joined", label: t("leaderboard.joined") },
              { id: "views", label: t("leaderboard.linkViews") },
            ]}
          />
        ) : null}
        {sortCategory === "live" ? (
          <PageTabs<LiveMetric>
            size="sm"
            value={liveMetric}
            onChange={onLiveMetricChange}
            style={{ paddingHorizontal: 16, paddingTop: 2 }}
            tabs={[
              { id: "longest", label: t("leaderboard.liveLongest") },
              { id: "total", label: t("leaderboard.liveTotal") },
            ]}
          />
        ) : null}
        {sortCategory === "likes" && <>
          <PageTabs<Metric>
            size="sm" value={metric} onChange={chooseMetric}
            style={{ paddingHorizontal: 16, paddingTop: 2 }}
            tabs={(Object.keys(metrics) as Metric[]).map(id => ({ id, label: metrics[id] }))}
          />
          <Text className="mx-4 my-1 text-xs text-theme-neutrals-400">{explain(metric)}</Text>
          {!!position && <Text className="mx-4 mb-1 text-sm font-semibold text-theme-neutrals-50">{position}</Text>}
        </>}
        {sortCategory !== "likes" || metric !== "rising" ? <LeaderboardTimePills active={period} onSelect={onPeriodChange} /> : null}
        {sortCategory === "ogChallenge" ? <OgChallengeNote /> : null}
        <LeaderboardSearchBar value={searchQuery} onChangeText={onSearchChange} onFocus={onSearchFocus} />
        <View className="mx-4 mb-2 flex-row items-center justify-between">
          <TouchableOpacity
            onPress={onToggleDirection}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            className="flex-row items-center"
            accessibilityRole="button"
          >
            <Ionicons
              name={sortDirection === "desc" ? "arrow-down" : "arrow-up"}
              size={14}
              color={theme.colors.neutrals[400]}
              style={{ marginRight: 4 }}
            />
            <Text className="text-theme-neutrals-400 text-xs">
              {sortDirection === "desc" ? t("leaderboard.highestFirst") : t("leaderboard.lowestFirst")}
            </Text>
          </TouchableOpacity>
          {showRefreshMe ? (
            <TouchableOpacity
              onPress={onRefreshMe}
              disabled={refreshDisabled}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8 }}
              className={`flex-row items-center px-3 py-1.5 rounded-lg border border-theme-neutrals-600 ${
                refreshDisabled ? "opacity-50" : ""
              }`}
              accessibilityRole="button"
            >
              {refreshMeBusy ? (
                <ActivityIndicator size="small" color={theme.colors.neutrals[400]} style={{ marginRight: 6 }} />
              ) : (
                <Ionicons
                  name="refresh-outline"
                  size={14}
                  color={theme.colors.neutrals[400]}
                  style={{ marginRight: 6 }}
                />
              )}
              <Text className="text-theme-neutrals-300 text-xs font-medium">
                {refreshMeCooldown ? t("leaderboard.cooldownActive") : t("leaderboard.refreshPosition")}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  }
);

const toRow = (u: LeaderboardUser & { directReferrals?: number; secondaryReferrals?: number; linkViews?: number; ogDhb?: number; rank?: number }): LBRow => ({
  rank: u.rank ?? 0,
  account: u.account,
  username: u.username || "",
  displayName: u.userDisplayName || u.username || "",
  avatarUrl: getAvatarUrl(u.avatarUrl, 40),
  total: u.total === null ? null : u.total ?? 0,
  sentTips: u.sentTips ?? 0,
  receivedTips: u.receivedTips ?? 0,
  followers: u.followers ?? 0,
  likes: u.likes ?? 0,
  subscribers: u.subscribers ?? 0,
  directReferrals: u.directReferrals,
  secondaryReferrals: u.secondaryReferrals,
  linkViews: u.linkViews,
  ogDhb: u.ogDhb,
  delta: u.delta,
  badgeBalance: u.badgeBalance,
  badgeLock: u.badgeLock,
  hideBadgeAndBalance: u.hideBadgeAndBalance,
  linkedWallets: u.linkedWallets,
  liveLongest: u.liveLongest,
  liveTotal: u.liveTotal,
  liveStreams: u.liveStreams,
  liveTitle: u.liveTitle,
  liveAt: u.liveAt,
  isLive: u.isLive,
});

/**
 * The default board as this session last loaded it, ready for the first
 * frame: the page reopens with its rows instead of a skeleton, then refreshes.
 */
const keptRows = (): LBRow[] | null => {
  const entries = peekLeaderboard(DEFAULT_SORT_CATEGORY, "all")?.result?.byWalletBalance;
  if (!entries?.length) return null;
  return applyLeaderboardRules(entries, { sort: DEFAULT_SORT_CATEGORY, period: "all" }).map(toRow);
};

const LeaderboardScreen = () => {
  const { t } = useTranslation();
  const { headerProps, listProps, refreshOffset, headerHeight, showHeader } = useCollapsibleScreen();
  const navigation = useNavigation<any>();
  const authUser = useUser();
  const { showUserProfile } = useUserProfileSheet();

  const [kept] = useState(keptRows);
  const [data, setData] = useState<(LBRow & AudienceFields)[]>(kept ?? []);
  const [metric, setMetric] = useState<Metric>("posts");
  const metricRef = useRef<Metric>("posts");
  const [loading, setLoading] = useState(!kept); // only for initial load
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [sortCategory, setSortCategory] = useState<SortCategory>(DEFAULT_SORT_CATEGORY);
  const [selectedPill, setSelectedPill] = useState<SortCategory>(DEFAULT_SORT_CATEGORY);
  const [period, setPeriod] = useState<TimePeriod>("all");
  const [selectedPeriod, setSelectedPeriod] = useState<TimePeriod>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [switching, setSwitching] = useState(false);
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [affiliateMetric, setAffiliateMetric] = useState<AffiliateMetric>("joined");
  const affiliateMetricRef = useRef<AffiliateMetric>("joined");
  const [liveMetric, setLiveMetric] = useState<LiveMetric>("longest");
  const [refreshMeBusy, setRefreshMeBusy] = useState(false);
  const [refreshMeCooldown, setRefreshMeCooldown] = useState(false);
  const hasLoadedOnce = useRef(!!kept);
  // With kept rows the first focus would ask a second time, beside the
  // initial load below.
  const skipFirstFocus = useRef(!!kept);
  const pendingCategoryRef = useRef<SortCategory>(DEFAULT_SORT_CATEGORY);
  const pendingPeriodRef = useRef<TimePeriod>("all");
  // Only the newest request may commit; a slow earlier one must not overwrite it.
  const requestSeq = useRef(0);
  const cooldownTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(
    async (sort: SortCategory, nextPeriod: TimePeriod, opts: { isRefresh?: boolean; force?: boolean } = {}) => {
      const { isRefresh = false, force = false } = opts;
      const seq = ++requestSeq.current;
      // Only show skeleton on very first load
      if (!hasLoadedOnce.current && !isRefresh) setLoading(true);
      try {
        let entries: Array<LeaderboardUser & { directReferrals?: number; secondaryReferrals?: number; linkViews?: number; ogDhb?: number }>;
        if (sort === "ogChallenge") {
          entries = await getOgChallengeLeaderboard(nextPeriod);
        } else if (sort === "affiliates") {
          entries = affiliateMetricRef.current === "views"
            ? await getAffiliateLinkViewsLeaderboard(nextPeriod)
            : await getAffiliateLeaderboard(nextPeriod);
        } else {
          const res = await getLeaderboard({ sort, period: nextPeriod, force, metric: metricRef.current });
          if (!res.success || !res.data?.result?.byWalletBalance) {
            throw new Error(res.error || "leaderboard-unavailable");
          }
          entries = res.data.result.byWalletBalance;
        }
        if (seq !== requestSeq.current) return;
        // The OG board ranks on the same referral count as the affiliates one.
        const ranked = sort === "likes" ? entries : applyLeaderboardRules(entries, { sort, period: nextPeriod });
        // Update data and filters together to prevent flash
        setData(ranked.map(row => sort === "likes" ? { ...row, ...toRow(row) } : toRow(row)));
        setSortCategory(sort);
        setPeriod(nextPeriod);
        setError(false);
        hasLoadedOnce.current = true;
      } catch (err) {
        if (seq !== requestSeq.current) return;
        console.warn("[Leaderboard] load failed:", err);
        setError(true);
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setRefreshing(false);
          setSwitching(false);
        }
      }
    },
    []
  );

  // On a failed switch, the committed category/period is what the list shows.
  useEffect(() => {
    if (!error) return;
    pendingCategoryRef.current = sortCategory;
    pendingPeriodRef.current = period;
    setSelectedPill(sortCategory);
    setSelectedPeriod(period);
  }, [error, sortCategory, period]);

  // Initial load
  useEffect(() => {
    loadData(DEFAULT_SORT_CATEGORY, "all");
  }, [loadData]);

  // A tip or follow re-reads the board on screen if it is one that moved;
  // the minute tick re-reads whatever is showing.
  useLeaderboardLive(
    useCallback((sorts: string[] | null) => {
      if (!hasLoadedOnce.current) return;
      const sort = pendingCategoryRef.current;
      if (sorts && !sorts.includes(sort)) return;
      loadData(sort, pendingPeriodRef.current, { isRefresh: true, force: true });
    }, [loadData])
  );

  // Coming back to the tab re-reads the board; the two-minute memory cache in
  // the service keeps a quick tab flick from hitting the network.
  useFocusEffect(
    useCallback(() => {
      if (skipFirstFocus.current) {
        skipFirstFocus.current = false;
        return;
      }
      if (!hasLoadedOnce.current) return;
      loadData(pendingCategoryRef.current, pendingPeriodRef.current, { isRefresh: true });
    }, [loadData])
  );

  useEffect(
    () => () => {
      if (cooldownTimer.current) clearTimeout(cooldownTimer.current);
    },
    []
  );

  const handleCategoryChange = useCallback(
    (cat: PillKey) => {
      if (cat === pendingCategoryRef.current && !error) return;
      pendingCategoryRef.current = cat;
      setSelectedPill(cat); // instant visual feedback on pills
      setSearchQuery("");
      setError(false);
      setSwitching(true);
      loadData(cat, pendingPeriodRef.current);
    },
    [loadData, navigation, error]
  );

  const handlePeriodChange = useCallback(
    (next: TimePeriod) => {
      if (next === pendingPeriodRef.current && !error) return;
      pendingPeriodRef.current = next;
      setSelectedPeriod(next);
      setError(false);
      setSwitching(true);
      loadData(pendingCategoryRef.current, next);
    },
    [loadData, error]
  );

  const handleAffiliateMetricChange = useCallback(
    (next: AffiliateMetric) => {
      if (next === affiliateMetricRef.current) return;
      affiliateMetricRef.current = next;
      setAffiliateMetric(next);
      setSearchQuery("");
      setSortDirection("desc");
      setError(false);
      setSwitching(true);
      loadData(pendingCategoryRef.current, pendingPeriodRef.current);
    },
    [loadData]
  );

  // Both figures come with the board, so the switch only re-ranks it.
  const handleLiveMetricChange = useCallback((next: LiveMetric) => {
    setLiveMetric(next);
    setSortDirection("desc");
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData(sortCategory, period, { isRefresh: true, force: true });
  }, [loadData, sortCategory, period]);

  const handleRetry = useCallback(() => {
    setError(false);
    setSwitching(true);
    loadData(pendingCategoryRef.current, pendingPeriodRef.current, { force: true });
  }, [loadData]);

  const toggleDirection = useCallback(() => {
    setSortDirection((d) => (d === "desc" ? "asc" : "desc"));
  }, []);

  const handleRefreshMe = useCallback(async () => {
    if (refreshMeBusy || refreshMeCooldown) return;
    if (!authUser?.walletAddress && !authUser?.address) {
      toastError(null, t("leaderboard.noWalletAddress"));
      return;
    }
    setRefreshMeBusy(true);
    try {
      const result = await refreshMyLeaderboardPosition();
      if (!result.success) {
        toastError(null, result.error || t("leaderboard.refreshFailed"));
        return;
      }
      const balance = (result.balance ?? 0).toLocaleString();
      if (result.added) {
        toastSuccess(t("leaderboard.addedToLeaderboard", { balance }));
      } else {
        toastInfo(result.reason || t("leaderboard.balanceTooLow", { balance }));
      }
      setRefreshMeCooldown(true);
      cooldownTimer.current = setTimeout(() => setRefreshMeCooldown(false), REFRESH_ME_COOLDOWN_MS);
      loadData(sortCategory, period, { isRefresh: true, force: true });
    } catch (err) {
      console.warn("[Leaderboard] refresh position failed:", err);
      toastError(null, t("leaderboard.refreshFailed"));
    } finally {
      setRefreshMeBusy(false);
    }
  }, [refreshMeBusy, refreshMeCooldown, authUser, t, loadData, sortCategory, period]);

  // Search thins the list and the toggle reverses it; neither renumbers —
  // `rank` was assigned once against the whole board.
  const filteredData = useMemo(() => {
    const board = sortCategory === "live"
      ? rankLive(data, liveMetric).map((row, i) => ({ ...row, rank: i + 1 }))
      : data;
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? board.filter(
          (row) =>
            row.username.toLowerCase().includes(q) ||
            row.title?.toLowerCase().includes(q) ||
            row.displayName.toLowerCase().includes(q) ||
            row.account.toLowerCase().includes(q)
        )
      : board;
    return sortDirection === "desc" ? list : [...list].reverse();
  }, [data, searchQuery, sortDirection, sortCategory, liveMetric]);

  const handlePressRow = useCallback(
    (username: string) => {
      if (!username) return;
      showUserProfile(username);
    },
    [showUserProfile]
  );

  const keyExtractor = useCallback((item: LBRow & AudienceFields) => item.streamId || item.account, []);
  const chooseMetric = useCallback((next: Metric) => {
    if (metricRef.current === next && !error) return;
    metricRef.current = next;
    setMetric(next);
    setSearchQuery("");
    setSortDirection("desc");
    setError(false);
    setSwitching(true);
    loadData("likes", pendingPeriodRef.current);
  }, [error, loadData]);
  const wallet = authUser?.walletAddress || authUser?.address;
  const position = wallet && sortCategory === "likes" && !switching && !error
    ? personal(data.filter(row => row.account.toLowerCase() === wallet.toLowerCase()), metric) : "";

  const renderItem: ListRenderItem<LBRow & AudienceFields> = useCallback(
    ({ item }) => sortCategory === "likes" ? (
      <TouchableOpacity style={{height: ROW_HEIGHT}} className="flex-row items-center px-4"
        onPress={() => {
          if (item.streamId && item.tokenId != null) {
            void Linking.openURL("https://riftn.com/app/post/" + item.tokenId).catch(() => handlePressRow(item.username));
          } else handlePressRow(item.username);
        }}
        onLongPress={() => holdPerson(
          { address: item.account, username: item.username, displayName: item.displayName, avatarImageUrl: item.avatarUrl },
          () => handlePressRow(item.username),
        )}>
        <Text className="w-10 text-theme-neutrals-400">{item.rank}</Text>
        {!!(item.thumbnail || item.avatarUrl) && <Image source={{uri: item.thumbnail || item.avatarUrl}}
          style={{width: item.thumbnail ? 56 : 38, height: 38, borderRadius: item.thumbnail ? 8 : 19, marginRight: 10}} />}
        <View className="flex-1 mr-2">
          <Text numberOfLines={1} className="font-semibold text-theme-neutrals-50">{item.title || item.displayName || item.account}</Text>
          <Text numberOfLines={1} className="text-xs text-theme-neutrals-400">{item.detail || (item.username ? "@" + item.username : item.account)}</Text>
        </View>
        <View className="items-end">
          <Text className="font-semibold text-theme-neutrals-50">{scoreText(metric, item.score ?? 0)}</Text>
          {item.movement != null && <Text style={{color: item.movement > 0 ? "#10b981" : item.movement < 0 ? "#ef4444" : "#888"}}>
            {item.movement > 0 ? "↑ " + item.movement : item.movement < 0 ? "↓ " + -item.movement : "—"}
          </Text>}
        </View>
      </TouchableOpacity>
    ) : (
      <LeaderboardRowItem
        item={item}
        sort={sortCategory}
        period={period}
        liveMetric={liveMetric}
        onPress={handlePressRow}
      />
    ),
    [sortCategory, period, liveMetric, handlePressRow, metric]
  );

  const getItemLayout = useCallback(
    (_: any, index: number) => ({
      length: ROW_HEIGHT,
      offset: headerHeight + ROW_HEIGHT * index,
      index,
    }),
    [headerHeight]
  );

  const renderEmpty = useCallback(
    () => (
      <PageEmpty
        icon="trophy"
        title={
          data.length === 0 && period !== "all"
            ? t("leaderboard.noDataForPeriod")
            : t("leaderboard.noUsersFound")
        }
      />
    ),
    [data.length, period, t]
  );

  const renderListHeader = useCallback(
    () => (
      <ListHeaderContent
        metric={metric}
        chooseMetric={chooseMetric}
        position={position}
        sortCategory={selectedPill}
        onCategoryChange={handleCategoryChange}
        period={selectedPeriod}
        onPeriodChange={handlePeriodChange}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchFocus={showHeader}
        sortDirection={sortDirection}
        onToggleDirection={toggleDirection}
        onRefreshMe={handleRefreshMe}
        refreshMeBusy={refreshMeBusy}
        refreshMeCooldown={refreshMeCooldown}
        showRefreshMe={Boolean(authUser) && selectedPill === "holdings"}
        affiliateMetric={affiliateMetric}
        onAffiliateMetricChange={handleAffiliateMetricChange}
        liveMetric={liveMetric}
        onLiveMetricChange={handleLiveMetricChange}
      />
    ),
    [
      metric, chooseMetric, position,
      affiliateMetric,
      handleAffiliateMetricChange,
      liveMetric,
      handleLiveMetricChange,
      selectedPill,
      handleCategoryChange,
      selectedPeriod,
      handlePeriodChange,
      searchQuery,
      showHeader,
      sortDirection,
      toggleDirection,
      handleRefreshMe,
      refreshMeBusy,
      refreshMeCooldown,
      authUser,
    ]
  );

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      {(loading && !refreshing) || switching ? (
        <View style={{ paddingTop: headerHeight }}>
          <LeaderboardSkeleton />
        </View>
      ) : error ? (
        <View className="flex-1 justify-center" style={{ paddingTop: headerHeight }}>
          <PageEmpty
            icon="trophy"
            title={t("leaderboard.failedToLoad")}
            action={<KitButton label={t("leaderboard.retry")} onPress={handleRetry} />}
          />
        </View>
      ) : (
        <Animated.FlatList
          {...listProps()}
          data={filteredData}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <DeHubRefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#fff"
              progressViewOffset={refreshOffset}
            />
          }
          initialNumToRender={10}
          // Keep two screens of fixed-height rows warm on each side on Android.
          windowSize={Platform.OS === "android" ? 5 : 10}
          maxToRenderPerBatch={4}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === "android"}
          getItemLayout={getItemLayout}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />
      )}
      {/* Search box and category pills ride with the title bar, the way the
          Explore header does — they are chrome, not list content. Rendered
          after the list so it draws over it on Android. */}
      <CollapsibleHeader {...headerProps}>
        <ScreenHeader title={t("nav.leaderboard")} subtitle={t("leaderboard.subtitle")} icon="trophy" />
        <View className="bg-theme-neutrals-900">{renderListHeader()}</View>
      </CollapsibleHeader>
      <DeHubRefreshMark refreshing={refreshing} topInset={refreshOffset} />
    </View>
  );
};

export default LeaderboardScreen;
