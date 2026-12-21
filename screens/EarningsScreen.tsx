/**
 * EarningsScreen (Money > Earnings in the menu)
 * ==============
 * The money you earned, from every source, over any range: gross, Riftn's
 * fee, what went to your posts' fraction holders, and net, per source, per
 * day or month, per post and per payment, with the whole statement as CSV.
 * Same screen as riftn.com/app/earnings, from /api/earnings.
 *
 * Token amounts, so the iPhone build keeps MyWeekScreen in the menu instead
 * (App Store 3.1.1) and this route stays behind the storefront gate.
 */
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection, PageTabs } from "../components/page/PageKit";
import { DeHubLoader } from "../components/DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { FractionArt } from "../components/Fractions/FractionTile";
import { TokenAmount } from "../components/common/TokenAmount";
import { DayStepper } from "../components/Post/stats/ReachSources";
import { ChartChange, CompareToggle, TrendChart } from "../components/charts/TrendChart";
import AudienceWeeks from "../components/Post/stats/AudienceWeeks";
import { getMyAudience } from "../services/post-stats.service";
import { useAuthState } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { formatCount } from "../libs/format-count";
import { appLocale } from "../libs/date.util";
import { useRtlRows, RTL_ALIGN } from "../libs/rtl-rows";
import { theme } from "../theme";
import { ScreenNames } from "../navigation/ScreenNames";
import {
  EARNING_SOURCES,
  getEarnings,
  getEarningsCsv,
  getEarningsTransactions,
  type EarningSource,
  type EarningsRangeQuery,
  type EarningsSummary,
  type EarningsTx,
} from "../services/earnings.service";
import { personName, personHandle } from "../libs/person-name";

type Preset = "today" | "yesterday" | "7" | "30" | "90" | "month" | "year" | "all" | "custom";
const PRESETS: Preset[] = ["today", "yesterday", "7", "30", "90", "month", "year", "all", "custom"];
type Tab = "overview" | "sources" | "posts" | "transactions" | "audience";
const CHART_HEIGHT = 140;
const MUTED = "#A1A1AA";

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return localDay(d);
};

function presetRange(preset: Preset, custom: { from: string; to: string }): EarningsRangeQuery {
  const today = localDay(new Date());
  switch (preset) {
    case "today": return { from: today, to: today };
    case "yesterday": return { from: daysAgo(1), to: daysAgo(1) };
    case "7": return { from: daysAgo(6), to: today };
    case "90": return { from: daysAgo(89), to: today };
    case "month": return { from: `${today.slice(0, 8)}01`, to: today };
    case "year": return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "all": return { all: true };
    case "custom": return custom.from <= custom.to ? { from: custom.from, to: custom.to } : { from: daysAgo(29), to: today };
    default: return { from: daysAgo(29), to: today };
  }
}

function presetLabel(t: TFunction, p: Preset): string {
  switch (p) {
    case "today": return t("earnings.today", { defaultValue: "Today" });
    case "yesterday": return t("earnings.yesterday", { defaultValue: "Yesterday" });
    case "7": return t("earnings.last7", { defaultValue: "7 days" });
    case "30": return t("earnings.last30", { defaultValue: "30 days" });
    case "90": return t("earnings.last90", { defaultValue: "90 days" });
    case "month": return t("earnings.thisMonth", { defaultValue: "This month" });
    case "year": return t("earnings.thisYear", { defaultValue: "This year" });
    case "all": return t("earnings.allTime", { defaultValue: "All time" });
    default: return t("earnings.custom", { defaultValue: "Custom" });
  }
}

/** Written out, not built from a template, so the language packs carry them. */
function sourceLabel(t: TFunction, s: EarningSource): string {
  switch (s) {
    case "tips": return t("earnings.srcTips", { defaultValue: "Tips" });
    case "ppv": return t("earnings.srcPpv", { defaultValue: "Pay-per-view" });
    case "subscriptions": return t("earnings.srcSubscriptions", { defaultValue: "Subscriptions" });
    case "ads": return t("earnings.srcAds", { defaultValue: "Ads" });
    case "fractionSales": return t("earnings.srcFractionSales", { defaultValue: "Fraction sales" });
    case "fractionShares": return t("earnings.srcFractionShares", { defaultValue: "Fractions you hold" });
    case "shop": return t("earnings.srcShop", { defaultValue: "Shop sales" });
    case "affiliate": return t("earnings.srcAffiliate", { defaultValue: "Affiliate" });
    case "bounties": return t("earnings.srcBounties", { defaultValue: "Bounties" });
    case "storage": return t("earnings.srcStorage", { defaultValue: "Storage node" });
    default: return t("earnings.srcRewards", { defaultValue: "Rewards" });
  }
}

