import { tokenLabel } from '../../../libs/token-label';
/**
 * Full post stats on the creator's own Post Info screen. Every number that
 * can be told apart is split into members (signed in) and signed out. Same
 * sections as web's PostStatsPanel.
 */
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../../navigation/ScreenNames";
import PageContentSkeleton from "../../common/PageContentSkeleton";
import { useTranslation } from "react-i18next";
import { formatPostDate } from "../../../i18n/post-timestamp";
import { useQuery } from "@tanstack/react-query";
import PersonAvatar from "../../common/PersonAvatar";
import { getAvatarUrl } from "../../../libs/misc";
import { getBestTimes, type PostStats, type PostWatchSummary } from "../../../services/post-stats.service";
import { DIGITAL_PURCHASES_ENABLED } from "../../../config/storefront";
import { usePostStats } from "./PostStatsSheet";
import ReachSources, { DayStepper } from "./ReachSources";
import { defaultCustomDays, rangeForDays, type StatsRange } from "../../../libs/reach-sources";
import { lastIndexes, previousSlice, shiftDay, windowIndexes, type DayWindow } from "../../../libs/chart-compare";
import { ChartChange, CompareToggle, TrendChart } from "../../charts/TrendChart";
import EarningsDashboard from "./EarningsDashboard";
import Icon from "../../ui/Icon";
import AudienceWeeks from "./AudienceWeeks";
import { asReaction, reactionMeta } from "../../../libs/reactions";
import { BadgeBreakdown, SplitBar, StatTile, StatsCard, TileGrid, VsUsual, fmt, fmtDuration, s } from "./StatsParts";
import { personName } from "../../../libs/person-name";
import { cdnImage } from "../../../libs/cdnImage";
import SmartImage from "../../common/SmartImage";
import { spanText } from "../../../libs/short-span";

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const HOURS = ["00", "03", "06", "09", "12", "15", "18", "21"];
// Product names, the same in every language.
const DEVICE_NAMES = { ios: "iPhone", android: "Android", web: "Web" } as const;

/** The UTC week grid moved into the viewer's own time zone, in 3-hour blocks. */
function localBlocks(grid: number[][]): number[][] {
  const offsetH = -new Date().getTimezoneOffset() / 60;
  const out = Array.from({ length: 7 }, () => new Array(8).fill(0));
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      const wrapped = ((Math.round(d * 24 + h + offsetH) % 168) + 168) % 168;
      out[Math.floor(wrapped / 24)][Math.floor((wrapped % 24) / 3)] += grid[d]?.[h] ?? 0;
    }
  }
  return out;
}

function WatchRow({ label, w }: { label: string; w: PostWatchSummary | null }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "baseline" }}>
      <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{label}</Text>
      <Text style={[s.muted, s.strong, { width: 64, textAlign: "right" }]}>{w ? fmt(w.plays) : "0"} <Text style={s.sub}>{t("postStats.playsLower")}</Text></Text>
      <Text style={[s.muted, s.strong, { width: 44, textAlign: "right" }]}>{w ? fmtDuration(w.avgSeconds) : "–"}</Text>
      <Text style={[s.muted, s.strong, { width: 52, textAlign: "right" }]}>{w ? `${w.finishedPct}%` : "–"}</Text>
    </View>
  );
}

export type StatsPart = "all" | "overview" | "reach" | "audience" | "earnings";
export type { StatsRange };

const sum = (list: number[]) => list.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

/** "weighted · 33 people": what the big number above it is, and the people behind it. */
function weightedPeople(t: (k: string, o?: any) => string, people: number): string {
  return t("postStats.weightedPeople", { n: fmt(people) });
}

/**
 * The picked date range. Overview shows viewers and likes with a per-day
 * chart; Earnings shows only the tips, so the two tabs never repeat each other.
 * Each total carries its change against the same number of days just before.
 */
