/**
 * The lively half of the two Earnings screens (money on EarningsScreen, views,
 * likes and tips on MyWeekScreen): the lines on what stood out, the month
 * calendar with a day you can open, and the posts that did best. Web has the
 * same pieces in src/components/app/earnings/EarningsHighlights.tsx.
 */
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { DeHubLoader } from "../DeHubLoader";
import { PageSection } from "../page/PageKit";
import { FractionArt } from "../Fractions/FractionTile";
import type { ChartMark, ChartPin } from "../charts/TrendChart";
import { appLocale } from "../../libs/date.util";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { RTL_ALIGN, useRtlRows } from "../../libs/rtl-rows";
import {
  activeDays, bestDay, busiestHour, hasPicture, monthDays, peakIndexes, shiftMonth, swingMarks, timesText, weekdayInsight, weekdayOf, type DayValue,
} from "../../libs/earnings-insights";

export interface HighlightPost { tokenId: number; name?: string | null; postType?: string | null }
export interface HighlightDay extends DayValue { post?: HighlightPost | null }

const MUTED = "#A1A1AA";
const INK = "#FFFFFF";

export function dayText(day: string, opts: Intl.DateTimeFormatOptions): string {
  try {
    return new Date(`${day}T12:00:00Z`).toLocaleDateString(appLocale() || "en", { ...opts, timeZone: "UTC" });
  } catch {
    return day;
  }
}
/** 2024-01-01 was a Monday. */
export const weekdayName = (w: number, weekday: "narrow" | "short" | "long") => dayText(`2024-01-0${w + 1}`, { weekday });
export function hourText(hour: number): string {
  try {
    return new Date(Date.UTC(2024, 0, 1, hour)).toLocaleTimeString(appLocale() || "en", { hour: "numeric", timeZone: "UTC" }).replace(/\s/g, "\u00a0");
  } catch {
    return `${hour}:00`;
  }
}

export function PostPicture({ post }: { post: HighlightPost }) {
  return <FractionArt compact tokenId={String(post.tokenId)} title={post.name} postType={post.postType} />;
}

/** Pictures for the highest points of the chart, far enough apart not to touch. */
export function chartPins(points: Array<{ value: number; post?: HighlightPost | null }>): ChartPin[] {
  return peakIndexes(points.map((p) => p.value), (i) => !!points[i].post)
    .map((index) => ({ index, node: <PostPicture post={points[index].post!} /> }));
}

/** Spikes and dips on a per-day graph, each with its reason, and the shaded usual range. */
export function useSwings(days: HighlightDay[]): { marks: ChartMark[]; usual: readonly [number, number] | null } {
  const { t } = useTranslation();
  const { marks, usual } = swingMarks(days.map((d) => d.value));
  return {
    usual,
    marks: marks.map(({ index, up, pct }) => {
      const post = days[index].post?.name?.trim();
      const note = up
        ? t("earningsInsights.spike", { defaultValue: "{{times}} your usual day", times: timesText(pct) })
        : t("earningsInsights.dip", { defaultValue: "{{pct}}% below your usual day", pct: Math.abs(pct) });
      return { index, up, note: up && post ? `${note}. ${t("earningsView.bestDayPost", { defaultValue: 'Mostly from "{{post}}"', post })}` : note };
    }),
  };
}

/** The key under a graph with a shaded usual range. */
export function UsualKey() {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  return (
    <View style={[styles.usual, rtl && styles.reverse]}>
      <View style={styles.usualSwatch} />
      <Text style={styles.sub}>{t("earningsInsights.usualRange", { defaultValue: "Your usual range" })}</Text>
    </View>
  );
}

function Bars({ values, hot }: { values: number[]; hot: number[] }) {
  const max = Math.max(...values, 1e-9);
  return (
    <View style={styles.bars}>
      {values.map((v, i) => (
        <View key={i} style={[styles.bar, { height: Math.max(3, (v / max) * 36), opacity: hot.includes(i) ? 1 : 0.3 }]} />
      ))}
    </View>
  );
}

function Fact({ lead, title, body, end, first }: { lead: React.ReactNode; title: string; body: string; end: React.ReactNode; first: boolean }) {
  const rtl = useRtlRows();
  return (
    <View style={[styles.fact, !first && styles.line, rtl && styles.reverse]}>
      <View style={styles.lead}>{lead}</View>
      <View style={styles.main}>
        <Text style={[styles.title, rtl && RTL_ALIGN]}>{title}</Text>
        <Text style={[styles.sub, rtl && RTL_ALIGN]} numberOfLines={2}>{body}</Text>
      </View>
      {end}
    </View>
  );
}

