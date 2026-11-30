import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, ScrollView, ActivityIndicator, Pressable, Text, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import ProfileImageGrid from "./ProfileImageGrid";
import { getUnifiedFeed, type FeedRange, type FeedSortBy, type UnifiedFeedItem } from "../../services/feed.unified.service";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import ProfileEmptyState from "./ProfileEmptyState";
import { isTabListFresh, readTabList, writeTabList } from "../../libs/tab-list-cache";
import { PaneScrollView } from "./profilePaneScroll";

interface ImagesRouteProps {
  /** Channel toolbar state, threaded to the API rather than applied on screen. */
  sortBy?: FeedSortBy;
  sortOrder?: "asc" | "desc";
  search?: string;
  category?: string;
  range?: FeedRange;
  isPPV?: boolean;
  hasBounty?: boolean;
  isLocked?: boolean;
  address?: string;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  listHeader?: React.ReactElement | null;
}

const ImagesRoute: React.FC<ImagesRouteProps> = ({
  address,
  onScroll,
  listHeader,
  sortBy,
  sortOrder,
  search,
  category,
  range,
  isPPV,
  hasBounty,
  isLocked,
}) => {
  const { t } = useTranslation();
  const cacheKey = JSON.stringify(["images", address, sortBy, sortOrder, search, category, range, isPPV, hasBounty, isLocked]);
  const [cached] = useState(() => readTabList<UnifiedFeedItem>(cacheKey));
  const [images, setImages] = useState<UnifiedFeedItem[]>(() => cached?.items ?? []);
  const [loading, setLoading] = useState(() => !cached);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pageRef = useRef(cached?.page ?? 1);
  const endRef = useRef(cached?.end ?? false);
  const navigation = useNavigation<any>();

  const fetchImages = useCallback(async (page: number) => {
    if (!address) return;
    try {
      const res = await getUnifiedFeed({
        minter: address,
        postType: "feed-images",
        sortBy: sortBy ?? "createdAt",
        sortOrder: sortOrder ?? "desc",
        search: search || undefined,
        category: category || undefined,
        range,
        // Only ever true — `false` would exclude free posts rather than widen.
        isPPV: isPPV || undefined,
        hasBounty: hasBounty || undefined,
        isLocked: isLocked || undefined,
        status: "all",
        page,
        limit: 21,
      });
      if (page === 1) {
        setImages(res.result || []);
      } else {
        setImages((prev) => [...prev, ...(res.result || [])]);
      }
      if (!res.result || res.result.length < 21 || !res.pagination?.hasMore) {
        endRef.current = true;
      }
    } catch (e: any) {
      if (page === 1) setError(e?.message || t("common.failedToLoad"));
    }
  }, [address, sortBy, sortOrder, search, category, range, isPPV, hasBounty, isLocked]);

  const load = useCallback(() => {
    if (!address) return;
    // Back on this tab a moment after leaving it: show what it had, as it was.
    const hit = readTabList<UnifiedFeedItem>(cacheKey);
    if (hit && isTabListFresh(hit)) {
      setImages(hit.items);
      pageRef.current = hit.page;
      endRef.current = hit.end;
      setLoading(false);
      return;
    }
    // An older copy stays on screen while page one refreshes underneath it.
    if (!hit) setLoading(true);
    setError(null);
    pageRef.current = 1;
    endRef.current = false;
    fetchImages(1).finally(() => setLoading(false));
    // cacheKey is derived from the same inputs as fetchImages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, fetchImages]);

  useEffect(() => {
    if (!loading && images.length > 0) writeTabList(cacheKey, images, pageRef.current, endRef.current);
  }, [cacheKey, images, loading]);

  useEffect(() => {
    load();
  }, [load]);

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || endRef.current || loading) return;
    setLoadingMore(true);
    const nextPage = pageRef.current + 1;
    pageRef.current = nextPage;
    await fetchImages(nextPage);
    setLoadingMore(false);
  }, [loadingMore, loading, fetchImages]);

  const handleImagePress = useCallback(
    (index: number) => {
      navigation.navigate(ScreenNames.ImageFeed, {
        initialIndex: index,
        initialItems: images,
        feedParams: { minter: address, postType: "feed-images", sortBy: "createdAt", sortOrder: "desc" },
      });
    },
    [images, navigation, address],
  );

  if (loading) {
    return (
      <PaneScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40 }}>
          <ActivityIndicator color="#fff" />
        </View>
      </PaneScrollView>
    );
  }

  if (error) {
    return (
      <PaneScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, paddingHorizontal: 24, gap: 12 }}>
          <Icon name="WifiOff" size={48} color="#808089" />
          <Text style={{ color: "#A6A9AC", fontSize: 14, textAlign: "center" }}>{error}</Text>
          <Pressable
            onPress={load}
            hitSlop={8}
            style={{ height: 40, borderWidth: 1, borderColor: "rgba(255,255,255,0.30)", borderRadius: 12, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "500" }}>{t("common.retry")}</Text>
          </Pressable>
        </View>
      </PaneScrollView>
    );
  }

  if (images.length === 0) {
    return (
      <PaneScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <ProfileEmptyState
          kind="images"
          title={t("profile.noImages")}
          subtitle={t("profile.noImagesSub")}
        />
      </PaneScrollView>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ProfileImageGrid images={images} onImagePress={handleImagePress} onScroll={onScroll} ListHeaderComponent={listHeader} />
      {loadingMore && (
        <View style={{ alignItems: "center", paddingVertical: 16 }}>
          <ActivityIndicator color="#fff" />
        </View>
      )}
    </View>
  );
};

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins); that should not rebuild this tab and its list.
export default React.memo(ImagesRoute);
