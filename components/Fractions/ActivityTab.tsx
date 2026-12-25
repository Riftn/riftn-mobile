/**
 * Everything happening on the market as a social feed (see ActivityFeed),
 * under the market pulse: six plain numbers about real sales (MarketPulse).
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, FlatList } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import MarketPulse from "./MarketPulse";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KitButton, PageEmpty, useKitColors, PaneRow } from "../page/PageKit";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
import { ActivityRow, ActivityRowSkeleton, MARKET_ACTIVITY_PAGE, useMarketActivity } from "./ActivityFeed";
import type { MarketActivityEvent } from "../../services/collect.service";
import type { NftTarget } from "../../services/nft-market.service";
import { PAGE_LEAD } from "../../libs/pageLead";

interface Props {
  /** Narrows the feed to one market, without the market pulse on top (Fractions > Activity). */
  only?: "fractions";
  includePayments: boolean;
  onOpenPost: (tokenId: string) => void;
  onOpenNft?: (n: NftTarget) => void;
}

const NO_EVENTS: MarketActivityEvent[] = [];
const eventKey = (e: MarketActivityEvent) => e.id;

/** Hairline between rows, in the theme's own line colour. */
function Separator() {
  const c = useKitColors();
  return <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 68, marginRight: 16, backgroundColor: c.hairline }} />;
}

const ActivityTab: React.FC<Props> = ({ only, includePayments, onOpenPost, onOpenNft }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const feed = useMarketActivity(includePayments);
  const events = useMemo(() => {
    const all = feed.data?.pages.flatMap((p) => p.items) ?? NO_EVENTS;
    return only ? all.filter((e) => e.market === only) : all;
  }, [feed.data, only]);
  // One list carries both markets, so keep reading until a narrowed one has
  // something to show. Six pages is far enough back to stop looking.
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = feed;
  const pages = feed.data?.pages.length ?? 0;
  const looking = !!only && events.length < MARKET_ACTIVITY_PAGE / 2 && !!hasNextPage && !isFetchNextPageError && pages < 6;
  useEffect(() => {
    if (looking && !isFetchingNextPage) void fetchNextPage();
  }, [looking, isFetchingNextPage, fetchNextPage]);
  const [pulling, setPulling] = useState(false);
  const onRefresh = async () => {
    setPulling(true);
    await Promise.all([feed.refetch(), queryClient.invalidateQueries({ queryKey: ["market-pulse"] })]).catch(() => {});
    setPulling(false);
  };
  // Kept between renders so a refresh spinner or a price tick does not
  // re-render every row.
  const count = events.length;
  const renderItem = useCallback(({ item, index }: { item: MarketActivityEvent; index: number }) => (
    <PaneRow first={index === 0} last={index === count - 1}>
      {index > 0 ? <Separator /> : null}
      <View style={styles.rowWrap}>
        <ActivityRow event={item} onOpenPost={onOpenPost} onOpenNft={onOpenNft} />
      </View>
    </PaneRow>
  ), [onOpenPost, onOpenNft, count]);

  const header = only ? null : <MarketPulse />;

  return (
    <FlatList
      data={feed.isLoading ? NO_EVENTS : events}
      keyExtractor={eventKey}
      renderItem={renderItem}
      ListHeaderComponent={header}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
      showsVerticalScrollIndicator={false}
      onEndReachedThreshold={PAGE_LEAD}
      onEndReached={() => {
        if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
      }}
      refreshControl={<DeHubRefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor="#fff" />}
      ListFooterComponent={
        feed.isFetchingNextPage ? (
          <View style={styles.rowWrap}>
            {[0, 1, 2].map((i) => <ActivityRowSkeleton key={i} index={i} />)}
          </View>
        ) : null
      }
      // Only shown while the list is empty, so a failed refetch never hides
      // rows that are already cached.
      ListEmptyComponent={
        feed.isLoading || looking ? (
          <View style={styles.rowWrap} testID="activity-loading">
            {Array.from({ length: 8 }, (_, i) => <ActivityRowSkeleton key={i} index={i} />)}
          </View>
        ) : feed.isError ? (
          <PageEmpty
            icon="stats"
            title={t("fractions.loadFailed")}
            action={<KitButton label={t("common.retry")} onPress={() => feed.refetch()} disabled={feed.isFetching} />}
          />
        ) : (
          <PageEmpty icon="stats" title={t("fractions.feed.empty", { defaultValue: "Nothing has happened yet" })} />
        )
      }
    />
  );
};

const styles = StyleSheet.create({
  content: {},
  stats: { flexDirection: "row", gap: 8, marginBottom: 10, paddingHorizontal: 16 },
  stat: {
    flex: 1,
    padding: 12,
    gap: 3,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  statLabel: { color: "#808089", fontSize: 12, fontWeight: "600" },
  statValue: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", flexShrink: 0 },
  statSub: { color: "#808089", fontSize: 10 },
  rowWrap: { paddingHorizontal: 16 },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 56, gap: 10 },
});

export default ActivityTab;
