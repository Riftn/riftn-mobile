/**
 * MyWeekScreen ("Earnings" in the menu's Money tab on iPhone)
 * ============
 * What your posts got over 7, 30 or 90 days against the same days before:
 * views, likes and tips, with the best posts pinned on the graph, what stood
 * out, a month calendar and the top posts. Same page as riftn.com/app/week,
 * from /api/post-stats/activity.
 *
 * The iPhone build shows counts only: no token amounts (App Store 3.1.1), so
 * Money on iPhone has a page that is not about crypto.
 */
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useNavigation, useRoute } from "@react-navigation/native";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection, PageTabs } from "../components/page/PageKit";
import { DeHubLoader } from "../components/DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { useAuthState } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { IS_APP_STORE_BUILD } from "../config/storefront";
import { formatCount } from "../libs/format-count";
import { appLocale } from "../libs/date.util";
import { theme } from "../theme";
import { getMyActivity, type ActivityMetric, type ActivityPost, type MyActivity } from "../services/post-stats.service";
import { TrendChart, changeInk } from "../components/charts/TrendChart";
import { DayRow, EarningsCalendar, StoodOut, TopPosts, UsualKey, chartPins, useSwings, type HighlightDay } from "../components/Earnings/EarningsHighlights";
import { InsightsTab } from "../components/Earnings/InsightsTab";
import { SupportersTab, TippersOverview } from "../components/Earnings/Supporters";
import { changeOf } from "../libs/chart-compare";
import { monthRange } from "../libs/earnings-insights";
import { ScreenNames } from "../navigation/ScreenNames";
import { useRtlRows, RTL_ALIGN } from "../libs/rtl-rows";

type Span = "7" | "30" | "90";
const METRICS: ActivityMetric[] = ["views", "likes", "tips"];
const SHOW_AMOUNTS = !IS_APP_STORE_BUILD;

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function lastDays(n: number): { from: string; to: string } {
  const from = new Date();
  from.setDate(from.getDate() - (n - 1));
  return { from: localDay(from), to: localDay(new Date()) };
}

function shortDay(day: string, long = false): string {
  try {
    return new Date(`${day}T12:00:00Z`).toLocaleDateString(appLocale() || "en", { ...(long ? { weekday: "short" as const } : {}), day: "numeric", month: "short", timeZone: "UTC" });
  } catch {
    return day;
  }
}

/** Written out, not built from a template, so the language packs carry them. */
function metricLabel(t: (key: string, opts: { defaultValue: string }) => string, metric: ActivityMetric): string {
  if (metric === "likes") return t("myWeek.likes", { defaultValue: "Likes" });
  if (metric === "tips") return t("myWeek.tips", { defaultValue: "Tips" });
  return t("myWeek.views", { defaultValue: "Views" });
}

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Money keeps exact numbers: up to 2 decimals, never shortened. */
function exactAmount(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  try {
    return rounded.toLocaleString(appLocale() || "en", { maximumFractionDigits: 2 });
  } catch {
    return String(rounded);
  }
}

/** "▲ 12%", or New when there was nothing before. */
function Change({ now, before }: { now: number; before: number }) {
  const { t } = useTranslation();
  const end = useRtlRows();
  const c = changeOf(now, before);
  const pct = Math.round(c?.pct ?? 0);
  let text = " ";
  let color = "#A1A1AA";
  if (c && c.pct == null) text = now > 0 ? t("earnings.newThisPeriod") : " ";
  else if (c && !pct) text = t("earnings.same");
  else if (c) {
    text = `${pct > 0 ? "▲" : "▼"} ${Math.abs(pct) > 999 ? "999+" : Math.abs(pct)}%`;
    color = changeInk(pct > 0);
  }
  return <Text style={[styles.change, { color }, end && RTL_ALIGN]} numberOfLines={1}>{text}</Text>;
}

/** One number that is also the tab for it. */
function Total({ label, value, sub, now, before, active, onPress }: {
  label: string; value: string; sub?: string; now: number; before: number; active: boolean; onPress: () => void;
}) {
  const end = useRtlRows();
  const faded = !active && { opacity: 0.7 };
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: active }} style={styles.total}>
      <View style={{ gap: 2, flex: 1 }}>
        <Text style={[styles.totalLabel, faded, end && RTL_ALIGN]} numberOfLines={1}>{label}</Text>
        <Text style={[styles.totalValue, faded, end && RTL_ALIGN]} numberOfLines={1}>{value}</Text>
        <Change now={now} before={before} />
        {sub ? <Text style={[styles.totalSub, faded, end && RTL_ALIGN]} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <View style={[styles.underline, !active && { opacity: 0 }]} />
    </Pressable>
  );
}

