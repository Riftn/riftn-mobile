import { tokenLabel } from '../libs/token-label';
/**
 * CommandCentreScreen
 * ===================
 * What is left of the retired Command page: engagement, recent activity,
 * subscriptions and stats, shown on Earnings and on the Wallet.
 *
 *   - getMyAnalytics   the same endpoint web's EngagementChart uses
 *   - subscription.service / dpay.service for subs and the DHB ledger
 *
 * See hooks/useCommandCentre.ts for the one deliberate data difference (no
 * on-chain transfer index on mobile).
 */
import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import Svg, { Polyline, Line as SvgLine, Text as SvgText } from "react-native-svg";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import Icon from "../components/ui/Icon";
import { PageSection, PageTabs } from "../components/page/PageKit";
import LoadErrorState from "../components/ui/LoadErrorState";
import { formatCompactNumber } from "../libs";
import { useUser } from "../context/AuthContext";
import { getMyAnalytics, type AnalyticsResponse } from "../services/nft.service";
import { ScreenNames } from "../navigation/ScreenNames";
import { DhbCoin } from "../components/common/DhbCoin";
import { useRecentActivity, useSubscriptionsSummary, type ActivityItem } from "../hooks/useCommandCentre";
import PageContentSkeleton from "../components/common/PageContentSkeleton";

type EngRange = "7d" | "30d" | "90d";
const ENG_RANGES: EngRange[] = ["7d", "30d", "90d"];

const fmt = (n: number) => formatCompactNumber(Math.round(n));