function RangeSummary({ daily, postedAt, range, custom, onCustom, part }: {
  daily: NonNullable<PostStats["daily"]>;
  postedAt: string;
  range: StatsRange;
  custom: DayWindow;
  onCustom: (w: DayWindow) => void;
  part: "overview" | "earnings";
}) {
  const { t, i18n } = useTranslation();
  const [compare, setCompare] = useState(false);
  const days = daily.days ?? [];
  const len = Math.max(days.length, daily.signedIn?.length ?? 0);
  const [start, end] = range === "custom"
    ? (windowIndexes(days, custom) ?? ([len, len] as [number, number]))
    : lastIndexes(len, range === "all" ? null : range === "24h" ? 1 : Number(range));
  // The series starts on the post's own first day when the post is younger
  // than it, so the days before that were truly zero rather than unknown.
  const padBefore = !!days[0] && days[0] <= postedAt.slice(0, 10);
  const cut = (list?: number[]) => (list ?? []).slice(start, end);
  const before = (list?: number[]) => (range === "all" ? null : previousSlice(list ?? [], start, end, padBefore));
  const signedIn = cut(daily.signedIn);
  const signedOut = cut(daily.signedOut);
  const views = sum(signedIn) + sum(signedOut);
  const prevIn = before(daily.signedIn);
  const prevOut = before(daily.signedOut);
  const prevViews = prevIn && prevOut ? sum(prevIn) + sum(prevOut) : null;
  const likers = sum(cut(daily.likes));
  const likes = daily.likesWeighted ? Math.max(likers, sum(cut(daily.likesWeighted))) : likers;
  const prevLikersList = before(daily.likes);
  const prevLikesList = daily.likesWeighted ? before(daily.likesWeighted) : prevLikersList;
  const prevLikes = prevLikersList ? Math.max(sum(prevLikersList), prevLikesList ? sum(prevLikesList) : 0) : null;
  const tips = sum(cut(daily.tips));
  const prevTipsList = before(daily.tips);
  const prevTips = prevTipsList ? sum(prevTipsList) : null;
  const olderThanSeries = Date.now() - new Date(postedAt).getTime() > 90 * 86_400_000;
  const shortDay = (d: string) => formatPostDate(new Date(`${d}T12:00:00Z`), i18n.language, { day: "numeric", month: "short" });
  const longDay = (d: string) => formatPostDate(new Date(`${d}T12:00:00Z`), i18n.language, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const title = range === "all"
    ? t("postStats.rangeTitleAll")
    : range === "custom"
      ? t("postStats.rangeTitleCustom", { from: shortDay(custom.from), to: shortDay(custom.to) })
      : t("postStats.rangeTitleDays", { n: range });
  const note = range === "all" && olderThanSeries ? <Text style={s.sub}>{t("postStats.range90Note")}</Text> : null;
  const noHistory = range !== "all" && prevViews == null ? <Text style={s.sub}>{t("charts.noPrevious")}</Text> : null;
  const first = days[0] ?? custom.from;
  const lastDay = days[days.length - 1] ?? custom.to;
  const picker = range === "custom" && days.length ? (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <DayStepper label={t("postStats.customFrom")} value={custom.from} min={first} max={custom.to} onChange={(from) => onCustom({ ...custom, from })} />
      <DayStepper label={t("postStats.customTo")} value={custom.to} min={custom.from} max={lastDay} onChange={(to) => onCustom({ ...custom, to })} />
    </View>
  ) : null;
  if (part === "earnings") {
    return (
      <StatsCard title={title} aside={t("postStats.rangeTotals")}>
        {picker}
        <StatTile label={t("postStats.rangeTips")} coin value={tips.toLocaleString()} sub={<ChartChange now={tips} before={prevTips} format={(n) => n.toLocaleString()} size={11} />} />
        {note}
      </StatsCard>
    );
  }
  const dayList = days.slice(start, end);
  const span = end - start;
  return (
    <StatsCard title={title} aside={t("postStats.rangeTotals")}>
      {picker}
      <TileGrid cols={2}>
        <StatTile label={t("postStats.rangeViewers")} value={fmt(views)} sub={<ChartChange now={views} before={prevViews} format={fmt} size={11} />} />
        <StatTile
          label={t("postInfo.likes")}
          value={fmt(likes)}
          sub={(
            <View style={{ gap: 2 }}>
              {daily.likesWeighted ? <Text style={s.sub}>{weightedPeople(t, likers)}</Text> : null}
              <ChartChange now={likes} before={prevLikes} format={fmt} size={11} />
            </View>
          )}
        />
      </TileGrid>
      {views > 0 && signedIn.length > 1 ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Text style={s.muted}>{t("postStats.perDayChart")}</Text>
            {range !== "all" ? <CompareToggle on={compare} onChange={setCompare} disabled={prevViews == null} /> : null}
          </View>
          <TrendChart
            height={96}
            label={title}
            format={fmt}
            parts={[t("postStats.members"), t("postStats.visitors")]}
            points={signedIn.map((v, i) => ({
              tick: dayList[i] ? shortDay(dayList[i]) : "",
              title: dayList[i] ? longDay(dayList[i]) : "",
              values: [v, signedOut[i] ?? 0],
            }))}
            previous={compare && prevIn && prevOut ? prevIn.map((v, i) => v + (prevOut[i] ?? 0)) : null}
            previousTitles={compare ? dayList.map((d) => longDay(shiftDay(d, -span))) : undefined}
          />
        </>
      ) : views === 0 ? (
        <Text style={s.muted}>{t("postStats.rangeNoData")}</Text>
      ) : null}
      {noHistory}
      {note}
    </StatsCard>
  );
}

