/**
 * The Activity tab's numbers (same as web MarketPulse): six plain questions
 * about real fraction sales for a period you pick, with the change against
 * the period just before.
 */
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { supabase } from "../../services/supabase";
import { PageSection, useKitColors } from "../page/PageKit";
import SkeletonBlock from "../Feed/SkeletonBlock";
import { formatCount } from "../../libs/format-count";
import { getCommunityOwnership } from "../../services/fraction-history.service";
import {
  PULSE_PERIODS, marketPulse, type PulseListing, type PulsePeriod, type PulseTrade,
} from "../../libs/market-pulse";

export function useMarketPulseData() {
  return useQuery({
    queryKey: ["market-pulse"],
    queryFn: async () => {
      const [trades, listings] = await Promise.all([
        supabase
          .from("fraction_trades")
          .select("token_id,seller_address,buyer_address,quantity,price_per_fraction,status,created_at,listing_id")
          .eq("status", "settled")
          .order("created_at", { ascending: false })
          .limit(5000),
        supabase
          .from("fraction_listings")
          .select("id,token_id,seller_address,creator_address,quantity,filled_quantity,updated_at")
          .limit(5000),
      ]);
      if (trades.error) throw trades.error;
      if (listings.error) throw listings.error;
      return { trades: (trades.data || []) as PulseTrade[], listings: (listings.data || []) as PulseListing[] };
    },
    staleTime: 60_000,
  });
}

/** What fans hold today. It has no period, so it sits under the sales numbers. */
function CommunityOwned() {
  const { t } = useTranslation();
  const c = useKitColors();
  const { data } = useQuery({ queryKey: ["community-ownership"], queryFn: getCommunityOwnership, staleTime: 10 * 60_000 });
  if (!data) return null;
  const stats = [
    { key: "community", value: `${data.percent}%` },
    { key: "communityFractions", value: formatCount(data.fractions) },
    { key: "communityOwners", value: formatCount(data.owners) },
    { key: "communityCreators", value: formatCount(data.creators) },
  ];
  return (
    <View style={[styles.grid, styles.community, { borderTopColor: c.hairline }]} testID="community-owned">
      {stats.map((s) => (
        <View key={s.key} style={styles.stat}>
          <Text style={styles.label} numberOfLines={1}>{t(`fractions.pulse.${s.key}`)}</Text>
          <Text style={styles.value}>{s.value}</Text>
        </View>
      ))}
    </View>
  );
}

export default function MarketPulse() {
  const { t } = useTranslation();
  const c = useKitColors();
  const [period, setPeriod] = useState<PulsePeriod>("7d");
  const { data, isLoading } = useMarketPulseData();
  const stats = useMemo(() => (data ? marketPulse(data.trades, data.listings, period) : null), [data, period]);
  if (!stats) {
    // The six numbers keep their place while they load, so the list below stays put.
    if (!isLoading) return null;
    return (
      <PageSection>
        <View style={styles.wrap} testID="market-pulse-loading">
          <View style={styles.periods}><View style={styles.period} /></View>
          <View style={styles.grid}>
            {Array.from({ length: 6 }, (_, i) => (
              <View key={i} style={styles.stat}>
                <SkeletonBlock className="w-20 h-3 rounded" />
                <SkeletonBlock className="w-12 h-5 rounded" />
              </View>
            ))}
          </View>
        </View>
      </PageSection>
    );
  }

  return (
    <PageSection>
    <View style={styles.wrap} testID="market-pulse">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periods}>
        {PULSE_PERIODS.map((p) => {
          const on = p === period;
          return (
            <Pressable
              key={p}
              onPress={() => setPeriod(p)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.period, { backgroundColor: on ? c.activeBg : c.chipBg }]}
            >
              <Text style={[styles.periodText, { color: on ? c.activeInk : c.chipInk }]}>{t(`fractions.pulse.period_${p}`)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.grid}>
        {stats.map((s) => (
          <View key={s.key} style={styles.stat}>
            <Text style={styles.label} numberOfLines={1}>{t(`fractions.pulse.${s.key}`)}</Text>
            <View style={styles.valueRow}>
              <Text style={styles.value}>{formatCount(s.value)}</Text>
              {s.change?.kind === "new" ? (
                <Text style={styles.newText}>{t("fractions.pulse.new")}</Text>
              ) : s.change && s.change.kind !== "same" ? (
                <Text style={[styles.change, { color: s.change.kind === "up" ? "#34D399" : "#F87171" }]}>
                  {s.change.kind === "up" ? "↑" : "↓"} {s.change.pct}%
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>
      <CommunityOwned />
    </View>
    </PageSection>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  periods: { gap: 6 },
  period: { height: 28, paddingHorizontal: 12, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  periodText: { fontSize: 12, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  community: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14 },
  stat: { width: "50%", height: 43, gap: 4, paddingRight: 8 },
  label: { color: "#A1A1AA", fontSize: 12, fontWeight: "600" },
  valueRow: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  value: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", fontVariant: ["tabular-nums"] },
  change: { fontSize: 11, fontWeight: "600" },
  newText: { color: "#A1A1AA", fontSize: 10, fontWeight: "600" },
});