function timeAgo(iso: string, t: TFunction): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t("commandCentre.time.justNow");
  const m = Math.floor(s / 60);
  if (m < 60) return t("commandCentre.time.minutes", { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("commandCentre.time.hours", { count: h });
  const d = Math.floor(h / 24);
  if (d < 30) return t("commandCentre.time.days", { count: d });
  return t("commandCentre.time.months", { count: Math.floor(d / 30) });
}

/** One Overview block: the kit's section (a card on canvas themes, full width
 *  between hairlines on System and minimal). */
const Card: React.FC<{ children: React.ReactNode; style?: any; title?: string; action?: React.ReactNode }> = ({
  children,
  style,
  title,
  action,
}) => (
  <PageSection title={title} action={action} style={style}>
    {children}
  </PageSection>
);

// ── Engagement line chart ───────────────────────────────────────────────────

function buildPoints(data: number[], w: number, h: number, pad: number) {
  if (!data.length) return "";
  const max = Math.max(...data, 1);
  return data
    .map((v, i) => {
      const x = pad + (i / Math.max(data.length - 1, 1)) * (w - pad * 2);
      const y = pad + (1 - v / max) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

const EngagementChart: React.FC<{ data?: AnalyticsResponse }> = ({ data }) => {
  const { t } = useTranslation();
  const W = 320;
  const H = 130;
  const PAD = 10;

  const merged = useMemo(() => {
    if (!data) return [] as { date: string; likes: number; followers: number }[];
    const map = new Map<string, { date: string; likes: number; followers: number }>();
    (data.likesOverTime ?? []).forEach(({ date, count }) =>
      map.set(date, { date, likes: count, followers: 0 }),
    );
    (data.followersOverTime ?? []).forEach(({ date, count }) => {
      const e = map.get(date);
      if (e) e.followers = count;
      else map.set(date, { date, likes: 0, followers: count });
    });
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [data]);

  if (merged.length === 0) {
    return (
      <View style={styles.chartEmpty}>
        <Text style={styles.dim}>{t("commandCentre.noDataInPeriod")}</Text>
      </View>
    );
  }

  const labels = merged.map((m) => m.date);
  const likesPts = buildPoints(merged.map((m) => m.likes), W, H, PAD);
  const followersPts = buildPoints(merged.map((m) => m.followers), W, H, PAD);
  const ticks =
    labels.length <= 7
      ? labels.map((_, i) => i)
      : [0, Math.floor(labels.length / 3), Math.floor((2 * labels.length) / 3), labels.length - 1];

  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <SvgLine x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="#3f3f46" strokeWidth="1" />
      {ticks.map((idx) => {
        const x = PAD + (idx / Math.max(labels.length - 1, 1)) * (W - PAD * 2);
        const p = (labels[idx] ?? "").split("-");
        const short = p.length === 3 ? `${parseInt(p[1])}/${parseInt(p[2])}` : labels[idx];
        return (
          <SvgText key={idx} x={x} y={H - 1} fontSize={12} fill="#A1A1AA" textAnchor="middle">
            {short}
          </SvgText>
        );
      })}
      {!!likesPts && (
        <Polyline points={likesPts} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2" strokeLinejoin="round" />
      )}
      {!!followersPts && (
        <Polyline points={followersPts} fill="none" stroke="#F4F4F5" strokeWidth="2" strokeLinejoin="round" />
      )}
    </Svg>
  );
};

// ── Activity row ────────────────────────────────────────────────────────────

const ACTIVITY_META: Record<string, { icon: any; labelKey: string }> = {
  "tip-in": { icon: "ArrowDownLeft", labelKey: "tipReceived" },
  "tip-out": { icon: "ArrowUpRight", labelKey: "tipSent" },
  "ppv-in": { icon: "ArrowDownLeft", labelKey: "ppvSale" },
  "ppv-out": { icon: "ArrowUpRight", labelKey: "ppvPurchase" },
  dpay: { icon: "CreditCard", labelKey: "dhbPurchase" },
};

const ActivityRow: React.FC<{ item: ActivityItem }> = ({ item }) => {
  const { t } = useTranslation();
  const meta = ACTIVITY_META[item.kind];
  const positive = item.amount >= 0;
  return (
    <View style={styles.activityRow}>
      <View style={styles.activityIcon}>
        <Icon name={meta?.icon ?? "Circle"} size={14} color={positive ? "#F4F4F5" : "#8B8D90"} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.activityLabel}>
          {meta ? t(`commandCentre.activity.${meta.labelKey}`) : item.kind}
        </Text>
        <Text style={styles.activityTime}>{timeAgo(item.createdAt, t)}</Text>
      </View>
      <Text style={[styles.activityAmount, { color: positive ? "#F4F4F5" : "#8B8D90" }]}>
        {positive ? "+" : ""}
        {fmt(item.amount)} {tokenLabel(item.currency)}
      </Text>
    </View>
  );
};

// ── Screen ──────────────────────────────────────────────────────────────────

export type CommandPart = "engagement" | "stats" | "activity" | "subscriptions";

/**
 * Cards from the old Command screen, now shown on Earnings > Audience
 * (engagement, stats) and on the Wallet (activity, subscriptions), so
 * nothing it showed was lost when it was retired.
 */
export function CommandSections({ parts }: { parts: CommandPart[] }) {
  const { t } = useTranslation();
  const user = useUser() as any;
  const wallet: string | null = user?.walletAddress || user?.address || null;
  const [engRange, setEngRange] = useState<EngRange>("30d");
  const want = (p: CommandPart) => parts.includes(p);

  const activity = useRecentActivity();
  const subs = useSubscriptionsSummary();
  const analytics = useQuery({
    queryKey: ["cc-analytics", wallet, engRange],
    queryFn: () => getMyAnalytics(engRange),
    enabled: !!wallet && want("engagement"),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const activityError = activity.isError && !activity.data;

  // Someone who pays for nothing and sells nothing sees no card at all.
  const subsRows: { label: string; value: React.ReactNode }[] = [];
  if (subs.activeCount > 0) subsRows.push({ label: t("commandCentre.active"), value: <Text style={styles.subsValue}>{fmt(subs.activeCount)}</Text> });
  if (subs.monthlySpend >= 1) {
    subsRows.push({
      label: t("commandCentre.estMonthlySpend"),
      value: <Text style={styles.subsValue}>{Math.round(subs.monthlySpend).toLocaleString()} <DhbCoin size={14} /></Text>, // exact-number
    });
  }
  if (subs.planCount > 0) subsRows.push({ label: t("commandCentre.plansLabel"), value: <Text style={styles.subsValue}>{fmt(subs.planCount)}</Text> });

  const stats = [
    { label: t("commandCentre.followers"), value: fmt(user?.followers ?? 0) },
    { label: t("commandCentre.following"), value: fmt(user?.followings ?? 0) },
    { label: t("commandCentre.tipsIn"), value: fmt(user?.receivedTips ?? 0) },
    { label: t("commandCentre.tipsOut"), value: fmt(user?.sentTips ?? 0) },
  ];

  return (
    <>
      {want("engagement") && (
        <>
        {/* Engagement */}
        <Card title={t("commandCentre.engagement")}>
          <PageTabs value={engRange} onChange={setEngRange} tabs={ENG_RANGES.map((id) => ({ id, label: id }))} style={{ paddingHorizontal: 0, paddingVertical: 0 }} />
          {analytics.isLoading ? (
            <PageContentSkeleton section style={{ paddingHorizontal: 0, paddingVertical: 12 }} />
          ) : analytics.isLoadingError ? (
            <LoadErrorState compact onRetry={() => void analytics.refetch()} />
          ) : (
            <View style={{ marginTop: 10 }}>
              <EngagementChart data={analytics.data} />
              <View style={styles.legend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: "rgba(255,255,255,0.45)" }]} />
                  <Text style={styles.legendText}>{t("commandCentre.likes")}</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: "#F4F4F5" }]} />
                  <Text style={styles.legendText}>{t("commandCentre.newFollowers")}</Text>
                </View>
              </View>
              {!!analytics.data && (
                <View style={styles.totalsRow}>
                  {[
                    { label: t("commandCentre.totalLikes"), value: analytics.data.totals?.likes ?? 0 },
                    { label: t("commandCentre.followers"), value: analytics.data.totals?.followers ?? 0 },
                    { label: t("commandCentre.uploads"), value: analytics.data.totals?.uploads ?? 0 },
                  ].map((s) => (
                    <View key={s.label} style={{ flex: 1, alignItems: "center" }}>
                      <Text style={styles.totalsValue}>{fmt(s.value)}</Text>
                      <Text style={styles.totalsLabel}>{s.label}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </Card>

        </>
      )}
      {want("stats") && (
        <>
        {/* Stats */}
        <Card style={{ paddingVertical: 12 }}>
          <View style={{ flexDirection: "row" }}>
            {stats.map((s, i) => (
              <View
                key={s.label}
                style={[styles.statCell, i > 0 && styles.statCellDivider]}
              >
                <Text style={styles.statCellValue}>{s.value}</Text>
                <Text style={styles.statCellLabel}>{s.label}</Text>
              </View>
            ))}
          </View>
        </Card>
        </>
      )}
      {want("activity") && (
        <>
        {/* Recent activity */}
        <Card title={t("commandCentre.recentActivity")}>
          {activity.isLoading ? (
            <PageContentSkeleton section style={{ paddingHorizontal: 0 }} />
          ) : activityError ? (
            <LoadErrorState compact onRetry={() => void activity.refetch()} />
          ) : (activity.data ?? []).length === 0 ? (
            <Text style={[styles.dim, { paddingVertical: 18, textAlign: "center" }]}>
              {t("commandCentre.noTransactionsYet")}
            </Text>
          ) : (
            (activity.data ?? []).slice(0, 12).map((a) => <ActivityRow key={a.id} item={a} />)
          )}
        </Card>

        </>
      )}
      {want("subscriptions") && !subs.isLoading && (subs.failed || subsRows.length > 0) && (
        <Card title={t("commandCentre.subscriptions")}>
          {subs.failed ? (
            <LoadErrorState compact onRetry={subs.refetch} />
          ) : (
            subsRows.map((row, i) => (
              <View key={row.label} style={[styles.subsRow, i > 0 && styles.subsLine]}>
                <Text style={styles.subsLabel}>{row.label}</Text>
                {row.value}
              </View>
            ))
          )}
        </Card>
      )}
    </>
  );
}

/** The Command screen was retired; old links land on Earnings > Compare. */
export default function CommandCentreScreen() {
  const navigation = useNavigation<any>();
  useEffect(() => {
    navigation.replace(ScreenNames.Earnings, { initialTab: "compare" });
  }, [navigation]);
  return null;
}

const styles = StyleSheet.create({
  dim: { color: "#A1A1AA", fontSize: 12 },

  chartEmpty: { height: 120, alignItems: "center", justifyContent: "center" },

  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center", marginTop: 12 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 999 },
  legendText: { color: "#D4D4D8", fontSize: 12 },

  totalsRow: {
    flexDirection: "row",
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.07)",
  },
  totalsValue: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  totalsLabel: { color: "#A1A1AA", fontSize: 12, marginTop: 2 },

  activityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  activityIcon: {
    width: 30,
    height: 30,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  activityLabel: { color: "#E4E4E7", fontSize: 13, fontWeight: "600" },
  activityTime: { color: "#A1A1AA", fontSize: 12, marginTop: 2 },
  activityAmount: { fontSize: 13, fontWeight: "700" },

  subsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 10 },
  subsLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  subsLabel: { flex: 1, color: "#A1A1AA", fontSize: 13 },
  subsValue: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },

  statCell: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  statCellDivider: { borderLeftWidth: 1, borderLeftColor: "rgba(255,255,255,0.07)" },
  statCellValue: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  statCellLabel: { color: "#A1A1AA", fontSize: 12, marginTop: 2 },
});
