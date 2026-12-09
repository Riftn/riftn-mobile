/**
 * Post Info > Reach: impressions and "Where views came from" for the picked
 * date range. Same card as web's ReachSources; fed by the reach beacon
 * (services/viewSource.service.ts).
 */
import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatPostDate } from "../../../i18n/post-timestamp";
import type { PostStats } from "../../../services/post-stats.service";
import { StatTile, StatsCard, TileGrid, fmt, s } from "./StatsParts";
import { sourceRows } from "../../../libs/reach-sources";

export { sourceRows };

export type ReachRangeId = "24h" | "7" | "30" | "90" | "all";

function NewChip() {
  const { t } = useTranslation();
  return (
    <View style={{ backgroundColor: "#FFFFFF", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, alignSelf: "center" }}>
      <Text style={{ color: "#000000", fontSize: 9, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.4 }}>{t("postStats.new")}</Text>
    </View>
  );
}

export default function ReachSources({ sources, range }: { sources: NonNullable<PostStats["sources"]>; range: ReachRangeId }) {
  const { t, i18n } = useTranslation();
  const r = sources.ranges?.[range] ?? sources.ranges?.all;
  if (!r) return null;
  const rows = sourceRows(r.bySource || {});
  const since = formatPostDate(new Date(sources.since), i18n.language, { day: "numeric", month: "short", year: "numeric" });
  const title = range === "all"
    ? t("postStats.rangeTitleAll")
    : range === "24h"
      ? t("postStats.range24hTitle")
      : t("postStats.rangeTitleDays", { n: range });
  const fade = (i: number) => Math.max(0.25, 1 - i * 0.2);

  return (
    <>
      <StatsCard title={title} aside={t("postStats.countingSince", { date: since })}>
        <TileGrid cols={2}>
          <StatTile
            label={t("postStats.impressions")}
            value={<Text>{fmt(r.impressions)}</Text>}
            sub={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={s.sub}>{t("postStats.impressionsSub")}</Text>
                <NewChip />
              </View>
            }
          />
          <StatTile
            label={t("postStats.viewsTracked")}
            value={fmt(r.views)}
            sub={r.impressions > 0
              ? t("postStats.viewRate", { pct: Math.min(100, Math.round((r.views / r.impressions) * 100)) })
              : t("postStats.inThisRange")}
          />
        </TileGrid>
      </StatsCard>

      <StatsCard title={t("postStats.whereFrom")}>
        {rows.length ? (
          <View style={{ gap: 12 }} testID="reach-sources">
            <View style={[s.track, { gap: 2 }]}>
              {rows.map((row, i) => (
                <View key={row.key} style={{ height: "100%", width: `${Math.max(row.pct, 1)}%`, backgroundColor: "#FFFFFF", opacity: fade(i) }} />
              ))}
            </View>
            <View style={{ gap: 8 }}>
              {rows.map((row, i) => (
                <View key={row.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={[s.legendDot, { width: 8, height: 8, borderRadius: 4, opacity: fade(i) }]} />
                  <Text style={[s.muted, { flex: 1, fontSize: 14, color: "rgba(255,255,255,0.8)" }]} numberOfLines={1}>{t(`postStats.source.${row.key}`)}</Text>
                  <Text style={s.sub}>{fmt(row.n)}</Text>
                  <Text style={[s.strong, { width: 44, textAlign: "right", fontSize: 14, fontVariant: ["tabular-nums"] }]}>{row.pct}%</Text>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <Text style={s.sub}>{t("postStats.whereFromEmpty", { date: since })}</Text>
        )}
      </StatsCard>
    </>
  );
}
