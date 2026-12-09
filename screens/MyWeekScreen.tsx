/**
 * MyWeekScreen ("Earnings" in the menu's Money tab)
 * ============
 * "Your week", from Money in the menu: tips, likes and views your posts got
 * over the last 7 days, with a bar chart per day and a line against the week
 * before. Same page as riftn.com/app/week, from /api/post-stats/week.
 *
 * The iPhone build shows counts only: no token amounts (App Store 3.1.1), so
 * Money on iPhone has a page that is not about crypto.
 */
import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection, PageTabs, useKitColors } from "../components/page/PageKit";
import { DeHubLoader } from "../components/DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { useAuthState } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { IS_APP_STORE_BUILD } from "../config/storefront";
import { formatCount } from "../libs/format-count";
import { appLocale } from "../libs/date.util";
import { theme } from "../theme";
import { getMyWeek, type WeekDay, type WeekTotals } from "../services/post-stats.service";
import { useRtlRows, RTL_ALIGN } from "../libs/rtl-rows";

type Metric = "views" | "likes" | "tips";
const METRICS: Metric[] = ["views", "likes", "tips"];
const CHART_HEIGHT = 140;
const SHOW_AMOUNTS = !IS_APP_STORE_BUILD;

const EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Mon" for a `YYYY-MM-DD` day, in the app's language when the phone can. */
function weekday(date: string): string {
  const at = new Date(`${date}T12:00:00Z`);
  try {
    return at.toLocaleDateString(appLocale() || "en", { weekday: "short", timeZone: "UTC" });
  } catch {
    return EN_DAYS[at.getUTCDay()];
  }
}

/** Written out, not built from a template, so the language packs carry them. */
function metricLabel(t: (key: string, opts: { defaultValue: string }) => string, metric: Metric): string {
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

function Change({ now, before, end = false }: { now: number; before: number; end?: boolean }) {
  const { t } = useTranslation();
  let text: string;
  let color = "#A1A1AA";
  if (before <= 0) {
    if (now <= 0) return <Text style={styles.change}> </Text>;
    text = t("myWeek.new", { defaultValue: "New this week" });
  } else {
    const pct = Math.round(((now - before) / before) * 100);
    if (pct === 0) text = t("myWeek.same", { defaultValue: "Same as last week" });
    else if (pct > 0) {
      text = `▲ ${t("myWeek.up", { pct: pct > 999 ? "999+" : pct, defaultValue: "{{pct}}% vs last week" })}`;
      color = "#34D399";
    } else {
      text = `▼ ${t("myWeek.down", { pct: Math.abs(pct), defaultValue: "{{pct}}% vs last week" })}`;
      color = "#F87171";
    }
  }
  return <Text style={[styles.change, { color }, end && RTL_ALIGN]} numberOfLines={1}>{text}</Text>;
}

/* Arabic labels line up on the right of their column by themselves, so the
   number, the tip note and the weekly change follow them there; otherwise
   a number sat under the next column's label. */
function Total({ label, value, sub, now, before }: { label: string; value: string; sub?: string; now: number; before: number }) {
  const end = useRtlRows();
  return (
    <View style={styles.total}>
      <Text style={[styles.totalLabel, end && RTL_ALIGN]} numberOfLines={1}>{label}</Text>
      <Text style={[styles.totalValue, end && RTL_ALIGN]} numberOfLines={1}>{value}</Text>
      {sub ? <Text style={[styles.totalSub, end && RTL_ALIGN]} numberOfLines={1}>{sub}</Text> : null}
      <Change now={now} before={before} end={end} />
    </View>
  );
}

function Chart({ days, metric }: { days: WeekDay[]; metric: Metric }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const max = Math.max(1, ...days.map((d) => d[metric]));
  const label = metricLabel(t, metric);
  return (
    <View style={styles.chart}>
      {days.map((d, i) => {
        const today = i === days.length - 1;
        const value = d[metric];
        const h = value > 0 ? Math.max(4, Math.round((value / max) * CHART_HEIGHT)) : 2;
        const dayName = today ? t("myWeek.today", { defaultValue: "Today" }) : weekday(d.date);
        return (
          <View
            key={d.date}
            style={styles.barCol}
            accessible
            accessibilityLabel={t("myWeek.dayA11y", { day: dayName, count: formatCount(value), metric: label, defaultValue: "{{day}}: {{count}} {{metric}}" })}
          >
            <Text style={styles.barValue} numberOfLines={1}>{value > 0 ? formatCount(value) : ""}</Text>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.bar,
                  { height: h, backgroundColor: today ? c.activeBg : "rgba(255,255,255,0.28)" },
                ]}
              />
            </View>
            <Text style={[styles.barDay, today && styles.barDayToday]} numberOfLines={1}>{dayName}</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function MyWeekScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const [metric, setMetric] = useState<Metric>("views");
  const tz = useMemo(deviceTimeZone, []);

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ["my-week", tz],
    queryFn: () => getMyWeek(tz),
    enabled: !!isSignedIn,
    staleTime: 60_000,
  });

  const totals: WeekTotals | undefined = data?.totals;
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
  } else if (isLoading) {
    body = <View style={styles.center}><DeHubLoader size={56} /></View>;
  } else if (isError || !data) {
    body = (
      <PageEmpty
        icon="stats"
        title={t("myWeek.loadFailed", { defaultValue: "Couldn't load your week" })}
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
        <PageSection>
          <View style={styles.totals}>
            <Total label={t("myWeek.views", { defaultValue: "Views" })} value={formatCount(data.totals.views)} now={data.totals.views} before={data.lastWeek.views} />
            <Total label={t("myWeek.likes", { defaultValue: "Likes" })} value={formatCount(data.totals.likes)} now={data.totals.likes} before={data.lastWeek.likes} />
            <Total label={t("myWeek.tips", { defaultValue: "Tips" })} value={formatCount(data.totals.tips)} sub={tipSub} now={data.totals.tips} before={data.lastWeek.tips} />
          </View>
        </PageSection>
        <PageSection title={t("myWeek.chartTitle", { defaultValue: "Last 7 days" })}>
          <PageTabs
            value={metric}
            onChange={setMetric}
            tabs={METRICS.map((m) => ({ id: m, label: metricLabel(t, m) }))}
            style={{ paddingHorizontal: 0, marginBottom: 12 }}
          />
          <Chart days={data.days} metric={metric} />
        </PageSection>
        {quiet ? (
          <PageEmpty
            title={t("myWeek.emptyTitle", { defaultValue: "Quiet week so far" })}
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
        subtitle={t("myWeek.subtitle", { defaultValue: "Your week" })}
        icon="stats"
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
  total: { flex: 1, minWidth: 0, gap: 2 },
  totalLabel: { color: "#A1A1AA", fontSize: 12, fontWeight: "600" },
  totalValue: { color: "#FFFFFF", fontSize: 24, fontWeight: "700", lineHeight: 30 },
  totalSub: { color: "#D4D4D8", fontSize: 12 },
  change: { color: "#A1A1AA", fontSize: 11.5, fontWeight: "600", marginTop: 2 },
  chart: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  barCol: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  barValue: { color: "#D4D4D8", fontSize: 11, fontWeight: "600", height: 14 },
  barTrack: { height: CHART_HEIGHT, width: "100%", justifyContent: "flex-end", alignItems: "center" },
  bar: { width: "70%", maxWidth: 28, borderRadius: 6 },
  barDay: { color: "#A1A1AA", fontSize: 11.5 },
  barDayToday: { color: "#FFFFFF", fontWeight: "700" },
});
