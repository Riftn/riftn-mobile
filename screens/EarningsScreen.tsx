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
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection, PageTabs, useKitColors, ScenePane } from "../components/page/PageKit";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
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
import { DayRow, EarningsCalendar, StoodOut, TopPosts, UsualKey, chartPins, useSwings } from "../components/Earnings/EarningsHighlights";
import { monthRange } from "../libs/earnings-insights";
import { InsightsTab } from "../components/Earnings/InsightsTab";
import { SupportersTab, TippersOverview } from "../components/Earnings/Supporters";
import EarningsComparisonCard from "../components/Earnings/EarningsComparisonCard";
import { CommandSections } from "./CommandCentreScreen";
import { ScreenNames } from "../navigation/ScreenNames";
import {
  EARNING_SOURCES,
  getEarnings,
  getEarningsCsv,
  getEarningsTransactions,
  filterSources,
  type EarningFilter,
  type EarningSource,
  type EarningsRangeQuery,
  type EarningsSummary,
  type EarningsAffiliate,
  type EarningsTx,
} from "../services/earnings.service";
import { personName, personHandle, shortWallet } from "../libs/person-name";
import Svg, { Circle, Path } from "react-native-svg";
import Icon from "../components/ui/Icon";
import { tokensWord } from "../libs/token-label";
import { earningPostLink } from "../libs/earning-post-link";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

type Preset = "today" | "yesterday" | "7" | "30" | "90" | "month" | "year" | "all" | "custom";
const PRESETS: Preset[] = ["today", "yesterday", "7", "30", "90", "month", "year", "all", "custom"];
type Tab = "overview" | "supporters" | "insights" | "sources" | "posts" | "transactions" | "audience" | "compare";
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

/** Money keeps exact numbers: grouped, at most 2 decimals on screen (the CSV has all 6). */
function money(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  try {
    return v.toLocaleString(appLocale() || "en", { maximumFractionDigits: 2 });
  } catch {
    return String(Math.round(v * 100) / 100);
  }
}

