/**
 * Site traffic, the app's half of web's Stats page traffic section.
 *
 * Reads the same public endpoint web does (riftn.com/api/stats, the Cloudflare
 * Worker that queries Cloudflare's analytics for the zone), so both show the
 * same edge-measured numbers. `ok: false` is a real answer (analytics not
 * configured) and renders as its own state; a failed request hides the
 * section rather than taking the member numbers below it down too.
 */
import React, { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { PageSection } from "../page/PageKit";
import { getCountryFlag } from "../../libs/radio-browser";
import { correctVisitors, smoothToday, summarizeTraffic, type SiteStatsBreakdownDay, type SiteStatsDay, type SiteStatsZone } from "../../libs/site-traffic";

import { formatCount } from '../../libs/format-count';
import { appLocale } from '../../libs/date.util';
import { lastIndexes, previousSlice, windowIndexes, type DayWindow } from '../../libs/chart-compare';
import { ChartChange, CompareToggle, TrendChart } from '../charts/TrendChart';
const ENDPOINT = "https://riftn.com/api/stats";

type SiteStats =
  | { ok: true; daily: SiteStatsDay[]; breakdown: SiteStatsBreakdownDay[]; zones?: SiteStatsZone[] }
  | { ok: false; reason: string; message?: string };

async function fetchSiteStats(): Promise<SiteStats> {
  const res = await fetch(ENDPOINT, { headers: { Accept: "application/json" } });
  const body = (await res.json()) as SiteStats;
  if (!body || typeof body !== "object" || !("ok" in body)) throw new Error("Unexpected stats response");
  return body;
}

const compact = (n: number) => formatCount(n);

function dayLabel(date: string, long = false): string {
  try {
    return new Date(`${date}T12:00:00Z`).toLocaleDateString(appLocale() || "en", long
      ? { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
      : { day: "numeric", month: "short", timeZone: "UTC" });
  } catch {
    return date;
  }
}

const average = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

function Tile({ label, value, hint, change }: { label: string; value: string; hint?: string; change?: React.ReactNode }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
      {hint ? <Text style={styles.metricHint}>{hint}</Text> : null}
      {change ? <View style={{ marginTop: 3 }}>{change}</View> : null}
    </View>
  );
}

function ShareRow({ label, value, total }: { label: string; value: number; total: number }) {
  const pct = total > 0 ? value / total : 0;
  return (
    <View style={styles.shareRow}>
      <View style={styles.shareTop}>
        <Text style={styles.shareLabel} numberOfLines={1}>{label}</Text>
        <Text style={styles.shareValue}>{compact(value)}</Text>
      </View>
      <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(2, pct * 100)}%` }]} /></View>
    </View>
  );
}

export default function TrafficSection({ days, custom }: { days: number | null; /** A picked custom range; overrides `days`. */ custom?: DayWindow | null }) {
  const { t } = useTranslation();
  const [compare, setCompare] = useState(false);
  const query = useQuery({ queryKey: ["site-stats"], queryFn: fetchSiteStats, staleTime: 45_000, refetchInterval: 60_000, retry: 1 });
  const data = query.data;
  const view = useMemo(() => {
    if (!data?.ok) return null;
    const daily = correctVisitors(data.daily, data.zones);
    const [start, end] = custom
      ? windowIndexes(daily.map((d) => d.date), custom) ?? ([daily.length, daily.length] as [number, number])
      : lastIndexes(daily.length, days);
    const picked = daily.slice(start, end);
    const breakdown = custom
      ? data.breakdown.filter((b) => b.date >= custom.from && b.date <= custom.to)
      : days == null ? data.breakdown : data.breakdown.slice(-days);
    const allTime = !custom && days == null;
    const prevVisitors = allTime ? null : previousSlice(daily.map((d) => d.visitors), start, end);
    const prevPageViews = allTime ? null : previousSlice(daily.map((d) => d.pageViews), start, end);
    const prevDays = prevVisitors ? daily.slice(start - (end - start), start) : [];
    const rows = smoothToday(picked);
    return {
      ...summarizeTraffic(picked, breakdown, null),
      rows,
      // "Today" is always the newest day, whatever range is picked.
      today: daily[daily.length - 1]?.visitors ?? 0,
      allTime,
      prevVisitors,
      prevTitles: prevDays.map((d) => dayLabel(d.date, true)),
      prevPageViews: prevPageViews ? prevPageViews.reduce((a, b) => a + b, 0) : null,
      avgVisitors: average(rows.map((r) => r.visitors)),
      prevAvgVisitors: prevVisitors ? average(prevVisitors) : null,
    };
  }, [data, days, custom]);

  if (query.isError || !data) return null;
  if (!data.ok || !view) {
    return (
      <PageSection title={t("stats.definitions.visitorsTerm")}>
        <Text style={styles.metricHint}>{t("stats.unavailable.title")}</Text>
      </PageSection>
    );
  }

  const countryTotal = view.countries.reduce((s, [, v]) => s + v, 0);
  const browserTotal = view.browsers.reduce((s, [, v]) => s + v, 0);

  return (
    <>
      <PageSection title={t("stats.definitions.visitorsTerm")}>
        <View style={styles.grid}>
          <Tile label={t("stats.tile.visitorsToday")} value={compact(view.today)} hint={t("stats.tile.soFarToday")} />
          <Tile label={t("stats.tile.pageViews")} value={compact(view.pageViews)} hint={t("stats.tile.inRange")} change={<ChartChange now={view.pageViews} before={view.prevPageViews} format={compact} size={11} />} />
          <Tile label={t("stats.tile.requestsLabel")} value={compact(view.requests)} hint={t("stats.tile.inRange")} />
        </View>
      </PageSection>
      <PageSection title={t("stats.chart.daily")} action={view.allTime ? undefined : <CompareToggle on={compare} onChange={setCompare} disabled={!view.prevVisitors} />}>
        <Text style={styles.metricHint}>{t("stats.chart.dailyHint")}</Text>
        {/* Average per day, never a sum: unique counts overlap. */}
        <ChartChange now={Math.round(view.avgVisitors)} before={view.prevAvgVisitors == null ? null : Math.round(view.prevAvgVisitors)} format={compact} size={11} />
        {view.rows.length < 2 ? (
          <Text style={styles.empty}>{t("stats.chart.empty")}</Text>
        ) : (
          <View style={{ marginTop: 10 }}>
            <TrendChart
              height={150}
              label={t("stats.chart.daily")}
              format={compact}
              parts={[t("stats.chart.visitors")]}
              legend={compare && !!view.prevVisitors}
              points={view.rows.map((r) => ({ tick: dayLabel(r.date), title: dayLabel(r.date, true), values: [r.visitors] }))}
              previous={compare ? view.prevVisitors : null}
              previousTitles={view.prevTitles}
            />
          </View>
        )}
        {!view.allTime && !view.prevVisitors ? <Text style={styles.metricHint}>{t("charts.noPrevious")}</Text> : null}
      </PageSection>
      {view.countries.length > 0 && (
        <PageSection title={t("stats.countries.title")} action={<Text style={styles.metricHint}>{t("stats.countries.window", { days: view.breakdownDays })}</Text>}>
          {view.countries.map(([code, n]) => (
            <ShareRow key={code} label={`${getCountryFlag(code)}  ${code}`} value={n} total={countryTotal} />
          ))}
        </PageSection>
      )}
      {view.browsers.length > 0 && (
        <PageSection title={t("stats.browsers.title")} action={<Text style={styles.metricHint}>{t("stats.browsers.window")}</Text>}>
          {view.browsers.map(([name, n]) => (
            <ShareRow key={name} label={name} value={n} total={browserTotal} />
          ))}
        </PageSection>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", gap: 8 },
  metric: { flex: 1, minWidth: 96, backgroundColor: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderRadius: 10, padding: 12 },
  metricLabel: { color: "#8B8D90", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5 },
  metricValue: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", marginTop: 3 },
  metricHint: { color: "#8B8D90", fontSize: 11, marginTop: 3 },
  chartLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: -2 },
  chartLabel: { color: "#6F7174", fontSize: 10 },
  empty: { color: "#8B8D90", textAlign: "center", paddingVertical: 40 },
  shareRow: { marginBottom: 10 },
  shareTop: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  shareLabel: { color: "#E4E4E7", fontSize: 13, flex: 1 },
  shareValue: { color: "#A1A1AA", fontSize: 12 },
  track: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.08)", overflow: "hidden" },
  fill: { height: 4, borderRadius: 2, backgroundColor: "#F4F4F5" },
});