// App language keys can contain underscores, which Intl rejects.
function earningsLocale(): string {
  try {
    const tag = appLocale()?.trim().replace(/_/g, "-");
    return tag ? Intl.NumberFormat.supportedLocalesOf(tag)[0] || "en" : "en";
  } catch {
    return "en";
  }
}

/** Money keeps exact numbers: grouped, at most 2 decimals on screen (the CSV has all 6). */
function money(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  try {
    return v.toLocaleString(earningsLocale(), { maximumFractionDigits: 2 });
  } catch {
    return String(Math.round(v * 100) / 100);
  }
}

function shortDay(day: string): string {
  try {
    return new Date(`${day}T12:00:00Z`).toLocaleDateString(earningsLocale(), { day: "numeric", month: "short", timeZone: "UTC" });
  } catch {
    return day;
  }
}

function Tile({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  const end = useRtlRows();
  return (
    <View style={styles.tile}>
      <Text style={[styles.tileLabel, end && RTL_ALIGN]} numberOfLines={1}>{label}</Text>
      {typeof value === "string" ? <Text style={[styles.tileValue, end && RTL_ALIGN]} numberOfLines={1}>{value}</Text> : value}
      {sub ? <Text style={[styles.tileSub, end && RTL_ALIGN]} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

function bucketLabel(key: string, month: boolean, long = false): string {
  try {
    if (month) return new Date(`${key}-15T12:00:00Z`).toLocaleDateString(earningsLocale(), { month: "short", year: long ? "numeric" : undefined, timeZone: "UTC" });
    return new Date(`${key}T12:00:00Z`).toLocaleDateString(earningsLocale(), long
      ? { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
      : { day: "numeric", month: "short", timeZone: "UTC" });
  } catch {
    return key;
  }
}

/** Net per day or month as bars; the period before, when asked for, as a dashed line. */
function Chart({ data, previous }: { data: EarningsSummary; previous: EarningsSummary | null }) {
  const { t } = useTranslation();
  const max = Math.max(0, ...data.buckets.map((b) => b.net), ...(previous?.buckets.map((b) => b.net) ?? []));
  if (max <= 0) return <Text style={styles.emptyLine}>{t("earnings.chartEmpty", { defaultValue: "Nothing earned in this range yet." })}</Text>;
  const month = data.granularity === "month";
  // Lined up bucket by bucket; the two ranges are the same length.
  const prev = previous && previous.granularity === data.granularity ? previous.buckets.slice(-data.buckets.length) : null;
  return (
    <TrendChart
      kind="bars"
      height={CHART_HEIGHT}
      label={month ? t("earnings.byMonth") : t("earnings.byDay")}
      format={money}
      parts={[t("earnings.net")]}
      points={data.buckets.map((b) => ({ tick: bucketLabel(b.key, month), title: bucketLabel(b.key, month, true), values: [b.net] }))}
      previous={prev ? prev.map((b) => b.net) : null}
      previousTitles={prev ? prev.map((b) => bucketLabel(b.key, month, true)) : undefined}
    />
  );
}

const SOURCE_COLORS: Record<EarningSource, string> = {
  tips: "#38bdf8", fractionSales: "#fbbf24", fractionShares: "#c084fc",
  affiliate: "#34d399", ppv: "#fb7185", subscriptions: "#818cf8",
  ads: "#f97316", shop: "#2dd4bf", bounties: "#e879f9", storage: "#a3e635", rewards: "#94a3b8",
};
const GROSS_SOURCES: EarningSource[] = ["tips", "fractionSales", "fractionShares", "affiliate", "ppv"];
const PAYMENT_SOURCES: EarningSource[] = ["tips", "ppv", "subscriptions", "ads", "fractionSales", "affiliate", "shop"];

// Draw from noon clockwise. A complete circle needs two arcs with distinct endpoints.
function pieSlice(start: number, share: number) {
  const point = (turn: number) => {
    const angle = turn * 2 * Math.PI;
    return `${50 + 50 * Math.sin(angle)} ${50 - 50 * Math.cos(angle)}`;
  };
  return `M50 50 L${point(start)} A50 50 0 0 1 ${point(start + share / 2)} A50 50 0 0 1 ${point(start + share)} Z`;
}

function SourceMix({ data, metric, onPick }: {
  data: EarningsSummary;
  metric: "gross" | "count";
  onPick: (source: EarningSource) => void;
}) {
  const { t } = useTranslation();
  const locale = earningsLocale();
  const payments = metric === "count";
  const total = data.totals[metric];
  const hasTotal = Number.isFinite(total) && total > 0 && (!payments || Number.isSafeInteger(total));
  const primary = payments ? PAYMENT_SOURCES : GROSS_SOURCES;
  const measured = (source: EarningSource) => {
    const value = data.sources.find(row => row.source === source)?.[metric];
    return value != null && Number.isFinite(value) && (!payments || (Number.isSafeInteger(value) && value >= 0))
      ? value : undefined;
  };
  const display = (amount: number | undefined) => {
    if (amount == null) return "—";
    return payments ? amount.toLocaleString(locale) : money(amount);
  };
  // Preserve other active sources without attributing their share to the named categories.
  const extras = data.sources.filter(row => row[metric] > 0 && !primary.includes(row.source)
    && !(payments && row.source === "fractionShares"));
  const holdings = measured("fractionShares");
  const paymentLabel = (amount: number | undefined) => amount == null
    ? t("earnings.unavailable", { defaultValue: "Unavailable" })
    : t("earnings.payments", { n: display(amount), defaultValue: "{{n}} payments" });
  let start = 0;
  const rows = [...primary, ...extras.map(row => row.source)].map(source => {
    const fractions = payments && source === "fractionSales";
    const raw = measured(source);
    // Both counts must be present to show a combined Fractions figure.
    const amount = fractions ? (raw != null && holdings != null ? raw + holdings : undefined) : raw;
    const share = amount != null && amount > 0 && hasTotal ? amount / total : 0;
    const featured = primary.includes(source);
    const path = featured && share > 0 && share <= 1 ? pieSlice(start, share) : null;
    start += share;
    const label = fractions ? t("fractions.title", { defaultValue: "Fractions" }) : sourceLabel(t, source);
    const percent = amount == null || amount < 0 || !hasTotal || share > 1 ? ""
      : share > 0 && share < 0.001 ? "<0.1%" : `${Math.round(share * 1000) / 10}%`;
    const value = display(amount);
    const detail = payments || amount == null ? paymentLabel(amount)
      : t("earnings.grossShort", { amount: value, defaultValue: "{{amount}} gross" });
    return { source, fractions, label, value, percent, path, color: featured ? SOURCE_COLORS[source] : "#94a3b8",
      description: [label, detail, percent].filter(Boolean).join(", ") };
  });
  const consistent = start <= 1.000001;
  return (
    <View style={styles.mix}>
      <View style={styles.pie} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Circle cx={50} cy={50} r={50} fill="#94a3b8" opacity={0.25} />
          {consistent && rows.map(row => row.path && <Path key={row.source} d={row.path} fill={row.color} />)}
        </Svg>
      </View>
      <View style={{ flex: 1 }}>
        {rows.map(row => {
          const content = (
            <View style={styles.mixLine}>
              <View style={styles.mixLead}>
                <View style={[styles.dot, { backgroundColor: row.color }]} />
                <Text style={styles.rowTitle}>{row.label}</Text>
              </View>
              <Text style={styles.mixValue}>{row.value} <Text style={styles.rowMeta}>{row.percent}</Text></Text>
            </View>
          );
          return row.fractions ? (
            <View key={row.source}>
              <View accessible accessibilityLabel={row.description}>{content}</View>
              {(["fractionSales", "fractionShares"] as const).map(source => (
                <Pressable key={source} accessibilityRole="button" accessibilityLabel={`${sourceLabel(t, source)}, ${paymentLabel(measured(source))}`}
                  onPress={() => onPick(source)}
                  style={({ pressed }) => [styles.mixRow, styles.mixLine, pressed && styles.pressed]}>
                  <Text style={styles.rowMeta}>{sourceLabel(t, source)}</Text>
                  <Text style={styles.mixValue}>{display(measured(source))}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Pressable key={row.source} onPress={() => onPick(row.source)} accessibilityRole="button"
              accessibilityLabel={row.description} style={({ pressed }) => [styles.mixRow, pressed && styles.pressed]}>
              {content}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Overview({ data, previous, compare, onCompare, onSource, onWallet }: {
  data: EarningsSummary;
  /** The period before, fetched only while comparing. */
  previous: EarningsSummary | null;
  compare: boolean;
  onCompare: (on: boolean) => void;
  onSource: (s: EarningSource) => void;
  onWallet: () => void;
}) {
  const { t } = useTranslation();
  const perDay = data.range.days > 0 ? data.totals.net / data.range.days : 0;
  return (
    <>
      <PageSection>
        <Text style={styles.tileLabel}>{t("earnings.netEarned", { defaultValue: "Net earned" })}</Text>
        <TokenAmount amount={money(data.totals.net)} size={22} style={styles.hero} numberOfLines={1} />
        <ChartChange now={data.totals.net} before={data.previous?.net} format={money} />
        <View style={styles.grid}>
          <Tile label={t("earnings.gross", { defaultValue: "Gross" })} value={money(data.totals.gross)} sub={t("earnings.payments", { n: formatCount(data.totals.count), defaultValue: "{{n}} payments" })} />
          <Tile label={t("earnings.fees", { defaultValue: "Riftn fees" })} value={`${data.totals.fees ? "−" : ""}${money(data.totals.fees)}`} sub={t("earnings.feesSub", { defaultValue: "by your badge tier" })} />
          <Tile label={t("earnings.holders", { defaultValue: "To fraction holders" })} value={`${data.totals.holders ? "−" : ""}${money(data.totals.holders)}`} sub={t("earnings.holdersSub", { defaultValue: "their share of your posts" })} />
          <Tile label={t("earnings.pending", { defaultValue: "Pending" })} value={money(data.totals.pending)} sub={t("earnings.pendingSub", { defaultValue: "not sent to you yet" })} />
          <Tile label={t("earnings.perDay", { defaultValue: "Average per day" })} value={money(perDay)} sub={t("earnings.perMonth", { amount: money(perDay * 30), defaultValue: "{{amount}} per 30 days" })} />
          <Tile label={t("earnings.supporters", { defaultValue: "People who paid" })} value={formatCount(data.totals.payers)} />
          <Tile label={t("earnings.lifetime", { defaultValue: "Lifetime net" })} value={money(data.lifetime.net)} sub={t("earnings.lifetimeGross", { amount: money(data.lifetime.gross), defaultValue: "{{amount}} gross" })} />
          <Pressable onPress={onWallet} style={({ pressed }) => [styles.tilePress, pressed && styles.pressed]} accessibilityRole="button">
            <Tile label={t("earnings.available", { defaultValue: "Available balance" })} value={money(data.balance.available)} sub={t("earnings.availableSub", { defaultValue: "separate from earnings" })} />
          </Pressable>
        </View>
      </PageSection>
      <PageSection title={t("earnings.grossBySource", { defaultValue: "Gross earnings by source" })}>
        <SourceMix data={data} metric="gross" onPick={onSource} />
      </PageSection>
      <PageSection title={t("earnings.paymentsBySource", { defaultValue: "Payments by source" })}>
        <SourceMix data={data} metric="count" onPick={onSource} />
      </PageSection>
      <PageSection
        title={data.granularity === "month" ? t("earnings.byMonth", { defaultValue: "Net per month" }) : t("earnings.byDay", { defaultValue: "Net per day" })}
        action={data.previousRange ? <CompareToggle on={compare} onChange={onCompare} /> : undefined}
      >
        <Chart data={data} previous={compare ? previous : null} />
      </PageSection>
    </>
  );
}

function Sources({ data, onSource, onFractions }: { data: EarningsSummary; onSource: (s: EarningSource) => void; onFractions: () => void }) {
  const { t } = useTranslation();
  const rows = [...data.sources].sort((a, b) => b.gross - a.gross || EARNING_SOURCES.indexOf(a.source) - EARNING_SOURCES.indexOf(b.source));
  return (
    <PageSection flush title={t("earnings.allSources", { defaultValue: "Every income source" })}>
      {rows.map((s, i) => (
        <Pressable key={s.source} onPress={() => onSource(s.source)} style={({ pressed }) => [styles.row, i > 0 && styles.rowLine, pressed && styles.pressed]} accessibilityRole="button">
          <View style={styles.rowMain}>
            <Text style={[styles.rowTitle, s.gross <= 0 && { color: MUTED }]} numberOfLines={1}>{sourceLabel(t, s.source)}</Text>
            <Text style={styles.rowMeta} numberOfLines={1}>
              {s.gross > 0
                ? t("earnings.sourceLine", { n: formatCount(s.count), gross: money(s.gross), fees: money(s.fees), holders: money(s.holders), defaultValue: "{{n}} payments · gross {{gross}} · fees {{fees}} · holders {{holders}}" })
                : t("earnings.sourceNone", { defaultValue: "Nothing in this range" })}
            </Text>
          </View>
          <Text style={[styles.amountStrong, s.net <= 0 && { color: MUTED }]} numberOfLines={1}>{money(s.net)}</Text>
        </Pressable>
      ))}
      <Pressable onPress={onFractions} style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]} accessibilityRole="link">
        <Text style={styles.link}>{t("earnings.fractionDetail", { defaultValue: "Fraction earnings, share by share" })}</Text>
      </Pressable>
    </PageSection>
  );
}

function Posts({ data, onPost }: { data: EarningsSummary; onPost: (tokenId: number) => void }) {
  const { t } = useTranslation();
  if (!data.topContent.length) return <PageEmpty icon="stats" title={t("earnings.postsEmpty", { defaultValue: "No post earned in this range yet" })} />;
  return (
    <PageSection flush title={t("earnings.topPosts", { defaultValue: "Top earning posts" })}>
      {data.topContent.map((c, i) => {
        const sources = (Object.keys(c.sources) as EarningSource[]).map((s) => sourceLabel(t, s)).join(" · ");
        const canOpen = !!c.post?.mine && !c.post.deleted;
        return (
          <Pressable
            key={c.tokenId}
            disabled={!canOpen}
            onPress={() => onPost(c.tokenId)}
            style={({ pressed }) => [styles.row, i > 0 && styles.rowLine, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <View style={styles.thumb}>
              <FractionArt compact tokenId={String(c.tokenId)} title={c.post?.name} postType={c.post?.postType} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle} numberOfLines={1}>{c.post?.name || t("earnings.untitled", { defaultValue: "Untitled post" })}</Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {c.post && !c.post.mine ? `${t("earnings.youHold", { defaultValue: "You hold fractions" })} · ` : ""}{sources}
              </Text>
            </View>
            <View style={styles.rowSide}>
              <Text style={styles.amountStrong} numberOfLines={1}>{money(c.net)}</Text>
              <Text style={styles.rowMeta} numberOfLines={1}>{t("earnings.grossShort", { amount: money(c.gross), defaultValue: "{{amount}} gross" })}</Text>
            </View>
          </Pressable>
        );
      })}
    </PageSection>
  );
}

function TxRow({ tx, first }: { tx: EarningsTx; first: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const who = tx.from ? personHandle(tx.from, personName(tx.from)) : null;
  const what = [tx.post?.name || tx.note, who].filter(Boolean).join(" · ");
  let when = tx.at;
  try {
    when = new Date(tx.at).toLocaleString(earningsLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch { /* keep ISO */ }
  const line = (label: string, value: string, strong = false) => (
    <View style={styles.detailLine}>
      <Text style={styles.rowMeta}>{label}</Text>
      <Text style={[styles.detailValue, strong && { fontWeight: "700" }]} numberOfLines={1}>{value}</Text>
    </View>
  );
  return (
    <View style={!first && styles.rowLine}>
      <Pressable onPress={() => setOpen((v) => !v)} style={({ pressed }) => [styles.row, pressed && styles.pressed]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={styles.rowMain}>
          <View style={styles.titleLine}>
            <Text style={styles.rowTitle} numberOfLines={1}>{sourceLabel(t, tx.source)}</Text>
            {tx.status === "pending" ? (
              <View style={styles.pendingChip}><Text style={styles.pendingText}>{t("earnings.statusPending", { defaultValue: "Pending" })}</Text></View>
            ) : null}
          </View>
          <Text style={styles.rowMeta} numberOfLines={1}>{what ? `${what} · ${when}` : when}</Text>
        </View>
        <Text style={styles.amountStrong} numberOfLines={1}>+{money(tx.net)}</Text>
      </Pressable>
      {open ? (
        <View style={styles.details}>
          {line(t("earnings.gross", { defaultValue: "Gross" }), money(tx.gross))}
          {line(t("earnings.fees", { defaultValue: "Riftn fees" }), `${tx.fee ? "−" : ""}${money(tx.fee)}`)}
          {line(t("earnings.holders", { defaultValue: "To fraction holders" }), `${tx.holders ? "−" : ""}${money(tx.holders)}`)}
          {line(t("earnings.net", { defaultValue: "Net" }), money(tx.net), true)}
          {line(t("earnings.paidTo", { defaultValue: "Paid to" }), tx.paidTo === "wallet" ? t("earnings.paidWallet", { defaultValue: "Your wallet" }) : t("earnings.paidBalance", { defaultValue: "Your Tokens balance" }))}
          {line(t("earnings.reference", { defaultValue: "Reference" }), tx.id)}
        </View>
      ) : null}
    </View>
  );
}

function Transactions({ range, tz, source, setSource }: { range: EarningsRangeQuery; tz: string; source: EarningSource | null; setSource: (s: EarningSource | null) => void }) {
  const { t } = useTranslation();
  const list = useInfiniteQuery({
    queryKey: ["earnings-tx", range, tz, source],
    queryFn: ({ pageParam }) => getEarningsTransactions(range, tz, { source, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    staleTime: 60_000,
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  return (
    <PageSection flush>
      <PageTabs
        size="sm"
        value={(source ?? "all") as string}
        onChange={(id) => setSource(id === "all" ? null : (id as EarningSource))}
        tabs={[{ id: "all", label: t("earnings.allSourcesShort", { defaultValue: "All" }) }, ...EARNING_SOURCES.map((s) => ({ id: s, label: sourceLabel(t, s) }))]}
        style={{ paddingHorizontal: 16, paddingTop: 16 }}
      />
      <Text style={[styles.rowMeta, { paddingHorizontal: 16, paddingTop: 8 }]}>{t("earnings.txCount", { n: formatCount(total), defaultValue: "{{n}} payments" })}</Text>
      {list.isLoading ? (
        <View style={styles.center}><DeHubLoader size={40} /></View>
      ) : list.isError ? (
        <View style={{ padding: 16 }}><KitButton variant="quiet" label={t("common.retry", { defaultValue: "Retry" })} onPress={() => list.refetch()} /></View>
      ) : items.length ? (
        <View style={{ marginTop: 4 }}>{items.map((tx, i) => <TxRow key={tx.id} tx={tx} first={i === 0} />)}</View>
      ) : (
        <Text style={[styles.emptyLine, { padding: 16 }]}>{t("earnings.txEmpty", { defaultValue: "No payments match." })}</Text>
      )}
      {list.hasNextPage ? (
        <View style={{ padding: 16 }}>
          <KitButton variant="quiet" disabled={list.isFetchingNextPage} label={t("earnings.loadMore", { defaultValue: "Load more" })} onPress={() => list.fetchNextPage()} />
        </View>
      ) : <View style={{ height: 8 }} />}
    </PageSection>
  );
}

/** Who watched your posts, week by week. Has its own weeks, so no range picker. */
function Audience({ tz, enabled }: { tz: string; enabled: boolean }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const q = useQuery({
    queryKey: ["my-audience", tz],
    queryFn: () => getMyAudience(tz),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 4 }}
      showsVerticalScrollIndicator={false}
      refreshControl={<DeHubRefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} tintColor={theme.colors.accent} />}
    >
      <PageSection
        title={t("audienceWeeks.title")}
        action={q.data?.weeks?.length ? <Text style={styles.rowMeta}>{t("audienceWeeks.last7")}</Text> : undefined}
      >
        {q.isLoading ? (
          <View style={styles.center}><DeHubLoader size={56} /></View>
        ) : (
          <AudienceWeeks data={q.data} failed={q.isError} onRetry={() => void q.refetch()} />
        )}
      </PageSection>
    </ScrollView>
  );
}

export default function EarningsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const tz = useMemo(deviceTimeZone, []);
  const [tab, setTab] = useState<Tab>("overview");
  const [preset, setPreset] = useState<Preset>("30");
  const [custom, setCustom] = useState({ from: daysAgo(29), to: localDay(new Date()) });
  const [source, setSource] = useState<EarningSource | null>(null);
  const [exporting, setExporting] = useState(false);
  const [compare, setCompare] = useState(false);
  const range = useMemo(() => presetRange(preset, custom), [preset, custom]);

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["earnings", range, tz],
    queryFn: () => getEarnings(range, tz),
    enabled: !!isSignedIn,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  // The same-length range just before, for the dashed line. Same endpoint,
  // only while comparing.
  const previousRange = data?.previousRange ?? null;
  const previous = useQuery({
    queryKey: ["earnings", previousRange, tz],
    queryFn: () => getEarnings(previousRange!, tz),
    enabled: !!isSignedIn && compare && !!previousRange,
    staleTime: 60_000,
  });

  const openSource = (s: EarningSource) => {
    setSource(s);
    setTab("transactions");
  };
  const exportCsv = async () => {
    setExporting(true);
    try {
      const csv = await getEarningsCsv(range, tz, tab === "transactions" ? source : null);
      const name = range.all ? "riftn-earnings-all-time.csv" : `riftn-earnings-${range.from}-to-${range.to}.csv`;
      await Share.share({ title: name, message: csv });
    } catch {
      /* closed the share sheet, or the download failed: nothing to undo */
    } finally {
      setExporting(false);
    }
  };

  const tabs = [
    { id: "overview" as const, label: t("earnings.tabOverview", { defaultValue: "Overview" }) },
    { id: "sources" as const, label: t("earnings.tabSources", { defaultValue: "Sources" }) },
    { id: "posts" as const, label: t("earnings.tabPosts", { defaultValue: "Posts" }) },
    { id: "transactions" as const, label: t("earnings.tabTransactions", { defaultValue: "Transactions" }) },
    { id: "audience" as const, label: t("postStats.audience") },
  ];
  const today = localDay(new Date());

  let body: React.ReactNode;
  if (!isSignedIn) {
    body = (
      <PageEmpty
        icon="stats"
        title={t("earnings.signIn", { defaultValue: "Sign in to see your earnings" })}
        action={<KitButton label={t("myWeek.signInAction", { defaultValue: "Sign in" })} onPress={() => openSignIn()} />}
      />
    );
  } else if (tab === "audience") {
    body = <Audience tz={tz} enabled={!!isSignedIn} />;
  } else {
    body = (
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 4 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={theme.colors.accent} />}
      >
        <PageTabs size="sm" value={preset} onChange={setPreset} tabs={PRESETS.map((p) => ({ id: p, label: presetLabel(t, p) }))} style={{ paddingHorizontal: 16 }} />
        {preset === "custom" ? (
          <View style={styles.customRow}>
            <DayStepper label={t("earnings.from", { defaultValue: "From" })} value={custom.from} min="2023-01-01" max={custom.to} onChange={(from) => setCustom((c) => ({ ...c, from }))} />
            <DayStepper label={t("earnings.to", { defaultValue: "To" })} value={custom.to} min={custom.from} max={today} onChange={(to) => setCustom((c) => ({ ...c, to }))} />
          </View>
        ) : null}
        <View style={styles.toolbar}>
          <Text style={[styles.rowMeta, { flex: 1 }]} numberOfLines={2}>
            {data?.previousRange
              ? t("earnings.comparedWith", { from: shortDay(data.previousRange.from), to: shortDay(data.previousRange.to), defaultValue: "Compared with {{from}} – {{to}}" })
              : data?.range.all ? t("earnings.sinceStart", { defaultValue: "Everything since your first payment" }) : ""}
          </Text>
          <KitButton variant="quiet" label={t("earnings.downloadCsv", { defaultValue: "Download CSV" })} disabled={exporting || !data} onPress={exportCsv} />
        </View>
        {isLoading ? (
          <View style={styles.center}><DeHubLoader size={56} /></View>
        ) : !data ? (
          <PageEmpty
            icon="stats"
            title={t("earnings.loadFailed", { defaultValue: "Couldn't load your earnings" })}
            action={<KitButton label={t("common.retry", { defaultValue: "Retry" })} onPress={() => refetch()} />}
          />
        ) : tab === "overview" ? (
          <Overview data={data} previous={previous.data ?? null} compare={compare} onCompare={setCompare} onSource={openSource} onWallet={() => navigation.navigate(ScreenNames.Dpay, { initialTab: "wallet" })} />
        ) : tab === "sources" ? (
          <Sources data={data} onSource={openSource} onFractions={() => navigation.navigate(ScreenNames.FractionEarnings)} />
        ) : tab === "posts" ? (
          <Posts data={data} onPost={(id) => navigation.navigate(ScreenNames.PostInfo, { tokenId: String(id) })} />
        ) : (
          <Transactions range={range} tz={tz} source={source} setSource={setSource} />
        )}
        {data?.truncated ? (
          <Text style={[styles.note, { textAlign: "center" }]}>{t("earnings.truncated", { defaultValue: "Showing the latest 20K payments. Pick a shorter range for the rest." })}</Text>
        ) : null}
        <Text style={styles.note}>
          {t("earnings.howCounted", { defaultValue: "Counted from your payment history: transfers, refunds, deposits and staking are not earnings. Amounts are in Tokens; the CSV has every payment to 6 decimals." })}{" "}
          <Text style={styles.link} onPress={() => navigation.navigate(ScreenNames.MyWeek)}>{t("earnings.viewsLink", { defaultValue: "Views and likes: Your week" })}</Text>
        </Text>
      </ScrollView>
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("earnings.title", { defaultValue: "Earnings" })}
        subtitle={t("earnings.subtitle", { defaultValue: "Money you earned" })}
        icon="stats"
        tabs={isSignedIn ? <PageTabs value={tab} onChange={setTab} tabs={tabs} /> : undefined}
      />
      {body}
      <DeHubRefreshMark refreshing={isRefetching} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 48 },
  customRow: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 8 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  hero: { color: "#FFFFFF", fontSize: 30, fontWeight: "700", lineHeight: 38, marginTop: 2 },
  change: { color: MUTED, fontSize: 12, fontWeight: "600", marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  tile: { flexGrow: 1, flexBasis: "45%", minWidth: 0, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.05)", padding: 12, gap: 2 },
  tilePress: { flexGrow: 1, flexBasis: "45%", minWidth: 0, flexDirection: "row" },
  tileLabel: { color: MUTED, fontSize: 12, fontWeight: "600" },
  tileValue: { color: "#FFFFFF", fontSize: 17, fontWeight: "700", lineHeight: 24 },
  tileSub: { color: MUTED, fontSize: 12 },
  chart: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: CHART_HEIGHT },
  barCol: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "flex-end", height: CHART_HEIGHT },
  bar: { width: "100%", maxWidth: 28, borderRadius: 4 },
  chartAxis: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  axisText: { color: MUTED, fontSize: 11.5 },
  emptyLine: { color: MUTED, fontSize: 13, paddingVertical: 8 },
  mix: { flexDirection: "row", alignItems: "center", gap: 12 },
  pie: { width: "30%", maxWidth: 168, aspectRatio: 1 },
  mixRow: { minHeight: 44, justifyContent: "center" },
  mixLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, paddingVertical: 4 },
  mixLead: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%" },
  mixValue: { color: "#FFFFFF", fontSize: 13, fontWeight: "600", marginStart: "auto", maxWidth: "100%" },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.1)" },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowSide: { alignItems: "flex-end", gap: 2 },
  titleLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", flexShrink: 1 },
  rowMeta: { color: MUTED, fontSize: 12 },
  amountStrong: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  thumb: { width: 48, height: 48, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  pendingChip: { borderRadius: 6, backgroundColor: "rgba(255,255,255,0.1)", paddingHorizontal: 6, paddingVertical: 2 },
  pendingText: { color: "#FFFFFF", fontSize: 11, fontWeight: "600" },
  details: { paddingHorizontal: 16, paddingBottom: 12, gap: 4 },
  detailLine: { flexDirection: "row", justifyContent: "space-between", gap: 16 },
  detailValue: { color: "#FFFFFF", fontSize: 12.5, flexShrink: 1, textAlign: "right" },
  linkRow: { paddingHorizontal: 16, paddingVertical: 12 },
  link: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  note: { color: MUTED, fontSize: 12, lineHeight: 17, paddingHorizontal: 16, paddingTop: 12 },
  pressed: { opacity: 0.85 },
});