function shortDay(day: string): string {
  try {
    return new Date(`${day}T12:00:00Z`).toLocaleDateString(appLocale() || "en", { day: "numeric", month: "short", timeZone: "UTC" });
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
    if (month) return new Date(`${key}-15T12:00:00Z`).toLocaleDateString(appLocale() || "en", { month: "short", year: long ? "numeric" : undefined, timeZone: "UTC" });
    return new Date(`${key}T12:00:00Z`).toLocaleDateString(appLocale() || "en", long
      ? { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
      : { day: "numeric", month: "short", timeZone: "UTC" });
  } catch {
    return key;
  }
}

/** The main sources, in the order they stack in the day chart. */
const CHART_SOURCES: EarningSource[] = ["tips", "fractionSales", "fractionShares", "affiliate", "ppv"];

/**
 * Earned per day or month as bars, each bar stacked by source (tips, fraction
 * sales, fraction holdings, affiliate, pay-per-view, then everything else), with
 * the legend under it. The period before, when asked for, is a dashed line.
 */
function Chart({ data, previous }: { data: EarningsSummary; previous: EarningsSummary | null }) {
  const { t } = useTranslation();
  const max = Math.max(0, ...data.buckets.map((b) => b.gross), ...(previous?.buckets.map((b) => b.gross) ?? []));
  if (max <= 0) return <Text style={styles.emptyLine}>{t("earnings.chartEmpty", { defaultValue: "Nothing earned in this range yet." })}</Text>;
  const month = data.granularity === "month";
  // Lined up bucket by bucket; the two ranges are the same length.
  const prev = previous && previous.granularity === data.granularity ? previous.buckets.slice(-data.buckets.length) : null;
  const split = (b: EarningsSummary["buckets"][number]) => {
    const main = CHART_SOURCES.map((src) => b.sources?.[src] ?? 0);
    return [...main, Math.max(0, b.gross - main.reduce((sum, v) => sum + v, 0))];
  };
  return (
    <TrendChart
      kind="bars"
      height={CHART_HEIGHT}
      label={month ? t("earnings.byMonthSources", { defaultValue: "Earned per month, by source" }) : t("earnings.byDaySources", { defaultValue: "Earned per day, by source" })}
      format={money}
      parts={[...CHART_SOURCES.map((src) => sourceLabel(t, src)), t("earnings.otherSources", { defaultValue: "Other" })]}
      points={data.buckets.map((b) => ({ tick: bucketLabel(b.key, month), title: bucketLabel(b.key, month, true), values: split(b) }))}
      previous={prev ? prev.map((b) => b.gross) : null}
      previousTitles={prev ? prev.map((b) => bucketLabel(b.key, month, true)) : undefined}
    />
  );
}

const SHADES = [1, 0.7, 0.5, 0.35, 0.2];

function SourceMix({ data, onPick }: { data: EarningsSummary; onPick: (s: EarningSource) => void }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const gross = data.totals.gross;
  // The main sources show on every range, at 0 when nothing came in. Affiliate is
  // always there too, so it can be picked on its own before the first referral pays.
  const always: EarningSource[] = ["tips", "fractionSales", "fractionShares", "ppv", "affiliate"];
  const zero = { gross: 0, fees: 0, holders: 0, net: 0, pending: 0, count: 0, payers: 0 };
  const listed = [
    ...data.sources,
    ...always.filter(src => !data.sources.some(s => s.source === src)).map(source => ({ ...zero, source })),
  ];
  const earned = listed
    .filter(s => s.gross > 0 || always.includes(s.source))
    .sort((a, b) => b.gross - a.gross || always.indexOf(a.source) - always.indexOf(b.source));
  const fraction = (value: number) => gross > 0 ? value / gross : 0;
  return (
    <View>
      <View style={styles.mixBar}>
        {earned.map((s, i) => (
          <View key={s.source} style={{ flex: fraction(s.gross), backgroundColor: c.activeBg, opacity: SHADES[Math.min(i, SHADES.length - 1)] }} />
        ))}
      </View>
      {earned.map((s, i) => (
        <Pressable key={s.source} onPress={() => onPick(s.source)} style={({ pressed }) => [styles.mixRow, pressed && styles.pressed]} accessibilityRole="button">
          <View style={styles.mixLead}>
            <View style={[styles.dot, { backgroundColor: c.activeBg, opacity: SHADES[Math.min(i, SHADES.length - 1)] }]} />
            <Text style={styles.rowTitle} numberOfLines={1}>{sourceLabel(t, s.source)}</Text>
            <Text style={styles.rowMeta}>{Math.round((fraction(s.gross)) * 100)}%</Text>
          </View>
          <Text style={styles.amountStrong} numberOfLines={1}>{money(s.gross)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Money short enough for a calendar cell; the open day has the exact figure. */
function cellMoney(n: number): string {
  if (n >= 1000) return formatCount(n);
  const digits = n < 1 ? 2 : n < 10 ? 1 : 0;
  try {
    return n.toLocaleString(appLocale() || "en", { maximumFractionDigits: digits });
  } catch {
    return n.toFixed(digits);
  }
}

const bucketPost = (b: EarningsSummary["buckets"][number]) => (b.top?.post && !b.top.post.deleted ? b.top.post : null);

/** Net earned as a line, with the posts behind the best days standing on it. */
function HeroChart({ data, previous }: { data: EarningsSummary; previous: EarningsSummary | null }) {
  const { t } = useTranslation();
  const { marks, usual } = useSwings(data.granularity === "day" ? data.buckets.map((b) => ({ date: b.key, value: b.net, post: bucketPost(b) })) : []);
  if (data.buckets.length < 3 || !data.buckets.some((b) => b.net > 0)) return null;
  const month = data.granularity === "month";
  const prev = previous && previous.granularity === data.granularity ? previous.buckets.slice(-data.buckets.length) : null;
  const label = t("earnings.netEarned", { defaultValue: "Net earned" });
  return (
    <View style={{ marginTop: 10 }}>
      <TrendChart
        height={190}
        label={label}
        format={money}
        parts={[label]}
        points={data.buckets.map((b) => ({ tick: bucketLabel(b.key, month), title: bucketLabel(b.key, month, true), values: [b.net] }))}
        previous={prev ? prev.map((b) => b.net) : null}
        previousTitles={prev ? prev.map((b) => bucketLabel(b.key, month, true)) : undefined}
        pins={chartPins(data.buckets.map((b) => ({ value: b.net, post: bucketPost(b) })))}
        marks={marks}
        usual={usual}
      />
      {usual ? <UsualKey /> : null}
    </View>
  );
}

/** What one day's money came from: a line per source, with the post behind most of it. */
function EarningsDay({ day, tz }: { day: string; tz: string }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const range = { from: day, to: day };
  const { data, isLoading, refetch } = useQuery({ queryKey: ["earnings", range, tz], queryFn: () => getEarnings(range, tz), staleTime: 60_000 });
  if (isLoading) return <PageContentSkeleton section count={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />;
  if (!data) return <KitButton variant="quiet" label={t("common.retry", { defaultValue: "Retry" })} onPress={() => void refetch()} />;
  return (
    <>
      {data.sources.filter((s) => s.gross > 0).sort((a, b) => b.net - a.net).map((s) => {
        const top = data.topContent
          .filter((c) => (c.sources[s.source] ?? 0) > 0 && c.post && !c.post.deleted)
          .sort((a, b) => (b.sources[s.source] ?? 0) - (a.sources[s.source] ?? 0))[0]?.post ?? null;
        return (
          <DayRow
            key={s.source}
            post={top}
            title={sourceLabel(t, s.source)}
            sub={[t("earnings.payments", { n: formatCount(s.count), defaultValue: "{{n}} payments" }), top?.name?.trim()].filter(Boolean).join(" · ")}
            value={money(s.net)}
            onPress={top ? () => navigation.navigate(ScreenNames.FeedDetail, { postId: String(top.tokenId) }) : undefined}
          />
        );
      })}
    </>
  );
}

/** The month calendar keeps its own month, whatever range the page shows. */
function Calendar({ tz, since }: { tz: string; since: string | null }) {
  const today = localDay(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const range = monthRange(month, today);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["earnings", range, tz], queryFn: () => getEarnings(range, tz), staleTime: 60_000 });
  return (
    <EarningsCalendar
      month={month}
      onMonth={setMonth}
      today={today}
      firstMonth={since?.slice(0, 7)}
      days={data?.buckets.map((b) => ({ date: b.key, value: b.net, post: bucketPost(b) }))}
      loading={isLoading}
      failed={isError}
      onRetry={() => void refetch()}
      format={money}
      formatCell={cellMoney}
      renderDay={(d) => <EarningsDay day={d.date} tz={tz} />}
    />
  );
}

function Overview({ data, previous, compare, onCompare, onSource, onWallet, onPost, tz }: {
  data: EarningsSummary;
  tz: string;
  onPost: (tokenId: number, mine: boolean) => void;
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
        <HeroChart data={data} previous={compare ? previous : null} />
      </PageSection>
      <TippersOverview onAll={() => onSource("tips")} />
      {data.granularity === "day" ? (
        <StoodOut
          days={data.buckets.map((b) => ({ date: b.key, value: b.net, post: bucketPost(b) }))}
          hours={data.payHours}
          hoursOf="pay"
          format={money}
        />
      ) : null}
      <Calendar tz={tz} since={data.lifetime.since} />
      <TopPosts
        title={t("earningsView.topEarned", { defaultValue: "Posts that earned the most" })}
        posts={data.topContent.filter((c) => !c.post?.deleted).map((c) => ({
          tokenId: c.tokenId, name: c.post?.name, postType: c.post?.postType, value: c.net,
          onPress: () => onPost(c.tokenId, !!c.post?.mine),
        }))}
        format={money}
      />
      <PageSection title={t("earningsView.breakdown", { defaultValue: "Breakdown" })}>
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
      <PageSection title={t("earnings.whereFrom", { defaultValue: "Where it came from" })}>
        <SourceMix data={data} onPick={onSource} />
      </PageSection>
      <PageSection
        title={data.granularity === "month" ? t("earnings.byMonthSources", { defaultValue: "Earned per month, by source" }) : t("earnings.byDaySources", { defaultValue: "Earned per day, by source" })}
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
              <Text style={styles.rowTitle} numberOfLines={1}>{c.post?.name?.trim() || t("fractions.postNumber", { id: c.tokenId })}</Text>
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

/** "@nick got a tip": the move behind an affiliate payment, in one line. */
function affiliateMove(t: TFunction, aff: EarningsAffiliate): string {
  const name = personHandle(aff.payer, personName(aff.payer) || shortWallet(aff.payer.address));
  switch (aff.kind) {
    case "tip": return t("earnings.affTip", { defaultValue: "{{name}} got a tip", name });
    case "ppv": return t("earnings.affPpv", { defaultValue: "{{name}} got a pay-per-view unlock", name });
    case "arcade": return t("earnings.affArcade", { defaultValue: "{{name}} got an arcade payment", name });
    case "book": return t("earnings.affBook", { defaultValue: "{{name}} sold a book chapter", name });
    case "agent": return t("earnings.affAgent", { defaultValue: "{{name}} paid an agent fee", name });
    default: return t("earnings.affOther", { defaultValue: "A payment by {{name}}", name });
  }
}

function TxRow({ tx, first, onOpen }: { tx: EarningsTx; first: boolean; onOpen: (link: NonNullable<ReturnType<typeof earningPostLink>>) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const aff = tx.affiliate ?? null;
  const link = earningPostLink(tx);
  const who = tx.from ? personHandle(tx.from, personName(tx.from)) : null;
  const what = aff
    ? [affiliateMove(t, aff), aff.post?.name].filter(Boolean).join(" · ")
    : [tx.post?.name || tx.note, who].filter(Boolean).join(" · ");
  let when = tx.at;
  try {
    when = new Date(tx.at).toLocaleString(appLocale() || "en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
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
          {/* An affiliate payment has no fee or holder cut of its own; the fee
              it was cut from is shown below instead of two zero rows. */}
          {aff ? null : line(t("earnings.fees", { defaultValue: "Riftn fees" }), `${tx.fee ? "−" : ""}${money(tx.fee)}`)}
          {aff ? null : line(t("earnings.holders", { defaultValue: "To fraction holders" }), `${tx.holders ? "−" : ""}${money(tx.holders)}`)}
          {line(t("earnings.net", { defaultValue: "Net" }), money(tx.net), true)}
          {aff ? line(t("earnings.affFrom", { defaultValue: "From" }), affiliateMove(t, aff)) : null}
          {aff?.post ? line(t("earnings.affPost", { defaultValue: "Post" }), aff.post.name || `#${aff.post.tokenId}`) : null}
          {aff ? line(t("earnings.affFee", { defaultValue: "Riftn's fee" }), money(aff.fee)) : null}
          {aff
            ? line(
                t("earnings.affShare", { defaultValue: "Your share" }),
                aff.tier === 1
                  ? t("earnings.affShareL1", { defaultValue: "{{pct}}% (you invited them)", pct: aff.ratePct })
                  : t("earnings.affShareL2", { defaultValue: "{{pct}}% (invited by someone you invited)", pct: aff.ratePct }),
              )
            : null}
          {line(t("earnings.paidTo", { defaultValue: "Paid to" }), tx.paidTo === "wallet" ? t("earnings.paidWallet", { defaultValue: "Your wallet" }) : t("earnings.paidBalance", { defaultValue: "Your Tokens balance" }))}
          {line(t("earnings.reference", { defaultValue: "Reference" }), tx.id)}
          {link ? (
            <Pressable onPress={() => onOpen(link)} accessibilityRole="link" hitSlop={6} style={styles.viewPost} testID="earning-view-post">
              <Text style={[styles.link, { textDecorationLine: "underline" }]}>
                {link.kind === "post" ? t("earnings.viewPost", { defaultValue: "View post" }) : t("earnings.viewSale", { defaultValue: "View fraction sale" })}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** The Transactions chips: the six the page is read by, then the rarer ones. */
const TX_FILTERS: EarningFilter[] = ["tips", "ppv", "subscriptions", "ads", "fractions", "affiliate", "shop", "bounties", "storage", "rewards"];
const BREAKDOWN: EarningFilter[] = ["tips", "ppv", "subscriptions", "ads", "fractions", "affiliate"];
/** Distinct hues so the pie reads without the legend; same order as BREAKDOWN, then Other. Same as web. */
const PIE = ["#60a5fa", "#f472b6", "#a78bfa", "#fbbf24", "#34d399", "#fb923c", "#a1a1aa"];

function filterLabel(t: TFunction, f: EarningFilter): string {
  return f === "fractions" ? t("earnings.srcFractions", { defaultValue: "Fractions" }) : sourceLabel(t, f);
}

/** What one category covers: a line under the chips once it is picked. */
function filterHint(t: TFunction, f: EarningFilter): string {
  switch (f) {
    case "tips": return t("earnings.hintTips", { defaultValue: "Tips people sent on your posts, lives and profile." });
    case "ppv": return t("earnings.hintPpv", { defaultValue: "People who paid to unlock your pay-per-view posts." });
    case "subscriptions": return t("earnings.hintSubscriptions", { defaultValue: "People who subscribe to you." });
    case "ads": return t("earnings.hintAds", { defaultValue: "Your share of the ads shown on your posts." });
    case "fractions": case "fractionSales": case "fractionShares": return t("earnings.hintFractions", { defaultValue: "Fractions you sold, and your share of what the ones you hold earn." });
    case "affiliate": return t("earnings.hintAffiliate", { defaultValue: "What you earn from people you invited." });
    case "shop": return t("earnings.hintShop", { defaultValue: "Orders from your shop." });
    case "bounties": return t("earnings.hintBounties", { defaultValue: "Bounties you were paid for." });
    case "storage": return t("earnings.hintStorage", { defaultValue: "Rewards for running a storage node." });
    default: return t("earnings.hintRewards", { defaultValue: "Other rewards Riftn paid you." });
  }
}

/** Filled slice from `from` to `to` (0-1, clockwise from 12) on a 42x42 box. Same as web. */
function pieSlice(from: number, to: number): string {
  // A full circle has no arc between its two ends, so it stops a hair short.
  const end = Math.min(to, from + 0.9999);
  const at = (f: number) => {
    const a = 2 * Math.PI * f - Math.PI / 2;
    return `${(21 + 20 * Math.cos(a)).toFixed(3)} ${(21 + 20 * Math.sin(a)).toFixed(3)}`;
  };
  return `M21 21L${at(from)}A20 20 0 ${end - from > 0.5 ? 1 : 0} 1 ${at(end)}Z`;
}

/** Category, payment count, amount: the two numbers sit in their own left-aligned columns. */
function BreakdownLine({ label, payments, amount, dot, muted, strong, sub, info }: {
  label: string;
  payments: string;
  amount: string;
  dot?: string;
  muted?: boolean;
  strong?: boolean;
  /** Indented under the line it belongs to. */
  sub?: boolean;
  /** This line opens more detail when pressed. */
  info?: boolean;
}) {
  const text = [styles.bdText, muted && { color: MUTED, fontSize: 12 }, strong && { fontWeight: "700" as const }];
  return (
    <View style={[styles.bdLine, sub && { minHeight: 28 }]}>
      <View style={styles.bdName}>
        {dot ? <View style={[styles.bdDot, { backgroundColor: dot }]} /> : sub ? <View style={styles.bdDot} /> : null}
        <Text style={[text, { flexShrink: 1 }]} numberOfLines={sub ? 2 : 1}>{label}</Text>
        {info ? <Icon name="Info" size={14} color={MUTED} /> : null}
      </View>
      <Text style={[text, styles.bdCount]} numberOfLines={1}>{payments}</Text>
      <Text style={[text, styles.bdAmount]} numberOfLines={1}>{amount}</Text>
    </View>
  );
}

/** One line per category in two left-aligned columns, then a filled pie. Pressing Fractions splits it into sold and held. */
function Breakdown({ summary, onPick }: { summary: EarningsSummary; onPick: (f: EarningFilter) => void }) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState(false);
  const by = new Map(summary.sources.map((s) => [s.source, s]));
  const sum = (srcs: readonly EarningSource[]) => srcs.reduce((a, s) => ({ gross: a.gross + (by.get(s)?.gross ?? 0), count: a.count + (by.get(s)?.count ?? 0) }), { gross: 0, count: 0 });
  const rows: { id: EarningFilter | "other"; gross: number; count: number }[] = BREAKDOWN.map((f) => ({ id: f, ...sum(filterSources(f)!) }));
  const named = new Set(BREAKDOWN.flatMap((f) => filterSources(f)!));
  const other = sum(summary.sources.map((s) => s.source).filter((s) => !named.has(s)));
  if (other.gross > 0 || other.count > 0) rows.push({ id: "other", ...other });
  const total = rows.reduce((a, r) => a + Math.max(0, r.gross), 0);
  const payments = rows.reduce((a, r) => a + r.count, 0);
  const sales = sum(["fractionSales"]);
  const held = sum(["fractionShares"]);
  let start = 0;
  const slices = rows.map((r) => {
    const from = start;
    if (total > 0) start += Math.max(0, r.gross) / total;
    return { from, to: start };
  });
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 16 }} testID="earnings-breakdown">
      <View>
        <BreakdownLine muted label="" payments={t("earnings.colPayments", { defaultValue: "Payments" })} amount={tokensWord()} />
        {rows.map((r, i) => {
          const splits = r.id === "fractions" && r.count > 0;
          return (
            <React.Fragment key={r.id}>
              <Pressable
                disabled={r.id === "other"}
                onPress={() => { if (splits) setDetail((v) => !v); else if (r.id !== "other") onPick(r.id); }}
                accessibilityRole="button"
                accessibilityState={splits ? { expanded: detail } : undefined}
              >
                <BreakdownLine
                  dot={PIE[i]}
                  label={r.id === "other" ? t("earnings.srcOther", { defaultValue: "Other" }) : filterLabel(t, r.id)}
                  payments={formatCount(r.count)}
                  amount={money(r.gross)}
                  info={splits}
                />
              </Pressable>
              {splits && detail ? (
                <View testID="earnings-fractions-detail">
                  <BreakdownLine sub muted label={sourceLabel(t, "fractionSales")} payments={formatCount(sales.count)} amount={money(sales.gross)} />
                  <BreakdownLine sub muted label={sourceLabel(t, "fractionShares")} payments={formatCount(held.count)} amount={money(held.gross)} />
                </View>
              ) : null}
            </React.Fragment>
          );
        })}
        <View style={styles.rowLine}>
          <BreakdownLine strong label={t("earnings.breakdownTotal", { defaultValue: "Total" })} payments={formatCount(payments)} amount={money(total)} />
        </View>
      </View>
      <Svg width={128} height={128} viewBox="0 0 42 42" style={{ alignSelf: "center" }} accessibilityLabel={t("earnings.pieLabel", { defaultValue: "Share of earnings by category" })}>
        <Circle cx={21} cy={21} r={20} fill="rgba(255,255,255,0.1)" />
        {slices.map((s, i) => (s.to > s.from ? <Path key={rows[i].id} d={pieSlice(s.from, s.to)} fill={PIE[i]} /> : null))}
      </Svg>
    </View>
  );
}

function Transactions({ range, tz, source, setSource, summary, onOpen }: { onOpen: React.ComponentProps<typeof TxRow>["onOpen"]; range: EarningsRangeQuery; tz: string; source: EarningFilter | null; setSource: (s: EarningFilter | null) => void; summary: EarningsSummary }) {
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
      {!source ? <Breakdown summary={summary} onPick={setSource} /> : null}
      <PageTabs
        size="sm"
        // Every type stays in view: the row wraps instead of scrolling sideways.
        wrap
        value={(source === "fractionSales" || source === "fractionShares" ? "fractions" : source ?? "all") as string}
        onChange={(id) => setSource(id === "all" ? null : (id as EarningFilter))}
        tabs={[{ id: "all", label: t("earnings.allSourcesShort", { defaultValue: "All" }) }, ...TX_FILTERS.map((f) => ({ id: f, label: filterLabel(t, f) }))]}
        style={{ paddingHorizontal: 16, paddingTop: 16 }}
      />
      {source ? <Text testID="earning-hint" style={[styles.rowMeta, { fontSize: 13, paddingHorizontal: 16, paddingTop: 4 }]}>{filterHint(t, source)}</Text> : null}
      {source ? <Text style={[styles.rowMeta, { paddingHorizontal: 16, paddingTop: 8 }]}>{t("earnings.txCount", { n: formatCount(total), defaultValue: "{{n}} payments" })}</Text> : null}
      {list.isLoading ? (
        <PageContentSkeleton section count={5} style={{ paddingVertical: 12 }} />
      ) : list.isLoadingError ? (
        <View style={{ padding: 16 }}><KitButton variant="quiet" label={t("common.retry", { defaultValue: "Retry" })} onPress={() => list.refetch()} /></View>
      ) : items.length ? (
        <View style={{ marginTop: 4 }}>{items.map((tx, i) => <TxRow key={tx.id} tx={tx} first={i === 0} onOpen={onOpen} />)}</View>
      ) : (
        <Text style={[styles.emptyLine, { padding: 16 }]}>{t("earnings.txEmpty", { defaultValue: "No payments match." })}</Text>
      )}
      {list.hasNextPage ? (
        // Pressed by hand: the CSV button is under this list and has to stay in reach.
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
      contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET, paddingTop: 4 }}
      showsVerticalScrollIndicator={false}
      refreshControl={<DeHubRefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} tintColor={theme.colors.accent} />}
    >
      <PageSection
        title={t("audienceWeeks.title")}
        action={q.data?.weeks?.length ? <Text style={styles.rowMeta}>{t("audienceWeeks.last7")}</Text> : undefined}
      >
        {q.isLoading ? (
          <PageContentSkeleton section shape="figures" count={3} style={{ paddingHorizontal: 0 }} />
        ) : (
          <AudienceWeeks data={q.data} failed={q.isError} onRetry={() => void q.refetch()} />
        )}
      </PageSection>
      <CommandSections parts={["engagement", "stats"]} />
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
  const route = useRoute<any>();
  const [tab, setTab] = useState<Tab>(route.params?.initialTab ?? "overview");
  const [preset, setPreset] = useState<Preset>("30");
  const [custom, setCustom] = useState({ from: daysAgo(29), to: localDay(new Date()) });
  const [source, setSource] = useState<EarningFilter | null>(null);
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
    { id: "supporters" as const, label: t("supporters.tab", { defaultValue: "Supporters" }) },
    { id: "insights" as const, label: t("earningsInsights.tab", { defaultValue: "Insights" }) },
    { id: "sources" as const, label: t("earnings.tabSources", { defaultValue: "Sources" }) },
    { id: "posts" as const, label: t("earnings.tabPosts", { defaultValue: "Posts" }) },
    { id: "transactions" as const, label: t("earnings.tabTransactions", { defaultValue: "Transactions" }) },
    { id: "audience" as const, label: t("postStats.audience") },
    { id: "compare" as const, label: t("earnings.tabCompare", { defaultValue: "Compare" }) },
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
  } else if (tab === "supporters") {
    body = <SupportersTab />;
  } else if (tab === "insights") {
    body = <InsightsTab tz={tz} />;
  } else if (tab === "compare") {
    body = (
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET, paddingTop: 4 }} showsVerticalScrollIndicator={false}>
        <EarningsComparisonCard />
      </ScrollView>
    );
  } else {
    body = (
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET, paddingTop: 4 }}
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
        {data?.previousRange || data?.range.all ? (
          <ScenePane edge><View style={styles.toolbar}>
            <Text style={[styles.rowMeta, { flex: 1 }]} numberOfLines={2}>
              {data?.previousRange
                ? t("earnings.comparedWith", { from: shortDay(data.previousRange.from), to: shortDay(data.previousRange.to), defaultValue: "Compared with {{from}} – {{to}}" })
                : t("earnings.sinceStart", { defaultValue: "Everything since your first payment" })}
            </Text>
          </View></ScenePane>
        ) : null}
        {isLoading ? (
          <PageContentSkeleton shape="figures" count={6} />
        ) : !data ? (
          <PageEmpty
            icon="stats"
            title={t("common.failedToLoad")}
            action={<KitButton variant="quiet" label={t("common.retry")} onPress={() => refetch()} />}
          />
        ) : tab === "overview" ? (
          <Overview data={data} previous={previous.data ?? null} compare={compare} onCompare={setCompare} onSource={openSource} tz={tz} onPost={(id, mine) => (mine
            ? navigation.navigate(ScreenNames.PostInfo, { tokenId: String(id) })
            : navigation.navigate(ScreenNames.FeedDetail, { postId: String(id) }))} onWallet={() => navigation.navigate(ScreenNames.Dpay, { initialTab: "wallet" })} />
        ) : tab === "sources" ? (
          <Sources data={data} onSource={openSource} onFractions={() => navigation.navigate(ScreenNames.FractionEarnings)} />
        ) : tab === "posts" ? (
          <Posts data={data} onPost={(id) => navigation.navigate(ScreenNames.PostInfo, { tokenId: String(id) })} />
        ) : (
          <Transactions range={range} tz={tz} source={source} setSource={setSource} summary={data}
            onOpen={(link) => (link.kind === "post"
              ? navigation.navigate(ScreenNames.FeedDetail, { postId: String(link.tokenId) })
              : navigation.navigate(ScreenNames.PostInfo, { tokenId: String(link.tokenId), tab: "ownership" }))}
          />
        )}
        {data?.truncated ? (
          <Text style={[styles.note, { textAlign: "center" }]}>{t("earnings.truncated", { defaultValue: "Showing the latest 20K payments. Pick a shorter range for the rest." })}</Text>
        ) : null}
        {data ? (
          <ScenePane style={{ marginTop: 10 }} openStyle={{ paddingHorizontal: 4 }}>
            <Text style={styles.counted}>
              {t("earnings.howCounted", { defaultValue: "Counted from your payment history: transfers, refunds, deposits and staking are not earnings. Amounts are in Tokens; the CSV has every payment to 6 decimals." })}{" "}
              <Text style={styles.link} onPress={() => navigation.navigate(ScreenNames.MyWeek)}>{t("earnings.viewsLink", { defaultValue: "Views and likes: Your week" })}</Text>
            </Text>
          </ScenePane>
        ) : null}
        {/* The spreadsheet export sits under the note that describes it,
            not above the content where it pushed everything down. */}
        {data ? (
          <View style={{ alignSelf: "flex-start" }}>
            <View style={styles.csv}>
              <KitButton variant="quiet" label={t("earnings.downloadCsv", { defaultValue: "Download CSV" })} disabled={exporting} onPress={exportCsv} />
            </View>
          </View>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("earnings.title", { defaultValue: "Earnings" })}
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
  customRow: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 8 },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  hero: { color: "#FFFFFF", fontSize: 30, fontWeight: "700", lineHeight: 38, marginTop: 2 },
  change: { color: MUTED, fontSize: 12, fontWeight: "600", marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexGrow: 1, flexBasis: "45%", minWidth: 0, gap: 2, paddingVertical: 6 },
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
  mixBar: { flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", gap: 2, marginBottom: 8, backgroundColor: "rgba(255,255,255,0.1)" },
  mixRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  mixLead: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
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
  viewPost: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
  bdLine: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 12 },
  bdName: { flex: 1.4, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  bdDot: { width: 10, height: 10, borderRadius: 5 },
  bdText: { color: "#FFFFFF", fontSize: 13, fontVariant: ["tabular-nums"] },
  bdCount: { flex: 1, textAlign: "left" },
  bdAmount: { flex: 1.1, textAlign: "left" },
  linkRow: { paddingHorizontal: 16, paddingVertical: 12 },
  link: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  csv: { alignItems: "flex-start", paddingHorizontal: 16, paddingTop: 12 },
  note: { color: MUTED, fontSize: 12, lineHeight: 17, paddingHorizontal: 16, paddingTop: 12 },
  counted: { color: MUTED, fontSize: 12, lineHeight: 17, paddingHorizontal: 12 },
  pressed: { opacity: 0.85 },
});
