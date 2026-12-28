/**
 * New, returning and regular viewers plus followers, week by week. Shared by
 * Post Info (one post) and Earnings (every post), same as web. Weeks are
 * rolling 7-day windows ending today, so the last one is always a full week.
 */
import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatPostDate } from "../../../i18n/post-timestamp";
import type { AudienceWeeks as AudienceWeeksData } from "../../../services/post-stats.service";
import { ChartChange, TrendChart } from "../../charts/TrendChart";
import { KitButton } from "../../page/PageKit";
import { StatTile, TileGrid, fmt, s } from "./StatsParts";

const at = (list: number[] | undefined, i: number) => (i >= 0 ? list?.[i] ?? 0 : 0);

/** Calm stand-in while the server can't split viewers yet. */
function ComingShortly() {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 4 }}>
      <Text style={[s.strong, { fontSize: 13, lineHeight: 17 }]}>{t("audienceWeeks.soonTitle")}</Text>
      <Text style={[s.muted, { lineHeight: 16 }]}>{t("audienceWeeks.soonBody")}</Text>
    </View>
  );
}

export default function AudienceWeeks({ data, failed, onRetry }: {
  /** Undefined or null: not available from the server yet. */
  data: AudienceWeeksData | null | undefined;
  failed?: boolean;
  onRetry?: () => void;
}) {
  const { t, i18n } = useTranslation();
  if (failed) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Text style={[s.muted, { flex: 1 }]}>{t("audienceWeeks.loadFailed")}</Text>
        {onRetry ? <KitButton variant="quiet" label={t("common.retry")} onPress={onRetry} /> : null}
      </View>
    );
  }
  if (!data || !data.weeks?.length) return <ComingShortly />;

  const n = data.weeks.length;
  const last = n - 1;
  const total = (i: number) => at(data.newViewers, i) + at(data.returning, i) + at(data.regular, i);
  const nowTotal = total(last);
  const prev = (list: number[]) => (n > 1 ? at(list, last - 1) : null);
  const followersPct = nowTotal > 0 ? Math.round((at(data.followers, last) / nowTotal) * 100) : null;
  const day = (d: string, long = false) => formatPostDate(
    new Date(`${d}T12:00:00Z`),
    i18n.language,
    long ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" },
  );
  const endOf = (d: string) => {
    const x = new Date(`${d}T12:00:00Z`);
    x.setUTCDate(x.getUTCDate() + 6);
    return x.toISOString().slice(0, 10);
  };
  const anyone = data.weeks.some((_, i) => total(i) > 0);
  const change = (list: number[]) => <ChartChange now={at(list, last)} before={prev(list)} format={fmt} size={11} />;

  return (
    <View style={{ gap: 12 }}>
      <TileGrid cols={2}>
        <StatTile label={t("audienceWeeks.new")} value={fmt(at(data.newViewers, last))} sub={change(data.newViewers)} />
        <StatTile label={t("audienceWeeks.returning")} value={fmt(at(data.returning, last))} sub={change(data.returning)} />
        <StatTile label={t("audienceWeeks.regular")} value={fmt(at(data.regular, last))} sub={change(data.regular)} />
        <StatTile
          label={t("audienceWeeks.followers")}
          value={fmt(at(data.followers, last))}
          sub={(
            <View style={{ gap: 2 }}>
              {followersPct != null ? <Text style={s.sub}>{t("audienceWeeks.followersShare", { pct: followersPct })}</Text> : null}
              {change(data.followers)}
            </View>
          )}
        />
      </TileGrid>
      {anyone && n > 1 ? (
        <View style={{ gap: 8 }}>
          <Text style={s.muted}>{t("audienceWeeks.perWeek")}</Text>
          <TrendChart
            kind="bars"
            height={104}
            label={t("audienceWeeks.perWeek")}
            format={fmt}
            parts={[t("audienceWeeks.regular"), t("audienceWeeks.returning"), t("audienceWeeks.new")]}
            points={data.weeks.map((w, i) => ({
              tick: day(w),
              title: t("postStats.rangeTitleCustom", { from: day(w), to: day(endOf(w), true) }),
              values: [at(data.regular, i), at(data.returning, i), at(data.newViewers, i)],
            }))}
          />
        </View>
      ) : !anyone ? (
        <Text style={s.muted}>{t("audienceWeeks.empty")}</Text>
      ) : null}
      <Text style={s.sub}>{t("audienceWeeks.howCounted")}</Text>
    </View>
  );
}