/** Total time like "42h 10m", "12m" or "40s". */
function fmtTotalTime(seconds: number): string {
  const sec = Math.max(0, Math.round(seconds || 0));
  if (sec < 60) return spanText({ second: sec });
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? spanText({ hour: h, minute: m }) : spanText({ minute: m });
}

/**
 * Overview's top card: the post itself and the six numbers a creator wants
 * first, so nobody has to open other tabs to know how it did.
 */
function AtAGlance({ data, views, post }: { data: PostStats; views?: number; post?: { title?: string | null; imageUrl?: string | null } }) {
  const { t, i18n } = useTranslation();
  const { reach, engagement, followers, money, usual } = data;
  const reactors = engagement.likers ?? engagement.likes;
  // Every action counts: reactions, comments, saves, reposts, quotes, shares.
  const actions = reactors + engagement.comments + (engagement.saves || 0) + (engagement.reposts || 0) + (engagement.quotes || 0)
    + (engagement.shares ? engagement.shares.signedIn + engagement.shares.signedOut : 0);
  const rate = reach.people > 0 ? (actions / reach.people) * 100 : 0;
  const earned = (money.tips || 0) + (money.ppvRevenue || 0);
  const posted = formatPostDate(new Date(data.postedAt), i18n.language, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <StatsCard title={t("postStats.atAGlance")}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {post?.imageUrl ? <SmartImage source={{ uri: cdnImage(post.imageUrl, { width: 56 }) }} style={{ width: 56, height: 56, borderRadius: 8 }} contentFit="cover" /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          {post?.title ? <Text style={[s.muted, s.strong, { fontSize: 14, lineHeight: 19 }]} numberOfLines={2}>{post.title}</Text> : null}
          <Text style={s.sub}>{t("postStats.postedOn", { date: posted })}</Text>
        </View>
      </View>
      <TileGrid cols={2}>
        <StatTile label={t("postStats.totalViews")} value={fmt(Math.max(views ?? 0, reach.plays))} sub={weightedPeople(t, reach.people)} />
        <StatTile label={t("postStats.uniqueReach")} value={fmt(reach.people)} sub={<VsUsual value={reach.people} usual={usual?.people} />} />
        <StatTile label={t("postStats.peopleReacted")} value={fmt(reactors)} sub={engagement.likers != null ? t("postStats.weightedLikes", { n: fmt(engagement.likes) }) : undefined} />
        <StatTile label={t("postStats.engagementRate")} value={`${rate >= 10 ? Math.round(rate) : rate.toFixed(1)}%`} sub={t("postStats.engagementRateSub")} />
        <StatTile label={t("postStats.newFollowers")} value={`+${fmt(followers.gained)}`} sub={t("postStats.afterWatching")} />
        <StatTile label={t("postInfo.comments")} value={fmt(engagement.comments)} sub={<VsUsual value={engagement.comments} usual={usual?.comments} />} />
      </TileGrid>
      {DIGITAL_PURCHASES_ENABLED ? (
        <StatTile label={t("postStats.totalEarned")} coin value={earned.toLocaleString()} sub={t("postStats.totalEarnedSub")} />
      ) : null}
    </StatsCard>
  );
}

/** Plain words on what each number counts. Tap to open. */
function HowCounted({ opens = false }: { opens?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const rows = ["howViews", "howWeighted", opens ? "howOpens" : "howPlays", "howLikes", "howWatch", "howTaps", "howTips", "howDays"];
  return (
    <View style={s.card}>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={s.cardHead}>
          <Text style={s.cardTitle}>{t("postStats.howCounted")}</Text>
          <Icon name={open ? "ChevronUp" : "ChevronDown"} size={16} color="#a1a1aa" />
        </View>
      </Pressable>
      {open ? rows.map((k) => <Text key={k} style={[s.muted, { color: "rgba(255,255,255,0.7)", lineHeight: 18 }]}>{t(`postStats.${k}`)}</Text>) : null}
    </View>
  );
}

// Post data is cached by token. A placeholder or a previous viewer's
// isOwner flag alone must never unlock the iOS earnings breakdown.
export function canReadCreatorEarnings(viewer: string, minter: string, isPlaceholder: boolean) {
  return !isPlaceholder && !!viewer && viewer.toLowerCase() === minter.toLowerCase();
}

export default function PostStatsSection({ tokenId, views, post, part = "all", range = "30", canReadEarnings = DIGITAL_PURCHASES_ENABLED }: {
  tokenId: string | number;
  /** Title and picture for the Overview's post preview. */
  post?: { title?: string | null; imageUrl?: string | null };
  /** The post's view count, the same number its card shows. */
  views?: number;
  /** Which Post Info tab this is drawn on; "all" stacks every card. */
  part?: StatsPart;
  /** Read-only access to the creator's Earnings tab, independent of checkout. */
  canReadEarnings?: boolean;
  /** Date range for the per-day numbers. */
  range?: StatsRange;
}) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const { data, isLoading } = usePostStats(tokenId);
  // One custom range for Overview and Reach, so switching tabs keeps it.
  const [pickedDays, setPickedDays] = useState<DayWindow | null>(null);
  const best = useQuery({ queryKey: ["post-stats-best-times"], queryFn: getBestTimes, staleTime: 10 * 60_000, retry: false, enabled: part === "all" || part === "audience" });
  const show = (...parts: StatsPart[]) => part === "all" || parts.includes(part);

  if (part === "earnings" && !canReadEarnings) return null;
  if (isLoading) return <PageContentSkeleton section shape="figures" count={4} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />;
  if (!data) return null;

  const { reach, engagement, watching, followers, money, usual, hourly } = data;
  const custom = pickedDays ?? defaultCustomDays(data.daily?.days ?? []);
  const hourLabel = (i: number, opts: Intl.DateTimeFormatOptions) =>
    formatPostDate(new Date(new Date(hourly.start).getTime() + i * 3_600_000), i18n.language, opts);
  const total = hourly.signedIn.map((v, i) => v + (hourly.signedOut[i] ?? 0));
  const peakIdx = total.indexOf(Math.max(...total));
  const peakAt = new Date(new Date(hourly.start).getTime() + peakIdx * 3_600_000);
  const watch = watching.all;
  const devicesTotal = data.devices.ios + data.devices.android + data.devices.web;
  const blocks = best.data && best.data.total > 0 ? localBlocks(best.data.grid) : null;
  const blockMax = blocks ? Math.max(1, ...blocks.flat()) : 1;
  let bestCell: [number, number] | null = null;
  if (blocks) {
    for (let d = 0; d < 7; d++) for (let b = 0; b < 8; b++) if (!bestCell || blocks[d][b] > blocks[bestCell[0]][bestCell[1]]) bestCell = [d, b];
  }
  const day = (d: number) => t(`postStats.day.${DAY_KEYS[d]}`);
  const likers = engagement.likers ?? null;
  const playable = !!data.duration || ["video", "audio", "music", "live"].includes(String(data.postType || ""));
  const likeBoost = likers != null ? Math.max(0, engagement.likes - likers) : 0;
  const viewBoost = Math.max(0, reach.badgeWeight || 0);
  // Photo posts, or anything someone has saved a picture of.
  const downloads = engagement.downloads && (data.postType === "feed-images" || engagement.downloads.people > 0) ? engagement.downloads : null;
  const inOut = (v: { signedIn: number; signedOut: number }) => t("postStats.inOut", { in: fmt(v.signedIn), out: fmt(v.signedOut) });

  return (
    <View style={{ gap: 16 }} testID="post-stats-section">
      {part === "overview" && data.tested ? (
        <Pressable onPress={() => navigation.navigate(ScreenNames.PostTest, { tokenId: String(tokenId) })} accessibilityRole="button">
          <View style={[s.card, { flexDirection: "row", alignItems: "center", paddingVertical: 13 }]}>
            <Icon name="FlaskConical" size={18} color="#FFFFFF" />
            <Text style={{ flex: 1, color: "#FFFFFF", fontSize: 14, fontWeight: "500" }}>{t("postTest.results")}</Text>
            <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.6)" />
          </View>
        </Pressable>
      ) : null}
      {part === "overview" ? <AtAGlance data={data} views={views} post={post} /> : null}

      {part === "earnings" && data.earnings ? (
        <EarningsDashboard earnings={data.earnings} range={rangeForDays(range)} people={reach.people} />
      ) : data.daily && (part === "overview" || part === "earnings") ? (
        <RangeSummary
          daily={data.daily}
          postedAt={data.postedAt}
          range={part === "overview" && range !== "24h" ? range : rangeForDays(range)}
          custom={custom}
          onCustom={setPickedDays}
          part={part}
        />
      ) : null}

      {show("reach") ? (
      <>
      {part === "reach" && data.sources ? <ReachSources stats={data} range={range} custom={custom} onCustom={setPickedDays} /> : null}
      <StatsCard title={t("postStats.reach")}>
        <TileGrid cols={3}>
          {views != null ? (
            <StatTile label={t("postInfo.views")} value={fmt(Math.max(views, reach.plays))} sub={weightedPeople(t, reach.people)} />
          ) : (
            <StatTile label={t("postStats.people")} value={fmt(reach.people)} sub={<VsUsual value={reach.people} usual={usual?.people} />} />
          )}
          <StatTile label={t("postStats.members")} value={fmt(reach.signedIn)} sub={t("postStats.signedIn")} />
          <StatTile label={t("postStats.visitors")} value={fmt(reach.signedOut)} sub={t("postStats.noAccount")} />
          <StatTile label={t(playable ? "postStats.plays" : "postStats.opens")} value={fmt(reach.plays)} sub={t("postStats.withRepeats", { n: fmt(reach.repeats) })} />
          <StatTile label={t(playable ? "postStats.playsMembers" : "postStats.opensMembers")} value={fmt(reach.playsSignedIn)} />
          <StatTile label={t(playable ? "postStats.playsVisitors" : "postStats.opensVisitors")} value={fmt(reach.playsSignedOut)} />
        </TileGrid>
        {downloads ? (
          <StatTile label={t("postStats.downloads")} value={fmt(downloads.people)} sub={t("postStats.downloadsSub")} />
        ) : null}
      </StatsCard>

      <StatsCard title={t("postStats.whoSawIt")} aside={t("postStats.byBadge")}>
        <BadgeBreakdown badges={data.badges} signedOut={reach.signedOut} />
      </StatsCard>

      <StatsCard
        title={t("postStats.first48")}
        aside={total[peakIdx] > 0 ? t("postStats.peak", { time: formatPostDate(peakAt, i18n.language, { weekday: "short", hour: "numeric" }), n: fmt(total[peakIdx]) }) : undefined}
      >
        <TrendChart
          height={96}
          label={t("postStats.first48")}
          format={fmt}
          parts={[t("postStats.members"), t("postStats.visitors")]}
          points={hourly.signedIn.map((v, i) => ({
            tick: hourLabel(i, { weekday: "short", hour: "numeric" }),
            title: hourLabel(i, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
            values: [v, hourly.signedOut[i] ?? 0],
          }))}
        />
      </StatsCard>

      {data.duration ? (
        <StatsCard title={t("postStats.watching")} aside={fmtDuration(data.duration)}>
          {watch ? (
            <>
              <TileGrid cols={3}>
                <StatTile label={t("postStats.avgWatch")} value={fmtDuration(watch.avgSeconds)} />
                <StatTile label={t("postStats.finished")} value={`${watch.finishedPct}%`} />
                <StatTile
                  label={t("postStats.bigDrop")}
                  value={watch.biggestDropAt != null ? fmtDuration((watch.biggestDropAt / 100) * data.duration) : "–"}
                  sub={watch.biggestDropPct ? t("postStats.leave", { pct: watch.biggestDropPct }) : undefined}
                />
              </TileGrid>
              <StatTile label={t("postStats.totalWatch")} value={fmtTotalTime(watch.avgSeconds * watch.plays)} sub={t("postStats.totalWatchSub", { n: fmt(watch.plays) })} />
              <View style={s.inner}>
                <Text style={s.muted}>{t("postStats.stillWatching")}</Text>
                <TrendChart
                  height={80}
                  label={t("postStats.stillWatching")}
                  format={(v) => `${Math.round(v)}%`}
                  parts={[t("postStats.stillWatching")]}
                  legend={false}
                  marker={watch.biggestDropAt != null ? Math.round(watch.biggestDropAt / 5) : null}
                  points={watch.retention.map((v, i, all) => {
                    const at = fmtDuration(all.length > 1 ? (i / (all.length - 1)) * (data.duration ?? 0) : 0);
                    return { tick: at, title: at, values: [v] };
                  })}
                />
              </View>
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <View style={{ flex: 1 }} />
                  <Text style={[s.sub, { width: 64, textAlign: "right" }]}>{t("postStats.playsLower")}</Text>
                  <Text style={[s.sub, { width: 44, textAlign: "right" }]}>{t("postStats.avg")}</Text>
                  <Text style={[s.sub, { width: 52, textAlign: "right" }]}>{t("postStats.finishedLower")}</Text>
                </View>
                <WatchRow label={t("postStats.members")} w={watching.signedIn} />
                <WatchRow label={t("postStats.visitors")} w={watching.signedOut} />
              </View>
            </>
          ) : (
            <Text style={s.muted}>{t("postStats.noWatchYet")}</Text>
          )}
        </StatsCard>
      ) : null}
      {part === "reach" ? <HowCounted opens={!playable} /> : null}
      </>
      ) : null}

      {show("overview") ? (
      <StatsCard title={t("postStats.engagement")}>
        <TileGrid cols={3}>
          <StatTile label={t("postInfo.likes")}
            value={fmt(engagement.likes)}
            sub={likers != null ? (
              <View style={{ gap: 2 }}>
                <Text style={s.sub}>{weightedPeople(t, likers)}</Text>
                <VsUsual value={engagement.likes} usual={usual?.likes} />
              </View>
            ) : <VsUsual value={engagement.likes} usual={usual?.likes} />}
          />
          <StatTile label={t("postInfo.comments")} value={fmt(engagement.comments)} sub={<VsUsual value={engagement.comments} usual={usual?.comments} />} />
          <StatTile label={t("postStats.saves")} value={fmt(engagement.saves)} sub={<VsUsual value={engagement.saves} usual={usual?.saves} />} />
          <StatTile label={t("postStats.reposts")} value={fmt(engagement.reposts)} sub={<VsUsual value={engagement.reposts} usual={usual?.reposts} />} />
          <StatTile label={t("postStats.quotes")} value={fmt(engagement.quotes)} />
          <StatTile label={t("postInfo.dislikes")} value={fmt(engagement.dislikes)} />
        </TileGrid>
        {likeBoost + viewBoost > 0 ? (
          <StatTile label={t("postStats.badgeBoost")}
            value={t("postStats.badgeBoostValue", { likes: fmt(likeBoost), views: fmt(viewBoost) })}
            sub={t("postStats.badgeBoostSub")}
          />
        ) : null}
        <StatTile label={t("postInfo.likeRatio")} value={`${engagement.likes + engagement.dislikes > 0 ? Math.round((engagement.likes / (engagement.likes + engagement.dislikes)) * 100) : 100}%`} />
        <StatTile label={t("postStats.shares")} value={fmt(engagement.shares.signedIn + engagement.shares.signedOut)} sub={inOut(engagement.shares)} />
        {downloads ? (
          <StatTile label={t("postStats.downloads")} value={fmt(downloads.people)} sub={inOut(downloads)} />
        ) : null}
        <StatTile label={t("postStats.linkClicks")} value={fmt(engagement.linkClicks.signedIn + engagement.linkClicks.signedOut)} sub={inOut(engagement.linkClicks)} />
        <StatTile label={t("postStats.profileTaps")} value={fmt(engagement.profileTaps.signedIn + engagement.profileTaps.signedOut)} sub={inOut(engagement.profileTaps)} />
        {Object.values(engagement.reactions || {}).some((n) => n > 0) ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {Object.entries(engagement.reactions).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([k, n]) => {
              const r = asReaction(k);
              const meta = r ? reactionMeta(r) : null;
              return (
                <View key={k} accessibilityLabel={`${meta?.label ?? k} ${fmt(n)}`} style={[s.tile, { flexGrow: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 10 }]}>
                  <Text style={{ fontSize: 15 }}>{meta ? meta.emoji : k}</Text>
                  <Text style={[s.tileLabel, s.strong]}>{fmt(n)}</Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </StatsCard>
      ) : null}

      {show("audience") ? (
      <StatsCard title={t("audienceWeeks.title")} aside={data.audience?.weeks?.length ? t("audienceWeeks.last7") : undefined}>
        <AudienceWeeks data={data.audience} />
      </StatsCard>
      ) : null}

      {show("audience") ? (
      <StatsCard title={t("postStats.audience")}>
        <StatTile label={t("postStats.newFollowers")} value={`+${fmt(followers.gained)}`} sub={t("postStats.afterWatching")} />
        {followers.viewersWhoFollow + followers.viewersNew > 0 ? (
          <SplitBar left={followers.viewersWhoFollow} percent right={followers.viewersNew} leftLabel={t("postStats.yourFollowers")} rightLabel={t("postStats.newToYou")} />
        ) : null}
        {devicesTotal > 0 ? (
          <View style={{ gap: 6 }}>
            <Text style={s.muted}>{t("postStats.devices")}</Text>
            <View style={[s.track, { gap: 2 }]}>
              <View style={{ height: "100%", backgroundColor: "#FFFFFF", width: `${(data.devices.ios / devicesTotal) * 100}%` }} />
              <View style={{ height: "100%", backgroundColor: "rgba(255,255,255,0.6)", width: `${(data.devices.android / devicesTotal) * 100}%` }} />
              <View style={{ height: "100%", backgroundColor: "rgba(255,255,255,0.3)", width: `${(data.devices.web / devicesTotal) * 100}%` }} />
            </View>
            <View style={s.splitLabels}>
              <Text style={s.muted}>{DEVICE_NAMES.ios} <Text style={s.strong}>{Math.round((data.devices.ios / devicesTotal) * 100)}%</Text></Text>
              <Text style={s.muted}>{DEVICE_NAMES.android} <Text style={s.strong}>{Math.round((data.devices.android / devicesTotal) * 100)}%</Text></Text>
              <Text style={s.muted}>{DEVICE_NAMES.web} <Text style={s.strong}>{Math.round((data.devices.web / devicesTotal) * 100)}%</Text></Text>
            </View>
          </View>
        ) : null}
      </StatsCard>
      ) : null}

      {show("earnings") && money.topSupporters.length ? (
        <StatsCard title={t("postStats.topSupporters")} aside={`${money.tips.toLocaleString()} ${tokenLabel()}`}>
          {money.topSupporters.map((p) => {
            const name = personName(p);
            return (
              <View key={p.address} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <PersonAvatar person={p} uri={getAvatarUrl(p.avatarImageUrl)} size={28} name={name} />
                <Text style={[s.badgeName, { flex: 1, fontSize: 14 }]} numberOfLines={1}>{name}</Text>
                <Text style={[s.badgeCount, { fontSize: 14, width: undefined }]}>{p.amount.toLocaleString()}</Text>
              </View>
            );
          })}
        </StatsCard>
      ) : null}

      {show("audience") && blocks ? (
        <StatsCard title={t("postStats.bestTime")} aside={t("postStats.last30")}>
          <View style={{ gap: 3 }}>
            <View style={{ flexDirection: "row", gap: 3 }}>
              <View style={{ width: 28 }} />
              {HOURS.map((h) => <Text key={h} style={[s.sub, { flex: 1, textAlign: "center", fontSize: 10 }]}>{h}</Text>)}
            </View>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <View key={d} style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
                <Text style={[s.sub, { width: 28, fontSize: 10 }]}>{day(d)}</Text>
                {blocks[d].map((v, b) => {
                  const isBest = !!bestCell && bestCell[0] === d && bestCell[1] === b;
                  return (
                    <View key={b} style={{ flex: 1, height: 16, borderRadius: 4, borderWidth: isBest ? 1.5 : 0, borderColor: "#FFFFFF", padding: isBest ? 1 : 0 }}>
                      <View style={{ flex: 1, borderRadius: 3, backgroundColor: "#FFFFFF", opacity: 0.08 + (v / blockMax) * 0.92 }} />
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
          {bestCell ? (
            <Text style={[s.muted, { color: "rgba(255,255,255,0.7)" }]}>
              {t("postStats.bestTip", { day: day(bestCell[0]), hour: String(bestCell[1] * 3).padStart(2, "0") })}
            </Text>
          ) : null}
        </StatsCard>
      ) : null}
    </View>
  );
}