function highlightDays(data: MyActivity, metric: ActivityMetric): HighlightDay[] {
  const posts = new Map(data.posts.map((p) => [p.tokenId, p]));
  return data.days.map((d) => ({ date: d.date, value: d[metric], post: posts.get(d.top[metric] ?? 0) ?? null }));
}

/** "Likes: 12 · Tips: 3": what else the post got, next to the number being read. */
function otherCounts(t: TFunction, p: ActivityPost, metric: ActivityMetric): string {
  return METRICS.filter((m) => m !== metric && p[m] > 0).map((m) => `${metricLabel(t, m)}: ${formatCount(p[m])}`).join(" · ");
}

function useActivity(range: { from: string; to: string }, tz: string, enabled = true) {
  return useQuery({
    queryKey: ["my-activity", range, tz],
    queryFn: () => getMyActivity(range, tz),
    enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

function ActivityDay({ day, metric, tz }: { day: string; metric: ActivityMetric; tz: string }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { data, isLoading, refetch } = useActivity({ from: day, to: day }, tz);
  if (isLoading) return <View style={styles.dayLoading}><DeHubLoader size={32} /></View>;
  if (!data) return <KitButton variant="quiet" label={t("common.retry", { defaultValue: "Retry" })} onPress={() => void refetch()} />;
  return (
    <>
      {data.posts.filter((p) => p[metric] > 0).sort((a, b) => b[metric] - a[metric]).slice(0, 5).map((p) => (
        <DayRow
          key={p.tokenId}
          post={p}
          title={p.name || t("fractions.postNumber", { id: p.tokenId })}
          sub={otherCounts(t, p, metric)}
          value={formatCount(p[metric])}
          onPress={() => navigation.navigate(ScreenNames.FeedDetail, { postId: String(p.tokenId) })}
        />
      ))}
    </>
  );
}

function Calendar({ metric, tz }: { metric: ActivityMetric; tz: string }) {
  const today = localDay(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const { data, isLoading, isError, refetch } = useActivity(monthRange(month, today), tz);
  return (
    <EarningsCalendar
      month={month}
      onMonth={setMonth}
      today={today}
      days={data ? highlightDays(data, metric) : undefined}
      loading={isLoading}
      failed={isError}
      onRetry={() => void refetch()}
      format={formatCount}
      formatCell={formatCount}
      renderDay={(d) => <ActivityDay day={d.date} metric={metric} tz={tz} />}
    />
  );
}

export default function MyWeekScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const [metric, setMetric] = useState<ActivityMetric>("views");
  // On iPhone this screen is the menu's Earnings, so Supporters and Insights sit here too.
  const route = useRoute<any>();
  const [tab, setTab] = useState<"overview" | "supporters" | "insights">(IS_APP_STORE_BUILD ? route.params?.initialTab ?? "overview" : "overview");
  const [span, setSpan] = useState<Span>("30");
  const navigation = useNavigation<any>();
  const tz = useMemo(deviceTimeZone, []);

  const range = useMemo(() => lastDays(Number(span)), [span]);
  const { data, isLoading, refetch, isRefetching } = useActivity(range, tz, !!isSignedIn);

  const totals = data?.totals;
  const days = data ? highlightDays(data, metric) : [];
  const { marks, usual } = useSwings(days);
  const quiet = !!totals && totals.views + totals.likes + totals.tips === 0;
  const tipSub = SHOW_AMOUNTS && totals && totals.tipAmount > 0
    ? t("myWeek.tipAmount", { amount: exactAmount(totals.tipAmount), defaultValue: "{{amount}} tokens" })
    : undefined;

  let body: React.ReactNode;
  if (!isSignedIn) {
    body = (
      <PageEmpty
        icon="stats"
        title={t("myWeek.signIn", { defaultValue: "Sign in to see your week" })}
        action={<KitButton label={t("myWeek.signInAction", { defaultValue: "Sign in" })} onPress={() => openSignIn()} />}
      />
    );
  } else if (tab === "supporters") {
    body = <SupportersTab />;
  } else if (tab === "insights") {
    body = <InsightsTab tz={tz} />;
  } else if (isLoading) {
    body = <View style={styles.center}><DeHubLoader size={56} /></View>;
  } else if (!data) {
    body = (
      <PageEmpty
        icon="stats"
        title={t("earningsView.numbersFailed", { defaultValue: "Couldn't load your numbers" })}
        action={<KitButton label={t("common.retry", { defaultValue: "Retry" })} onPress={() => refetch()} />}
      />
    );
  } else {
    body = (
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 4 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={theme.colors.accent} />}
      >
        <PageTabs
          size="sm"
          value={span}
          onChange={setSpan}
          tabs={[
            { id: "7" as const, label: t("earnings.last7", { defaultValue: "7 days" }) },
            { id: "30" as const, label: t("earnings.last30", { defaultValue: "30 days" }) },
            { id: "90" as const, label: t("earnings.last90", { defaultValue: "90 days" }) },
          ]}
          style={{ paddingHorizontal: 16, marginBottom: 8 }}
        />
        <PageSection>
          <View style={styles.totals}>
            {METRICS.map((m) => (
              <Total
                key={m}
                label={metricLabel(t, m)}
                value={formatCount(data.totals[m])}
                sub={m === "tips" ? tipSub : undefined}
                now={data.totals[m]}
                before={data.previous[m]}
                active={metric === m}
                onPress={() => setMetric(m)}
              />
            ))}
          </View>
          {data.totals[metric] > 0 ? (
            <View style={{ marginTop: 12 }}>
              <TrendChart
                height={190}
                label={metricLabel(t, metric)}
                parts={[metricLabel(t, metric)]}
                points={days.map((d) => ({ tick: shortDay(d.date), title: shortDay(d.date, true), values: [d.value] }))}
                previous={data.previous[metric] > 0 ? data.previousDays.map((d) => d[metric]) : null}
                previousTitles={data.previousDays.map((d) => shortDay(d.date, true))}
                pins={chartPins(days)}
                marks={marks}
                usual={usual}
              />
              {usual ? <UsualKey /> : null}
            </View>
          ) : null}
        </PageSection>
        {IS_APP_STORE_BUILD ? <TippersOverview onAll={() => setTab("supporters")} /> : null}
        <StoodOut days={days} hours={metric === "views" ? data.viewHours : null} hoursOf="watch" format={formatCount} />
        <Calendar metric={metric} tz={tz} />
        <TopPosts
          title={t("earningsView.topPosts", { defaultValue: "Your top posts" })}
          posts={[...data.posts].sort((a, b) => b[metric] - a[metric]).map((p) => ({
            ...p, value: p[metric], onPress: () => navigation.navigate(ScreenNames.PostInfo, { tokenId: String(p.tokenId) }),
          }))}
          format={formatCount}
        />
        {quiet ? (
          <PageEmpty
            title={t("earningsView.quiet", { defaultValue: "Quiet so far" })}
            body={t("myWeek.emptyBody", { defaultValue: "Post something and your views, likes and tips show up here." })}
          />
        ) : null}
      </ScrollView>
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("myWeek.title", { defaultValue: "Earnings" })}
        subtitle={t("earningsView.activity", { defaultValue: "Views, likes and tips" })}
        icon="stats"
        tabs={isSignedIn && IS_APP_STORE_BUILD ? (
          <PageTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "overview" as const, label: t("earnings.tabOverview", { defaultValue: "Overview" }) },
              { id: "supporters" as const, label: t("supporters.tab", { defaultValue: "Supporters" }) },
              { id: "insights" as const, label: t("earningsInsights.tab", { defaultValue: "Insights" }) },
            ]}
          />
        ) : undefined}
      />
      {body}
      <DeHubRefreshMark refreshing={isRefetching} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 64 },
  totals: { flexDirection: "row", gap: 12 },
  total: { flex: 1, minWidth: 0 },
  underline: { height: 2, marginTop: 8, backgroundColor: "#FFFFFF" },
  dayLoading: { alignItems: "center", paddingVertical: 12 },
  totalLabel: { color: "#A1A1AA", fontSize: 12, fontWeight: "600" },
  totalValue: { color: "#FFFFFF", fontSize: 24, fontWeight: "700", lineHeight: 30 },
  totalSub: { color: "#D4D4D8", fontSize: 12 },
  change: { color: "#A1A1AA", fontSize: 11.5, fontWeight: "600", marginTop: 2 },
});