/** Best day, best weekday and busiest hour. Each line needs enough data to be true; with none, nothing shows. */
export function StoodOut({ days, hours, hoursOf, format }: {
  days: HighlightDay[];
  hours?: number[] | null;
  /** What happens in `hours`: people paying or people watching. */
  hoursOf: "pay" | "watch";
  format: (n: number) => string;
}) {
  const { t } = useTranslation();
  const { active } = activeDays(days);
  const best = active >= 2 ? (bestDay(days) as HighlightDay | null) : null;
  const week = weekdayInsight(days);
  const hour = busiestHour(hours, hoursOf === "pay" ? 5 : 20);
  if (!best && !week && !hour) return null;
  const total = days.reduce((a, d) => a + d.value, 0);
  const postName = best?.post?.name?.trim();
  return (
    <PageSection title={t("earningsView.stoodOut", { defaultValue: "What stood out" })}>
      {best ? (
        <Fact
          first
          lead={best.post ? <PostPicture post={best.post} /> : <Icon name="CalendarDays" size={20} color={INK} />}
          title={t("earningsView.bestDay", { defaultValue: "{{day}} was your best day", day: dayText(best.date, { weekday: "long", day: "numeric", month: "short" }) })}
          body={postName
            ? t("earningsView.bestDayPost", { defaultValue: 'Mostly from "{{post}}"', post: postName })
            : t("earningsView.bestDayShare", { defaultValue: "{{pct}}% of this period", pct: Math.round((best.value / total) * 100) })}
          end={<Text style={styles.value}>{format(best.value)}</Text>}
        />
      ) : null}
      {week ? (
        <Fact
          first={!best}
          lead={<Icon name="CalendarDays" size={20} color={INK} />}
          title={week.best === "weekend"
            ? t("earningsView.weekend", { defaultValue: "Weekends are your best days" })
            : t("earningsView.weekday", { defaultValue: "{{day}} is your best day of the week", day: weekdayName(week.best, "long") })}
          body={t("earningsView.above", { defaultValue: "{{pct}}% above your usual day", pct: week.above })}
          end={<Bars values={week.averages} hot={week.best === "weekend" ? [5, 6] : [week.best]} />}
        />
      ) : null}
      {hour ? (
        <Fact
          first={!best && !week}
          lead={<Icon name="Clock" size={20} color={INK} />}
          title={hoursOf === "pay"
            ? t("earningsView.payHour", { defaultValue: "Most people pay around {{time}}", time: hourText(hour.hour) })
            : t("earningsView.watchHour", { defaultValue: "Most people watch around {{time}}", time: hourText(hour.hour) })}
          body={t("earningsView.hourTip", { defaultValue: "Post a little before to catch them" })}
          end={<Bars values={hour.blocks} hot={[hour.hot]} />}
        />
      ) : null}
    </PageSection>
  );
}

/** Pictures per month: only the best days, so they read as the best days. */
const PICTURE_DAYS = 6;

/**
 * One month, a cell per day, shaded by how good the day was; the best days show
 * their post. The best day is open to start with, a tap opens another.
 */
