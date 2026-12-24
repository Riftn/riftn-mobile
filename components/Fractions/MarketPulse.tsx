/**
 * The Activity tab's numbers (same as web MarketPulse): six plain questions
 * about real fraction sales for a period you pick, with the change against
 * the period just before. Tap a card for what it means.
 */
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { supabase } from "../../services/supabase";
import { useKitColors } from "../page/PageKit";
import { formatCount } from "../../libs/format-count";
import {
  PULSE_PERIODS, marketPulse, type PulseKey, type PulseListing, type PulsePeriod, type PulseTrade,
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

export default function MarketPulse() {
  const { t } = useTranslation();
  const c = useKitColors();
  const [period, setPeriod] = useState<PulsePeriod>("7d");
  const [open, setOpen] = useState<PulseKey | null>(null);
  const { data, isLoading } = useMarketPulseData();
  const stats = useMemo(() => (data ? marketPulse(data.trades, data.listings, period) : null), [data, period]);
  if (!stats) {
    // The six numbers keep their place while they load, so the list below stays put.
    if (!isLoading) return null;
    return (
      <View style={styles.wrap} testID="market-pulse-loading">
        <View style={styles.periods}><View style={styles.period} /></View>
        <View style={styles.grid}>
          {Array.from({ length: 6 }, (_, i) => <View key={i} style={[styles.card, styles.cardWait]} />)}
        </View>
      </View>
    );
  }

  return (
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
          <Pressable
            key={s.key}
            onPress={() => setOpen(open === s.key ? null : s.key)}
            accessibilityRole="button"
            accessibilityLabel={`${t(`fractions.pulse.${s.key}`)}: ${s.value}. ${t("fractions.pulse.info")}`}
            style={[styles.card, open === s.key && styles.cardOpen]}
          >
            <View style={styles.cardTop}>
              <Text style={styles.label} numberOfLines={1}>{t(`fractions.pulse.${s.key}`)}</Text>
              <Text style={styles.info}>ⓘ</Text>
            </View>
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
          </Pressable>
        ))}
      </View>

      {open ? (
        <Text style={styles.note}>
          {t(`fractions.pulse.${open}Info`)}{period !== "all" ? ` ${t("fractions.pulse.compare")}` : ""}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, marginBottom: 12, gap: 10 },
  periods: { gap: 6 },
  period: { height: 28, paddingHorizontal: 12, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  periodText: { fontSize: 12, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: {
    width: "48.5%",
    padding: 12,
    gap: 4,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  cardWait: { height: 63 },
  cardOpen: { borderColor: "rgba(255,255,255,0.30)" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  label: { flex: 1, color: "#808089", fontSize: 10, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.4 },
  info: { color: "#5A5A63", fontSize: 12 },
  valueRow: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  value: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", fontVariant: ["tabular-nums"] },
  change: { fontSize: 11, fontWeight: "600" },
  newText: { color: "#A1A1AA", fontSize: 10, fontWeight: "600" },
  note: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 12,
    lineHeight: 18,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
});
