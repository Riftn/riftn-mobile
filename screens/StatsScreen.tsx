import React, { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection, PageTabs, ThemeIcon } from "../components/page/PageKit";
import DeveloperSection from "../components/Stats/DeveloperSection";
import FinanceSection from "../components/Stats/FinanceSection";
import TrafficSection from "../components/Stats/TrafficSection";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import Icon from "../components/ui/Icon";
import { ScreenNames } from "../navigation/ScreenNames";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { supabase } from "../services/supabase";
import { formatCount } from "../libs/format-count";
import { appLocale } from "../libs/date.util";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { DayStepper } from "../components/Post/stats/ReachSources";
import { TrendChart } from "../components/charts/TrendChart";
import { shiftDay, type DayWindow } from "../libs/chart-compare";
import { MissionCountdown, MissionFill } from "../components/Stats/MissionMotion";
import { missionBoard, type Mission, type MissionKey } from "../components/Stats/growthReport";
import { useAppTheme } from "../context/ThemeContext";
import { glowLine } from "../components/ui/glow";

type Range = "7d" | "30d" | "1y" | "all" | "custom";

interface HistoryDay {
  date: string;
  newUsers: number;
  registered: number;
  recorded?: { daily: number; monthly: number };
  total: number;
  /** The platform's active counts for that day; null before they were recorded. */
  activeDaily?: number | null;
  activeMonthly?: number | null;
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

const RANGE_OPTIONS: { key: Exclude<Range, "custom">; labelKey: string; days: number | null }[] = [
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

function membersDay(date: string, long = false): string {
  try {
    return new Date(`${date}T12:00:00Z`).toLocaleDateString(appLocale() || "en", long
      ? { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
      : { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
  } catch {
    return date;
  }
}

function MembersChart({ rows }: { rows: HistoryDay[] }) {
  const { t } = useTranslation();
  // Years of days would be thousands of points; one in every few still draws the curve.
  const sampled = useMemo(() => {
    if (rows.length <= 180) return rows;
    const step = Math.ceil(rows.length / 180);
    const points = rows.filter((_, index) => index % step === 0);
    if (points[points.length - 1] !== rows[rows.length - 1]) points.push(rows[rows.length - 1]);
    return points;
  }, [rows]);

  if (sampled.length < 2) return <Text style={styles.empty}>{t("stats.notEnoughHistory")}</Text>;

  return (
    <TrendChart
      height={168}
      fitMin
      label={t("stats.chartA11y")}
      format={formatCount}
      parts={[t("communities.membersLabel")]}
      legend={false}
      points={sampled.map((row) => ({ tick: membersDay(row.date), title: membersDay(row.date, true), values: [row.total] }))}
    />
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

/** A date from the history ("2026-11-03") or a month ("2026-11"), in the reader's language. */
function useMissionDate() {
  const { i18n } = useTranslation();
  return (iso: string, month: boolean) => {
    const when = new Date((month ? iso + "-01" : iso) + "T00:00:00Z");
    const options: Intl.DateTimeFormatOptions = month
      ? { month: "long", year: "numeric", timeZone: "UTC" }
      : { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" };
    try {
      return when.toLocaleDateString(i18n.language || "en", options);
    } catch {
      return when.toLocaleDateString("en", options);
    }
  };
}

const MISSION_LABELS: Record<MissionKey, string> = {
  activeDaily: "insights.activeDaily",
  registered: "insights.registered",
  activeMonthly: "insights.activeMonthly",
  agents: "insights.agents",
};
const MISSION_PERIODS: Record<MissionKey, string> = {
  activeDaily: "insights.dailyPeriod",
  registered: "insights.allMembers",
  activeMonthly: "insights.monthlyPeriod",
  agents: "insights.agentsHint",
};

const MISSION_ICONS: Record<MissionKey, string> = {
  activeDaily: "stats",
  registered: "subscriptions",
  activeMonthly: "communities",
  agents: "assistant",
};

/**
 * One open mission as its own raised card: theme icon tile, title, the
 * percent, and the bar to the next rung. The whole ladder sits under it.
 * The figures always show their real value; only the bar moves.
 */
function MissionCard({ mission, order }: { mission: Mission; order: number }) {
  const { t } = useTranslation();
  const { colors, accent, isLight } = useAppTheme();
  const formatDate = useMissionDate();
  const ink = { color: colors.foreground };
  const muted = { color: colors.mutedForeground };
  const title = t("insights.goal", { target: formatCount(mission.target), label: t(MISSION_LABELS[mission.key]) });
  const accentColor = `rgb(${accent[0]},${accent[1]},${accent[2]})`;
  const percent = Math.min(100, mission.percent ?? 0);
  const complete = mission.done || (mission.value != null && mission.value >= mission.target);
  return (
    <PageSection>
      <View style={[styles.missionCard, {
        backgroundColor: isLight ? "hsla(240,8%,7%,0.04)" : "hsla(0,0%,100%,0.06)",
        borderColor: complete ? `rgba(${accent[0]},${accent[1]},${accent[2]},0.45)` : colors.border,
      }]}>
        <View style={styles.missionHead}>
          <View style={[styles.missionTile, { backgroundColor: isLight ? "hsla(240,8%,7%,0.06)" : "hsla(0,0%,100%,0.08)" }]}>
            <ThemeIcon icon={MISSION_ICONS[mission.key]} size={28} />
          </View>
          <View style={styles.missionText}>
            <Text style={[styles.missionTitle, ink]}>{title}</Text>
            <Text style={[styles.missionSub, muted]}>
              {t(MISSION_PERIODS[mission.key]) + " · " + (mission.done ? t("insights.allDone") : t("insights.stage", { n: mission.stage, total: mission.steps.length }))}
            </Text>
          </View>
          {mission.value != null ? (
            <Text style={[styles.missionPercent, { color: isLight ? colors.foreground : accentColor }]}>{percent}%</Text>
          ) : null}
        </View>
        {mission.value == null ? <Text style={[styles.caption, muted, styles.gapTop]}>{t("insights.missing")}</Text> : (
          <>
            <View style={[styles.track, styles.missionTrack, { backgroundColor: isLight ? colors.muted : `rgba(${accent[0]},${accent[1]},${accent[2]},0.16)` }]}
              accessibilityRole="progressbar" accessibilityLabel={title}
              accessibilityValue={{ min: 0, max: mission.target, now: Math.min(mission.target, mission.value) }}>
              <MissionFill percent={percent} order={order}
                style={[styles.fill, styles.missionFill, isLight ? { backgroundColor: colors.foreground } : glowLine(accentColor, 8)]} />
            </View>
            <View style={styles.missionFoot}>
              <Text style={[styles.barCount, ink, { flex: 1 }]}>
                {mission.remaining ? t("insights.toGo", { remaining: formatCount(mission.remaining) }) : t("insights.targetMet")}
              </Text>
              <Text style={[styles.barPercent, ink]}>{formatCount(mission.value)} / {formatCount(mission.target)}</Text>
            </View>
            {!mission.done ? <MissionCountdown mission={mission.key} /> : null}
          </>
        )}
      </View>
      {mission.best ? (
        <Text style={[styles.metricHint, muted]}>
          {t("insights.best", { value: formatCount(mission.best.value), date: formatDate(mission.best.date, false) })}
        </Text>
      ) : null}
      <View style={styles.ladder}>
        {mission.steps.map((step, index) => {
          const open = !mission.done && index === mission.stage - 1;
          return (
            <View key={step.target}
              accessible
              accessibilityLabel={formatCount(step.target) + (step.reached ? " · " + t("insights.reached") : "")}
              style={[
                styles.rung,
                step.reached
                  ? { backgroundColor: colors.muted, borderColor: "transparent" }
                  : { borderColor: open ? colors.foreground : colors.border },
              ]}>
              {step.reached ? <Icon name="Check" size={12} color={colors.foreground} /> : null}
              <Text style={[styles.rungLabel, step.reached || open ? ink : muted, open && styles.rungOpen]}>{formatCount(step.target)}</Text>
            </View>
          );
        })}
      </View>
    </PageSection>
  );
}

/**
 * The Overview tab: community missions and nothing else. Each track opens its
 * next mission as soon as one is reached, and every rung already reached is
 * listed with the day the history shows it happening.
 */
function GrowthOverview({ stats, agents }: { stats: UserStats; agents?: { activeMonth: number } | null }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const formatDate = useMissionDate();
  const ink = { color: colors.foreground };
  const muted = { color: colors.mutedForeground };
  const url = "https://riftn.com/stats";
  const { missions, finished } = missionBoard(stats, agents);
  const when = new Date(stats.fetchedAt);
  const time = Number.isNaN(when.getTime()) ? stats.fetchedAt
    : when.toLocaleString(appLocale(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const share = () => {
    const lines = missions
      .filter(mission => mission.value != null)
      .map(mission => t(MISSION_LABELS[mission.key]) + " " + formatCount(mission.value) + " / " + formatCount(mission.target));
    void Share.share({ message: ["RIFTN · " + t("insights.boardTitle"), ...lines, url].join("\n") }).catch(() => undefined);
  };
  return (
    <>
      <PageSection title={t("insights.boardTitle")}>
        <Text style={[styles.caption, muted]}>{t("insights.boardIntro")}</Text>
        <View style={[styles.actions, styles.gapTop]}>
          <KitButton variant="quiet" label={t("insights.share")} onPress={share} />
          <KitButton label={t("insights.invite")} onPress={() => {
            void Share.share({ message: t("insights.growth") + " " + url }).catch(() => undefined);
          }} />
        </View>
      </PageSection>
      {missions.map((mission, order) => <MissionCard key={mission.key} mission={mission} order={order} />)}
      <PageSection title={t("insights.finishedTitle")}>
        <Text style={[styles.caption, muted]}>{t("insights.finishedNote")}</Text>
        {finished.length === 0 ? <Text style={[styles.caption, muted, styles.gapTop]}>{t("insights.finishedEmpty")}</Text> : finished.map((item, index) => (
          <View key={item.key + item.target} style={[styles.finishedRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
            <Icon name="Check" size={16} color={colors.mutedForeground} />
            <Text style={[styles.finishedLabel, ink]}>{t("insights.finishedItem", { target: formatCount(item.target), label: t(MISSION_LABELS[item.key]) })}</Text>
            <Text style={[styles.cardHint, muted]}>
              {item.date == null ? t("insights.dateUnknown") : item.month ? t("insights.firstSeen", { month: formatDate(item.date, true) }) : formatDate(item.date, false)}
            </Text>
          </View>
        ))}
      </PageSection>
      <Text style={[styles.source, styles.note, muted]}>{t("insights.moreMissions")}</Text>
      <Text style={[styles.source, styles.note, muted]}>{t("insights.date", { time })}</Text>
    </>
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
  const today = new Date().toISOString().slice(0, 10);
  const [custom, setCustom] = useState<DayWindow>(() => ({ from: shiftDay(today, -29), to: today }));
  // Custom follows the sections kept per day; Finance reads fixed windows, so
  // there it stays the last 30 days.
  const customOk = section === "traffic" || section === "community";
  const shownRange: Range = range === "custom" && !customOk ? "30d" : range;
  const option = shownRange === "custom" ? null : RANGE_OPTIONS.find((item) => item.key === shownRange)!;
  const optionDays = option ? option.days : null;
  const rows = useMemo(() => {
    const all = query.data?.history.days ?? [];
    if (shownRange === "custom") return all.filter((d) => d.date >= custom.from && d.date <= custom.to);
    return optionDays == null ? all : all.slice(-optionDays);
  }, [optionDays, shownRange, custom, query.data]);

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
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          key={section}
          refreshControl={<DeHubRefreshControl refreshing={query.isFetching} onRefresh={() => { query.refetch(); agents.refetch(); }} tintColor="#F4F4F5" />}
        >
          {section !== "overview" && section !== "developers" && <PageTabs<Range>
            value={shownRange}
            onChange={setRange}
            tabs={[
              ...RANGE_OPTIONS.map((item) => ({ id: item.key as Range, label: t(item.labelKey) })),
              ...(customOk ? [{ id: "custom" as Range, label: t("earnings.custom") }] : []),
            ]}
          />}
          {customOk && shownRange === "custom" ? (
            <View style={styles.customRow}>
              <DayStepper label={t("earnings.from")} value={custom.from} min="2023-01-01" max={custom.to} onChange={(from) => setCustom((c) => ({ ...c, from }))} />
              <DayStepper label={t("earnings.to")} value={custom.to} min={custom.from} max={today} onChange={(to) => setCustom((c) => ({ ...c, to }))} />
            </View>
          ) : null}
          {section === "overview" && <GrowthOverview stats={query.data} agents={agents.data} />}
          {section === "traffic" && <TrafficSection days={optionDays} custom={shownRange === "custom" ? custom : null} />}
          {section === "community" && <>

          <PageSection>
            <Metric label={t("communities.membersLabel")} value={query.data.totals.total} />
          </PageSection>
          <PageSection title={t("stats.activeUsers")}>
            <Text style={styles.caption}>{t("insights.estimate")}</Text>
            <View style={[styles.grid, styles.gapTop]}>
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
          {section === "developers" ? (
            <DeveloperSection>
              {agents.data ? (
                <PageSection title={t("stats.agents.title")}>
                  <View style={styles.grid}>
                    <Metric label={t("stats.agents.total")} value={agents.data.total} hint={t("stats.agents.totalHint")} />
                    <Metric label={t("stats.range7d")} value={agents.data.activeWeek} hint={t("stats.agents.activeHint")} />
                    <Metric label={t("stats.range30d")} value={agents.data.activeMonth} hint={t("stats.agents.activeHint")} />
                  </View>
                </PageSection>
              ) : null}
            </DeveloperSection>
          ) : null}
          {section === "community" && (
          <PageSection
            title={t("stats.membersOverTime")}
            action={<Text style={styles.cardHint}>{shownRange === "custom" ? t("postStats.rangeTitleCustom", { from: membersDay(custom.from), to: membersDay(custom.to) }) : optionDays == null ? t("leaderboard.allTime") : t("stats.lastDays", { count: rows.length })}</Text>}
          >
            <MembersChart rows={rows} />
            <Text style={styles.source}>{t("stats.source")}</Text>
          </PageSection>
          )}
          {section === "finance" && <FinanceSection days={optionDays} />}
        </ScrollView>
      )}
      <DeHubRefreshMark refreshing={query.isFetching} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 13, color: "#C4C4CA", lineHeight: 19 },
  gapTop: { marginTop: 8 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
  track: { flex: 1, minWidth: 0, height: 6, borderRadius: 3 },
  barPercent: { fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  barCount: { fontSize: 12, fontVariant: ["tabular-nums"] },
  fill: { height: 6, borderRadius: 3 },
  ladder: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  missionCard: { borderRadius: 16, borderWidth: 1, padding: 12 },
  missionHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  missionTile: { width: 48, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  missionText: { flex: 1, minWidth: 0 },
  missionTitle: { fontSize: 15, fontWeight: "600", lineHeight: 20 },
  missionSub: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  missionPercent: { fontSize: 20, fontWeight: "600", fontVariant: ["tabular-nums"], flexShrink: 0 },
  missionTrack: { flex: 0, height: 8, borderRadius: 4, marginTop: 12 },
  missionFill: { height: 8, borderRadius: 4 },
  missionFoot: { flexDirection: "row", alignItems: "baseline", gap: 12, marginTop: 8 },
  rung: { flexDirection: "row", alignItems: "center", gap: 4, height: 28, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1 },
  rungLabel: { fontSize: 12, fontVariant: ["tabular-nums"] },
  rungOpen: { fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  finishedRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  finishedLabel: { flex: 1, fontSize: 13 },
  note: { marginHorizontal: 16, marginTop: 4 },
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
  customRow: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 8 },
});