export function EarningsCalendar({ month, onMonth, today, firstMonth = "2023-01", days, loading, failed, onRetry, format, formatCell, renderDay }: {
  month: string;
  onMonth: (month: string) => void;
  today: string;
  firstMonth?: string;
  /** The month's days so far. */
  days: HighlightDay[] | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  format: (n: number) => string;
  /** Short enough for a 40pt cell. */
  formatCell: (n: number) => string;
  /** What brought the open day in. */
  renderDay: (day: HighlightDay) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const [picked, setPicked] = useState<string | null>(null);
  const by = new Map((days ?? []).map((d) => [d.date, d]));
  const best = bestDay(days ?? []);
  const open = by.get(picked ?? "") ?? (best ? by.get(best.date) : undefined);
  const max = best?.value ?? 0;
  const pictured = new Set((days ?? [])
    .filter((d) => d.value > 0 && d.post && hasPicture(d.post.postType))
    .sort((a, b) => b.value - a.value).slice(0, PICTURE_DAYS).map((d) => d.date));
  const all = monthDays(month);
  const slots: Array<string | null> = [...new Array<null>(weekdayOf(all[0])).fill(null), ...all];
  while (slots.length % 7) slots.push(null);
  const weeks = Array.from({ length: slots.length / 7 }, (_, i) => slots.slice(i * 7, i * 7 + 7));
  const { active, streak } = activeDays(days ?? []);
  const first = month <= firstMonth;
  const last = month >= today.slice(0, 7);
  const go = (by: number) => { setPicked(null); onMonth(shiftMonth(month, by)); };

  const cell = (date: string) => {
    const d = by.get(date);
    const value = d?.value ?? 0;
    const future = date > today;
    const photo = pictured.has(date);
    const words = (
      <>
        <Text style={[styles.cellDay, future && { opacity: 0.4 }]}>{Number(date.slice(8))}</Text>
        {value > 0 ? <Text style={styles.cellValue} numberOfLines={1}>{formatCell(value)}</Text> : null}
        {open?.date === date ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.picked]} /> : null}
      </>
    );
    return (
      <Pressable
        key={date}
        disabled={future || !d}
        onPress={() => setPicked(date)}
        accessibilityRole="button"
        accessibilityState={{ selected: open?.date === date, disabled: future || !d }}
        accessibilityLabel={`${dayText(date, { weekday: "long", day: "numeric", month: "long" })}: ${format(value)}`}
        style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
      >
        {photo ? (
          <KeepDarkScope>
            <View style={StyleSheet.absoluteFill}><PostPicture post={d!.post!} /></View>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.5)" }]} />
            {words}
          </KeepDarkScope>
        ) : (
          <>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: INK, opacity: value > 0 ? 0.08 + 0.26 * (value / max) : 0.04 }]} />
            {words}
          </>
        )}
      </Pressable>
    );
  };

  return (
    <PageSection
      title={dayText(`${month}-15`, { month: "long", year: "numeric" })}
      action={(
        <View style={styles.nav}>
          <Pressable onPress={() => go(-1)} disabled={first} style={[styles.navKey, first && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel={t("earningsView.prevMonth", { defaultValue: "Previous month" })}>
            <Icon name="ChevronLeft" size={20} color={INK} />
          </Pressable>
          <Pressable onPress={() => go(1)} disabled={last} style={[styles.navKey, last && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel={t("earningsView.nextMonth", { defaultValue: "Next month" })}>
            <Icon name="ChevronRight" size={20} color={INK} />
          </Pressable>
        </View>
      )}
    >
      <View style={styles.week}>
        {/* Arabic's short names are the full words, so they get one letter. */}
        {Array.from({ length: 7 }, (_, w) => <Text key={w} style={styles.weekday} numberOfLines={1}>{weekdayName(w, rtl ? "narrow" : "short")}</Text>)}
      </View>
      {weeks.map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((date, j) => (date ? cell(date) : <View key={`gap${j}`} style={styles.gap} />))}
        </View>
      ))}
      {loading ? <View style={styles.center}><DeHubLoader size={40} /></View> : failed ? (
        <View style={styles.failed}>
          <Text style={styles.sub}>{t("earningsView.loadFailed", { defaultValue: "Couldn't load this month" })}</Text>
          <Pressable onPress={onRetry} hitSlop={12} accessibilityRole="button"><Text style={styles.title}>{t("common.retry", { defaultValue: "Retry" })}</Text></Pressable>
        </View>
      ) : max <= 0 ? (
        <Text style={[styles.sub, styles.facts, rtl && RTL_ALIGN]}>{t("earningsView.emptyMonth", { defaultValue: "Nothing in this month yet." })}</Text>
      ) : (
        <>
          <View style={[styles.facts, styles.factsRow, rtl && styles.reverse]}>
            <Text style={styles.sub}>{t("earningsView.activeDays", { defaultValue: "Active days: {{n}} of {{total}}", n: active, total: days!.length })}</Text>
            <Text style={styles.sub}>{t("earningsView.streak", { defaultValue: "Longest streak: {{n}}", n: streak })}</Text>
          </View>
          {open ? (
            <View style={styles.open}>
              <View style={[styles.openHead, rtl && styles.reverse]}>
                <Text style={[styles.title, { flexShrink: 1 }]}>{dayText(open.date, { weekday: "long", day: "numeric", month: "long" })}</Text>
                <Text style={styles.value}>{format(open.value)}</Text>
              </View>
              {open.value > 0 ? renderDay(open) : <Text style={[styles.sub, rtl && RTL_ALIGN]}>{t("earningsView.emptyDay", { defaultValue: "Nothing on this day." })}</Text>}
            </View>
          ) : null}
        </>
      )}
    </PageSection>
  );
}

