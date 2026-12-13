import React, { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import Svg, { Line, Polyline } from "react-native-svg";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection, PageTabs } from "../components/page/PageKit";
import FinanceSection from "../components/Stats/FinanceSection";
import TrafficSection from "../components/Stats/TrafficSection";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import Icon from "../components/ui/Icon";
import { ScreenNames } from "../navigation/ScreenNames";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { supabase } from "../services/supabase";
import { formatCount } from "../libs/format-count";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { growthReport } from "../components/Stats/growthReport";

type Range = "7d" | "30d" | "1y" | "all";

interface HistoryDay {
  date: string;
  newUsers: number;
  registered: number;
  recorded?: { daily: number; monthly: number };
  total: number;
}

interface UserStats {
  ok: true;
  fetchedAt: string;
  totals: { total: number; registered: number; legacy: number };
  recorded?: { daily: number; monthly: number };
  active: { daily: number; weekly: number; monthly: number };
  newUsers: { today: number; thisWeek: number; thisMonth: number; thisYear: number; allTime: number };
  history: { since: string | null; days: HistoryDay[] };
}

const RANGE_OPTIONS: { key: Range; labelKey: string; days: number | null }[] = [
  { key: "7d", labelKey: "stats.range7d", days: 7 },
  { key: "30d", labelKey: "stats.range30d", days: 30 },
  { key: "1y", labelKey: "stats.range1y", days: 365 },
  { key: "all", labelKey: "leaderboard.allTime", days: null },
];

const ENDPOINT = "https://api.dehub.io/api/stats/users";

const DAY_MS = 86_400_000;

/** Agents made at /app/agents that log in over MCP. The table is publicly
 *  listable; `last_active_at` moves whenever an agent calls a tool. */
async function fetchAgentStats() {
  const { data, error } = await supabase.from("ai_agents").select("last_active_at").limit(10_000);
  if (error) throw error;
  const now = Date.now();
  const rows = (data ?? []) as { last_active_at: string | null }[];
  const within = (days: number) =>
    rows.filter((r) => r.last_active_at && now - new Date(r.last_active_at).getTime() <= days * DAY_MS).length;
  return { total: rows.length, activeWeek: within(7), activeMonth: within(30) };
}

