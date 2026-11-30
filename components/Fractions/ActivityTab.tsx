/**
 * The tape: what has actually traded, market-wide.
 *
 * The listing grid only shows what people are asking, which is exactly the
 * number that is wrong when nothing is selling. Settled trades are the only
 * prices here somebody actually paid, so a first-time seller prices off this.
 */
import React, { useCallback, useMemo } from "react";
import { View, Text, StyleSheet, Pressable, FlatList } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import { DhbCoin } from "../common/DhbCoin";
import { DeHubLoader } from "../DeHubLoader";
import { KitButton, PageEmpty, PageSection } from "../page/PageKit";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
import { fmt, relativeTime, shortAddress, OK, WARN } from "./fractionFormat";
import { useTokenPrices } from "../../hooks/useStores";
import { useRecentTrades, type FractionTrade } from "../../hooks/useFractionMarket";

import { formatCount } from '../../libs/format-count';
const STATUS: Record<string, { key: string; color: string }> = {
  settled: { key: "fractions.statusSettled", color: OK },
  awaiting_delivery: { key: "fractions.statusAwaitingFractions", color: WARN },
  awaiting_payment: { key: "fractions.statusAwaitingPayment", color: WARN },
};

interface Props {
  onOpenPost: (tokenId: string) => void;
}

const NO_TRADES: FractionTrade[] = [];
const tradeKey = (trade: FractionTrade) => trade.id;

const ActivityTab: React.FC<Props> = ({ onOpenPost }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { data: trades = NO_TRADES, isLoading, isError, isFetching, refetch, isRefetching } = useRecentTrades(40);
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
  // re-render every row of the tape.
  const renderItem = useCallback(({ item }: { item: FractionTrade }) => {
    const status = STATUS[item.status] || STATUS.settled;
    return (
      <PageSection flush>
      <Pressable
        style={styles.row}
        onPress={() => onOpenPost(item.token_id)}
        accessibilityRole="button"
        accessibilityLabel={t("fractions.postNumber", { id: item.token_id })}
      >
        <View style={styles.rowHead}>
          <Text style={styles.post} numberOfLines={1}>
            {t("fractions.postNumber", { id: item.token_id })}
          </Text>
          <Icon name="Clock" size={11} color="#52525B" />
          <Text style={styles.time}>{relativeTime(item.created_at, t)}</Text>
        </View>
        <View style={styles.rowBody}>
          <View style={styles.rowMain}>
            <Text style={styles.qty}>{t("fractions.fractionCount", { count: item.quantity })}</Text>
            <View style={styles.inline}>
              <Text style={styles.addr}>{shortAddress(item.seller_address)}</Text>
              <Icon name="ArrowRight" size={11} color="#52525B" />
              <Text style={styles.addr}>{shortAddress(item.buyer_address)}</Text>
            </View>
          </View>
          <View style={styles.rowRight}>
            {item.price_per_fraction > 0 ? (
              <View style={styles.inline}>
                <DhbCoin size={13} />
                <Text style={styles.total}>{fmt(item.quantity * item.price_per_fraction)}</Text>
              </View>
            ) : (
              <Text style={styles.total}>{t("fractions.freeBadge")}</Text>
            )}
            <Text style={[styles.status, { color: status.color }]}>{t(status.key)}</Text>
          </View>
        </View>
      </Pressable>
      </PageSection>
    );
  }, [onOpenPost, t]);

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
      data={isLoading ? NO_TRADES : trades}
      keyExtractor={tradeKey}
      renderItem={renderItem}
      ListHeaderComponent={header}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
      showsVerticalScrollIndicator={false}
      refreshControl={<DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#fff" />}
      // Only shown while the list is empty, so a failed refetch never hides
      // trades that are already cached.
      ListEmptyComponent={
        isLoading ? (
          <View style={styles.center}>
            <DeHubLoader size={56} />
          </View>
        ) : isError ? (
          <PageEmpty
            icon="stats"
            title={t("fractions.loadFailed")}
            action={<KitButton label={t("common.retry")} onPress={() => refetch()} disabled={isFetching} />}
          />
        ) : (
          <PageEmpty icon="stats" title={t("fractions.nothingTradedYet")} />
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
  row: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 4 },
  post: { flex: 1, color: "#A1A1AA", fontSize: 12 },
  time: { color: "#52525B", fontSize: 10.5, flexShrink: 0 },
  rowBody: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  rowMain: { flex: 1, minWidth: 0, gap: 3 },
  rowRight: { alignItems: "flex-end", gap: 3, flexShrink: 0 },
  qty: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  addr: { color: "#808089", fontSize: 11, fontFamily: "monospace" },
  total: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", flexShrink: 0 },
  status: { fontSize: 10.5, fontWeight: "500" },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 56, gap: 10 },
  emptyText: { color: "#A1A1AA", fontSize: 13, textAlign: "center" },
  retry: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.08)" },
  retryBusy: { opacity: 0.5 },
  retryText: { color: "#F4F4F5", fontSize: 13, fontWeight: "600" },
});

export default ActivityTab;