/** One line of an open day: a post (or a money source) and what it brought in. */
export function DayRow({ post, title, sub, value, onPress }: { post?: HighlightPost | null; title: string; sub?: string; value: string; onPress?: () => void }) {
  const rtl = useRtlRows();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} style={({ pressed }) => [styles.dayRow, rtl && styles.reverse, pressed && styles.pressed]}>
      <View style={styles.thumb}>{post ? <PostPicture post={post} /> : <Icon name="CalendarDays" size={16} color={INK} />}</View>
      <View style={styles.main}>
        <Text style={[styles.title, rtl && RTL_ALIGN]} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={[styles.sub, rtl && RTL_ALIGN]} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Text style={styles.value}>{value}</Text>
    </Pressable>
  );
}

/** The four best posts as pictures. */
export function TopPosts({ title, posts, format }: { title: string; posts: Array<HighlightPost & { value: number; onPress?: () => void }>; format: (n: number) => string }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const shown = posts.filter((p) => p.value > 0).slice(0, 4);
  if (!shown.length) return null;
  return (
    <PageSection title={title}>
      <View style={styles.posts}>
        {shown.map((p) => (
          <Pressable key={p.tokenId} onPress={p.onPress} disabled={!p.onPress} accessibilityRole="button" style={({ pressed }) => [styles.post, pressed && styles.pressed]}>
            <View style={styles.postArt}><PostPicture post={p} /></View>
            <Text style={[styles.sub, { marginTop: 6 }, rtl && RTL_ALIGN]} numberOfLines={1}>{p.name?.trim() || t("fractions.postNumber", { id: p.tokenId })}</Text>
            <Text style={[styles.value, rtl && RTL_ALIGN]} numberOfLines={1}>{format(p.value)}</Text>
          </Pressable>
        ))}
        {Array.from({ length: 4 - shown.length }, (_, i) => <View key={`gap${i}`} style={styles.post} />)}
      </View>
    </PageSection>
  );
}

const styles = StyleSheet.create({
  reverse: { flexDirection: "row-reverse" },
  pressed: { opacity: 0.85 },
  main: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: INK, fontSize: 14, fontWeight: "600", lineHeight: 19 },
  sub: { color: MUTED, fontSize: 12, lineHeight: 16 },
  value: { color: INK, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  fact: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.1)" },
  lead: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.05)" },
  usual: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  usualSwatch: { width: 16, height: 10, borderRadius: 2, backgroundColor: INK, opacity: 0.15 },
  bars: { width: 84, height: 36, flexDirection: "row", alignItems: "flex-end", gap: 3 },
  bar: { flex: 1, borderRadius: 2, backgroundColor: INK },
  nav: { flexDirection: "row", marginVertical: -12 },
  navKey: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row", gap: 6, marginBottom: 6 },
  weekday: { flex: 1, color: MUTED, fontSize: 12, textAlign: "center" },
  gap: { flex: 1 },
  cell: { flex: 1, minWidth: 0, height: 46, borderRadius: 8, overflow: "hidden" },
  cellDay: { position: "absolute", left: 6, top: 3, color: INK, fontSize: 11, lineHeight: 14 },
  cellValue: { position: "absolute", right: 5, bottom: 3, color: INK, fontSize: 12, fontWeight: "700", lineHeight: 15, fontVariant: ["tabular-nums"] },
  picked: { borderRadius: 8, borderWidth: 2, borderColor: INK },
  center: { alignItems: "center", paddingVertical: 16 },
  failed: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6 },
  facts: { marginTop: 6 },
  factsRow: { flexDirection: "row", flexWrap: "wrap", columnGap: 12 },
  open: { marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.1)" },
  openHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 6 },
  dayRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  thumb: { width: 36, height: 36, borderRadius: 8, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.05)" },
  posts: { flexDirection: "row", gap: 8 },
  post: { flex: 1, minWidth: 0 },
  postArt: { width: "100%", aspectRatio: 1, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
});
