/**
 * Everything happening on the market as a social feed (see ActivityFeed),
 * under the settled-trade totals: what people actually paid, not what they ask.
 */
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, StyleSheet, FlatList } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DhbCoin } from "../common/DhbCoin";
import { KitButton, PageEmpty, useKitColors } from "../page/PageKit";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
import { fmt } from "./fractionFormat";
import { useTokenPrices } from "../../hooks/useStores";
import { useRecentTrades } from "../../hooks/useFractionMarket";
import { ActivityRow, ActivityRowSkeleton, useMarketActivity } from "./ActivityFeed";
import type { MarketActivityEvent } from "../../services/collect.service";
import type { NftTarget } from "../../services/nft-market.service";
import { formatCount } from '../../libs/format-count';

interface Props {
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

const ActivityTab: React.FC<Props> = ({ includePayments, onOpenPost, onOpenNft }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { data: trades = [], refetch: refetchTrades } = useRecentTrades(40);
  const feed = useMarketActivity(includePayments);
  const events = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? NO_EVENTS, [feed.data]);
  const [pulling, setPulling] = useState(false);
  const onRefresh = async () => {
    setPulling(true);
    await Promise.all([feed.refetch(), refetchTrades()]).catch(() => {});
    setPulling(false);
  };
  const { data: prices } = useTokenPrices();
  const dhbUsd = prices?.DHB ?? 0;

  const summary = useMemo(() => {
    const settled = trades.filter((trade) => trade.status === "settled");
    if (!settled.length) return null;
    const volume = settled.reduce((sum, trade) => sum + trade.quantity * trade.price_per_fraction, 0);
    // Free giveaways are trades too, but not a price anyone paid.
    const fractions = settled
      .filter((trade) => trade.price_per_fraction > 0)
      .reduce((sum, trade) => sum + trade.quantity, 0);
    return { count: settled.length, volume, avgPrice: fractions > 0 ? volume / fractions : 0 };
  }, [trades]);

  // Kept between renders so a refresh spinner or a price tick does not
  // re-render every row.
  const renderItem = useCallback(({ item }: { item: MarketActivityEvent }) => (
    <View style={styles.rowWrap}>
      <ActivityRow event={item} onOpenPost={onOpenPost} onOpenNft={onOpenNft} />
    </View>
  ), [onOpenPost, onOpenNft]);

  const header = summary ? (
    <View style={styles.stats}>
      <View style={styles.stat}>
        <Text style={styles.statLabel}>{t("fractions.trades")}</Text>
        <Text style={styles.statValue}>{formatCount(summary.count)}</Text>
      </View>
      <View style={styles.stat}>
        <Text style={styles.statLabel}>{t("fractions.volume")}</Text>
        <View style={styles.inline}>
          <Text style={styles.statValue}>{fmt(summary.volume, 0)}</Text>
          <DhbCoin size={11} />
        </View>
      </View>
      <View style={styles.stat}>
        <Text style={styles.statLabel} numberOfLines={1}>
          {t("fractions.avgPerFraction")}
        </Text>
        <Text style={styles.statValue}>{fmt(summary.avgPrice, 3)}</Text>
        {dhbUsd > 0 && <Text style={styles.statSub}>${(summary.avgPrice * dhbUsd).toFixed(4)}</Text>}
      </View>
    </View>
  ) : null;

  return (
    <FlatList
      data={feed.isLoading ? NO_EVENTS : events}
      keyExtractor={eventKey}
      renderItem={renderItem}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={header}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
      showsVerticalScrollIndicator={false}
      onEndReachedThreshold={0.6}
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
        feed.isLoading ? (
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
  statLabel: { color: "#808089", fontSize: 10, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.4 },
  statValue: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", flexShrink: 0 },
  statSub: { color: "#808089", fontSize: 10 },
  rowWrap: { paddingHorizontal: 16 },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 56, gap: 10 },
});

export default ActivityTab;