async function fetchStats(): Promise<UserStats> {
  const response = await fetch(ENDPOINT, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Stats request failed (${response.status})`);
  const body = (await response.json()) as UserStats;
  if (!body || body.ok !== true) throw new Error("Stats response was not recognised");
  return body;
}

function MembersChart({ rows }: { rows: HistoryDay[] }) {
  const { width } = useWindowDimensions();
  // Section inset: 8pt margin + 16pt padding a side on the canvas themes.
  const chartWidth = Math.max(260, width - 48);
  const { t } = useTranslation();
  const chartHeight = 168;
  const sampled = useMemo(() => {
    if (rows.length <= 180) return rows;
    const step = Math.ceil(rows.length / 180);
    const points = rows.filter((_, index) => index % step === 0);
    if (points[points.length - 1] !== rows[rows.length - 1]) points.push(rows[rows.length - 1]);
    return points;
  }, [rows]);

  if (sampled.length < 2) return <Text style={styles.empty}>{t("stats.notEnoughHistory")}</Text>;

  const values = sampled.map((row) => row.total);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const points = sampled
    .map((row, index) => {
      const x = (index / (sampled.length - 1)) * chartWidth;
      const y = chartHeight - 10 - ((row.total - min) / span) * (chartHeight - 20);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <View>
      <Svg width={chartWidth} height={chartHeight} accessibilityLabel={t("stats.chartA11y")}>
        <Line x1="0" y1={chartHeight - 1} x2={chartWidth} y2={chartHeight - 1} stroke="#383A3D" />
        <Polyline points={points} fill="none" stroke="#F4F4F5" strokeWidth={2.5} />
      </Svg>
      <View style={styles.chartLabels}>
        <Text style={styles.chartLabel}>{sampled[0].date}</Text>
        <Text style={styles.chartLabel}>{sampled[sampled.length - 1].date}</Text>
      </View>
    </View>
  );
}

function Metric({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{formatCount(value)}</Text>
      {hint ? <Text style={styles.metricHint}>{hint}</Text> : null}
    </View>
  );
}

function GrowthOverview({ stats }: { stats: UserStats }) {
  const { t } = useTranslation();
  const url = "https://riftn.com/stats";
  return (
    <PageSection title={t("insights.growth")}>
      <Text style={styles.sectionTitle}>{t("insights.mission")}</Text>
      <Text style={styles.caption}>{t("insights.date", { time: stats.fetchedAt })}</Text>
      {growthReport(stats).map(goal => {
        const label = t(`insights.${goal.key}`);
        const hint = t(`insights.${goal.key}Hint`);
        const title = t("insights.goal", { target: goal.target.toLocaleString(), label });
        const maximum = Math.max(1, ...goal.series.map(row => row.value ?? 0));
        return (
          <View key={goal.key} style={styles.goal}>
            <Text style={styles.sectionTitle}>{title}</Text>
            <Text style={styles.caption}>{hint}</Text>
            {goal.value == null ? <Text style={styles.caption}>{t("insights.missing")}</Text> : (
              <>
                <Text style={styles.metricValue}>{goal.value.toLocaleString()}</Text>
                <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel={title}
                  accessibilityValue={{ min: 0, max: goal.target, now: Math.min(goal.target, goal.value) }}>
                  <View style={{ width: `${Math.min(100, goal.percent ?? 0)}%`, height: 6, backgroundColor: "#fff" }} />
                </View>
                <Text style={styles.caption}>{t("insights.status", { percent: goal.percent, remaining: goal.remaining })}</Text>
                {goal.remaining ? <Text style={styles.caption}>{t("insights.next", { next: goal.next })}</Text> : null}
                {goal.delta != null && <Text style={styles.caption}>{t("insights.change", { lag: goal.lag, change: goal.delta })}</Text>}
                {goal.average != null && <Text style={styles.caption}>{t("insights.average", { counted: goal.average.toFixed(1) })}</Text>}
                {goal.first && <Text style={styles.caption}>{t("insights.first", { date: goal.first })}</Text>}
                {goal.series.some(point => point.value != null) && (
                  <>
                    <View style={styles.bars}>
                      {goal.series.map(row => (
                        <View key={row.date} accessible accessibilityLabel={row.date + " · " + (row.value ?? t("insights.missing"))}
                          style={{ flex: 1, backgroundColor: "#ccc", height: row.value == null ? 0 : 1 + 39 * row.value / maximum }} />
                      ))}
                    </View>
                    <Text style={styles.caption}>{t("insights.history", { date: goal.through })}</Text>
                  </>
                )}
                <KitButton label={t("insights.share")} onPress={() => {
                  void Share.share({ message: [title, goal.value + " / " + goal.target, hint, stats.fetchedAt, url].join("\n") }).catch(() => undefined);
                }} />
              </>
            )}
          </View>
        );
      })}
      <KitButton label={t("insights.invite")} onPress={() => {
        void Share.share({ message: t("insights.growth") + " " + url }).catch(() => undefined);
      }} />
    </PageSection>
  );
}

const sections = ["overview", "community", "finance", "traffic", "developers"] as const;

export default function StatsScreen() {
  const [range, setRange] = useState<Range>("all");
  const [section, setSection] = useState<typeof sections[number]>("overview");
  const query = useQuery({
    queryKey: ["public-user-stats"],
    queryFn: fetchStats,
    staleTime: 45_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  const agents = useQuery({
    queryKey: ["public-agent-stats"],
    queryFn: fetchAgentStats,
    staleTime: 45_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  // The KeyboardAvoidingView is the screen root and wraps the ScreenHeader, so
  // only the root SafeAreaView's inset sits above it. Adding the header height
  // would count it twice.
  const keyboardOffset = useKeyboardOffset();
  const option = RANGE_OPTIONS.find((item) => item.key === range)!;
  const rows = useMemo(() => {
    const all = query.data?.history.days ?? [];
    return option.days == null ? all : all.slice(-option.days);
  }, [option.days, query.data]);

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
      <ScreenHeader title={t("insights.title")} subtitle={t("insights.subtitle")} icon="stats"
        tabs={
          <PageTabs
            value={section}
            onChange={setSection}
            tabs={sections.map(id => ({ id, label: t(`insights.${id}`) }))}
            style={{ paddingBottom: 10 }}
          />
        }
      />
      {query.isLoading ? (
        <View style={styles.center}><PageContentSkeleton /></View>
      ) : query.isError || !query.data ? (
        <PageEmpty
          icon="stats"
          title={t("stats.loadFailed")}
          action={<KitButton label={t("common.tryAgain")} onPress={() => query.refetch()} />}
        />
      ) : (
        <ScrollView
          key={section}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<DeHubRefreshControl refreshing={query.isFetching} onRefresh={() => { query.refetch(); agents.refetch(); }} tintColor="#F4F4F5" />}
        >
          {section !== "overview" && section !== "developers" && <PageTabs
            value={range}
            onChange={setRange}
            tabs={RANGE_OPTIONS.map((item) => ({ id: item.key, label: t(item.labelKey) }))}
          />}
          {section === "overview" && <GrowthOverview stats={query.data} />}
          {section === "traffic" && <TrafficSection days={option.days} />}
          {section === "community" && <>

          <PageSection>
            <Metric label={t("communities.membersLabel")} value={query.data.totals.total} hint={t("insights.total", { legacy: query.data.totals.legacy })} />
          </PageSection>
          <PageSection title={t("stats.activeUsers")}>
            <Text style={styles.caption}>{t("insights.estimate")}</Text>
            <View style={styles.grid}>
              <Metric label={t("explorePage.today")} value={query.data.active.daily} />
              <Metric label={t("stats.range7d")} value={query.data.active.weekly} />
              <Metric label={t("stats.range30d")} value={query.data.active.monthly} />
            </View>
          </PageSection>
          <PageSection>
            {/* The heading opens the New members rail on Explore, which is
                otherwise only found by scrolling that tab. Explore is a bottom
                tab, so the route goes through Root; `pop` returns to the Root
                already under this page instead of stacking a second one. */}
            <Pressable
              onPress={() => navigation.navigate(ScreenNames.Root, { screen: ScreenNames.Explore, params: { section: "newMembers" } }, { pop: true })}
              accessibilityRole="link"
              accessibilityLabel={t("stats.community.openNewMembers")}
              hitSlop={8}
              style={({ pressed }) => [styles.sectionLink, pressed && styles.sectionLinkPressed]}
            >
              <Text style={styles.sectionTitle}>{t("stats.newMembers")}</Text>
              <Icon name="ChevronRight" size={14} color="#A1A1AA" />
            </Pressable>
            <View style={styles.grid}>
              <Metric label={t("explorePage.today")} value={query.data.newUsers.today} />
              <Metric label={t("explorePage.thisMonth")} value={query.data.newUsers.thisMonth} />
              <Metric label={t("explorePage.thisYear")} value={query.data.newUsers.thisYear} />
            </View>
          </PageSection>
          </>}
          {section === "developers" && agents.data ? (
            <PageSection title={t("stats.agents.title")}>
              <View style={styles.grid}>
                <Metric label={t("stats.agents.total")} value={agents.data.total} hint={t("stats.agents.totalHint")} />
                <Metric label={t("stats.range7d")} value={agents.data.activeWeek} hint={t("stats.agents.activeHint")} />
                <Metric label={t("stats.range30d")} value={agents.data.activeMonth} hint={t("stats.agents.activeHint")} />
              </View>
            </PageSection>
          ) : null}
          {section === "community" && (
          <PageSection
            title={t("stats.membersOverTime")}
            action={<Text style={styles.cardHint}>{option.days == null ? t("leaderboard.allTime") : t("stats.lastDays", { count: rows.length })}</Text>}
          >
            <MembersChart rows={rows} />
            <Text style={styles.source}>{t("stats.source")}</Text>
          </PageSection>
          )}
          {section === "finance" && <FinanceSection days={option.days} />}
        </ScrollView>
      )}
      <DeHubRefreshMark refreshing={query.isFetching} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  goal: { padding: 16, gap: 8, marginVertical: 10, borderRadius: 14, backgroundColor: "#18181B" },
  caption: { fontSize: 13, color: "#C4C4CA", lineHeight: 19 },
  track: { backgroundColor: "#444", borderRadius: 3, overflow: "hidden" },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 40 },
  root: { flex: 1, backgroundColor: "#010305" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  content: { paddingTop: 4, paddingBottom: TAB_BAR_CONTENT_INSET },
  metric: { flex: 1, minWidth: 96, backgroundColor: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderRadius: 10, padding: 12 },
  metricLabel: { color: "#8B8D90", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5 },
  metricValue: { color: "#FFFFFF", fontSize: 24, fontWeight: "700", marginTop: 3 },
  metricHint: { color: "#8B8D90", fontSize: 11, marginTop: 3 },
  sectionTitle: { color: "#F4F4F5", fontSize: 15, fontWeight: "600" },
  sectionLink: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, marginBottom: 12 },
  sectionLinkPressed: { opacity: 0.6 },
  grid: { flexDirection: "row", gap: 8 },
  cardHint: { color: "#8B8D90", fontSize: 11 },
  chartLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: -2 },
  chartLabel: { color: "#6F7174", fontSize: 10 },
  source: { color: "#8B8D90", fontSize: 11, lineHeight: 16, marginTop: 14 },
  empty: { color: "#8B8D90", textAlign: "center", paddingVertical: 60 },
});
