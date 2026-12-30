import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import { MenuViewport } from "../components/Chat/MenuViewport";
import LoadErrorState from "../components/ui/LoadErrorState";
import { useTranslation as _useCopy } from 'react-i18next';
import React, { useState, useCallback, useMemo, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
} from "react-native";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import {
  getRepostUsers,
  getQuotePosts,
  RepostUser,
} from "../services/repost.service";
import { getAvatarUrl } from "../libs/misc";
import { formatCompactNumber } from "../libs/numbers.util";
import Avatar from "../components/common/Avatar";
import ScreenHeader from "../components/ScreenHeader";
import { PageEmpty, PageTabs, PaneRow } from "../components/page/PageKit";
import FeedCard from "../components/Home/FeedCard";
import { useFeedCardVisibility } from "../hooks/useFeedCardVisibility";
import { ScreenNames } from "../navigation/ScreenNames";
import { parseFollowLists } from "../libs/profile-privacy";
import { holdPerson } from "../libs/item-menu";
import { PAGE_LEAD } from "../libs/pageLead";
import { personName } from "../libs/person-name";
import { countWord } from '../libs/count-word';


type RouteParams = {
  RepostQuoteList: {
    tokenId: number | string;
    initialTab?: "reposts" | "quotes";
    repostCount?: number;
    quoteCount?: number;
  };
};

type TabKey = "reposts" | "quotes";

const TAB_OPTIONS: { key: TabKey; labelKey: string }[] = [
  { key: "reposts", labelKey: "screens.repostsTab" },
  { key: "quotes", labelKey: "screens.quotesTab" },
];

const PAGE_LIMIT = 20;


interface RepostUserRowProps {
  item: RepostUser;
  onPress: (address: string) => void;
}

const RepostUserRow: React.FC<RepostUserRowProps> = React.memo(
  ({ item, onPress }) => {
  const { t: _copy } = _useCopy();
    const displayName =
      personName(item);
    const hasUsername = !!item.username;
    const avatarUrl = getAvatarUrl(item.avatarImageUrl);

    const handlePress = useCallback(() => {
      onPress(item.address);
    }, [onPress, item.address]);

    return (
      <TouchableOpacity
        onPress={handlePress}
        onLongPress={() => holdPerson(item, handlePress)}
        className="flex-row items-center px-4 py-3"
        activeOpacity={0.6}
      >
        <Avatar uri={avatarUrl} size={48} name={displayName} />
        <View className="flex-1 ml-3">
          <Text className="text-white font-semibold text-[15px]" numberOfLines={1}>
            {displayName}
          </Text>
          {hasUsername && (
            <Text className="text-theme-neutrals-400 text-sm" numberOfLines={1}>
              @{item.username}
            </Text>
          )}
          {item.followers !== undefined && parseFollowLists((item as any).customs).showCounts && (
            <Text className="text-theme-neutrals-400 text-xs mt-0.5">
              {formatCompactNumber(item.followers)}{countWord(_copy("copy.916a8b871759", { defaultValue: " followers" }), item.followers)}</Text>
          )}
        </View>
      </TouchableOpacity>
    );
  }
);


const RepostQuoteListScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, "RepostQuoteList">>();
  const { showUserProfile } = useUserProfileSheet();

  const {
    tokenId,
    initialTab = "reposts",
    repostCount: initialRepostCount = 0,
    quoteCount: initialQuoteCount = 0,
  } = route.params;

  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);

  const [repostUsers, setRepostUsers] = useState<RepostUser[]>([]);
  const [repostLoading, setRepostLoading] = useState(true);
  const [repostFailed, setRepostFailed] = useState(false);
  const [repostRefreshing, setRepostRefreshing] = useState(false);
  const [repostLoadingMore, setRepostLoadingMore] = useState(false);
  const [repostPage, setRepostPage] = useState(1);
  const [repostHasMore, setRepostHasMore] = useState(true);
  const [repostTotal, setRepostTotal] = useState(initialRepostCount);

  const [quotePosts, setQuotePosts] = useState<any[]>([]);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [quoteRefreshing, setQuoteRefreshing] = useState(false);
  const [quoteLoadingMore, setQuoteLoadingMore] = useState(false);
  const [quotePage, setQuotePage] = useState(1);
  const [quoteHasMore, setQuoteHasMore] = useState(true);
  const [quoteTotal, setQuoteTotal] = useState(initialQuoteCount);

  const fetchReposts = useCallback(
    async (pageNum: number, isRefresh = false) => {
      if (pageNum === 1) {
        isRefresh ? setRepostRefreshing(true) : setRepostLoading(true);
      } else {
        setRepostLoadingMore(true);
      }
      try {
        const res = await getRepostUsers({ tokenId, page: pageNum, limit: PAGE_LIMIT });
        if (pageNum === 1) {
          setRepostUsers(res.result);
        } else {
          setRepostUsers((prev) => [...prev, ...res.result]);
        }
        setRepostHasMore(res.pagination?.hasMore ?? false);
        setRepostTotal(res.pagination?.totalCount ?? res.result.length);
        setRepostPage(pageNum);
        setRepostFailed(false);
      } catch (e) {
        console.error("[RepostQuoteListScreen] fetchReposts error:", e);
        if (pageNum === 1) setRepostFailed(true);
      } finally {
        setRepostLoading(false);
        setRepostRefreshing(false);
        setRepostLoadingMore(false);
      }
    },
    [tokenId]
  );

  const fetchQuotes = useCallback(
    async (pageNum: number, isRefresh = false) => {
      if (pageNum === 1) {
        isRefresh ? setQuoteRefreshing(true) : setQuoteLoading(true);
      } else {
        setQuoteLoadingMore(true);
      }
      try {
        const res = await getQuotePosts({ tokenId, page: pageNum, limit: PAGE_LIMIT });
        if (pageNum === 1) {
          setQuotePosts(res.result);
        } else {
          setQuotePosts((prev) => [...prev, ...res.result]);
        }
        setQuoteHasMore(res.pagination?.hasMore ?? false);
        setQuoteTotal(res.pagination?.totalCount ?? res.result.length);
        setQuotePage(pageNum);
        setQuoteFailed(false);
      } catch (e) {
        console.error("[RepostQuoteListScreen] fetchQuotes error:", e);
        if (pageNum === 1) setQuoteFailed(true);
      } finally {
        setQuoteLoading(false);
        setQuoteRefreshing(false);
        setQuoteLoadingMore(false);
      }
    },
    [tokenId]
  );

  // Initial load
  useEffect(() => {
    if (activeTab === "reposts") {
      setRepostPage(1);
      setRepostHasMore(true);
      fetchReposts(1);
    } else {
      setQuotePage(1);
      setQuoteHasMore(true);
      fetchQuotes(1);
    }
  }, [activeTab, fetchReposts, fetchQuotes]);

  const handleRefresh = useCallback(() => {
    if (activeTab === "reposts") {
      fetchReposts(1, true);
    } else {
      fetchQuotes(1, true);
    }
  }, [activeTab, fetchReposts, fetchQuotes]);

  const handleLoadMore = useCallback(() => {
    if (activeTab === "reposts") {
      if (!repostLoadingMore && repostHasMore && !repostLoading) {
        fetchReposts(repostPage + 1);
      }
    } else {
      if (!quoteLoadingMore && quoteHasMore && !quoteLoading) {
        fetchQuotes(quotePage + 1);
      }
    }
  }, [
    activeTab,
    repostLoadingMore, repostHasMore, repostLoading, repostPage, fetchReposts,
    quoteLoadingMore, quoteHasMore, quoteLoading, quotePage, fetchQuotes,
  ]);

  const handleUserPress = useCallback(
    (address: string) => {
      showUserProfile(address);
    },
    [showUserProfile]
  );

  const handleTabChange = useCallback((tab: TabKey) => {
    setActiveTab(tab);
  }, []);

  const renderRepostItem = useCallback(
    ({ item, index }: { item: RepostUser; index: number }) => (
      <PaneRow first={index === 0} last={index === repostUsers.length - 1}>
        <RepostUserRow item={item} onPress={handleUserPress} />
      </PaneRow>
    ),
    [handleUserPress, repostUsers.length]
  );

  const repostKeyExtractor = useCallback(
    (item: RepostUser) => item.address,
    []
  );

  const quoteKeyExtractor = useCallback(
    (item: any) => String(item.tokenId || item.id || item._id),
    []
  );

  const {
    viewabilityConfig,
    onViewableItemsChanged,
    isItemVisible,
    isItemAutoplayActive,
    visibilityExtraData,
  } = useFeedCardVisibility(quoteKeyExtractor);

  const renderQuoteItem = useCallback(
    ({ item }: { item: any }) => {
      const key = quoteKeyExtractor(item);
      return (
        <View className="px-4 mb-3">
          <FeedCard
            item={item}
            isVisible={isItemVisible(key)}
            isAutoplayActive={isItemAutoplayActive(key)}
          />
        </View>
      );
    },
    [quoteKeyExtractor, isItemVisible, isItemAutoplayActive]
  );

  const repostFooter = useMemo(() => {
    if (repostLoadingMore) {
      return (
        <PageContentSkeleton section pane count={2} style={{ paddingVertical: 12 }} />
      );
    }
    return <View className="h-6" />;
  }, [repostLoadingMore]);

  const quoteFooter = useMemo(() => {
    if (quoteLoadingMore) {
      return (
        <PageContentSkeleton section pane count={2} style={{ paddingVertical: 12 }} />
      );
    }
    return <View className="h-6" />;
  }, [quoteLoadingMore]);

  const repostEmpty = useMemo(() => {
    if (repostLoading) return null;
    if (repostFailed) return <LoadErrorState art="posts" onRetry={() => fetchReposts(1)} />;
    return (
      <PageEmpty icon="posts" title={t("screens.noRepostsYet")} />
    );
  }, [repostLoading, repostFailed, fetchReposts, t]);

  const quoteEmpty = useMemo(() => {
    if (quoteLoading) return null;
    if (quoteFailed) return <LoadErrorState art="posts" onRetry={() => fetchQuotes(1)} />;
    return (
      <PageEmpty icon="posts" title={t("screens.noQuotesYet")} />
    );
  }, [quoteLoading, quoteFailed, fetchQuotes, t]);

  const isLoading = activeTab === "reposts" ? repostLoading : quoteLoading;
  const isRefreshing = activeTab === "reposts" ? repostRefreshing : quoteRefreshing;

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader
        title={t("screens.repostsQuotes")}
        tabs={
          <PageTabs
            value={activeTab}
            onChange={handleTabChange}
            tabs={TAB_OPTIONS.map((tab) => ({
              id: tab.key,
              label: t(tab.labelKey),
              count: (tab.key === "reposts" ? repostTotal : quoteTotal) || undefined,
            }))}
          />
        }
      />

      {/* Content */}
      {isLoading ? (
        <PageContentSkeleton count={8} />
      ) : activeTab === "reposts" ? (
        // Each tab keys its own list. Reused in place across a tab switch,
        // FlatList throws on onViewableItemsChanged appearing or going away.
        <FlatList
          key="reposts"
          data={repostUsers}
          renderItem={renderRepostItem}
          keyExtractor={repostKeyExtractor}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={PAGE_LEAD}
          refreshControl={
            <DeHubRefreshControl
              refreshing={repostRefreshing}
              onRefresh={handleRefresh}
              tintColor="#F4F4F5"
              progressBackgroundColor="#1D1F21"
            />
          }
          ListFooterComponent={repostFooter}
          ListEmptyComponent={repostEmpty}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: TAB_BAR_PAGE_END }}
        />
      ) : (
        <MenuViewport>
        <FlatList
          key="quotes"
          data={quotePosts}
          renderItem={renderQuoteItem}
          keyExtractor={quoteKeyExtractor}
          windowSize={7}
          maxToRenderPerBatch={4}
          initialNumToRender={4}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          extraData={visibilityExtraData}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={PAGE_LEAD}
          refreshControl={
            <DeHubRefreshControl
              refreshing={quoteRefreshing}
              onRefresh={handleRefresh}
              tintColor="#F4F4F5"
              progressBackgroundColor="#1D1F21"
            />
          }
          ListFooterComponent={quoteFooter}
          ListEmptyComponent={quoteEmpty}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: TAB_BAR_PAGE_END, paddingTop: 8 }}
        />
        </MenuViewport>
      )}
      <DeHubRefreshMark refreshing={repostRefreshing || quoteRefreshing} />
    </View>
  );
};

export default RepostQuoteListScreen;
