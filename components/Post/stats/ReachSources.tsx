/**
 * Post Info > Reach: the picked date range by post type. Impressions, views,
 * then plays + watch time (video, audio) or post opens + read time + read to
 * the end (text, photo), new viewers, and "Where views came from". Same card
 * as web's ReachSources; fed by the reach beacon (services/viewSource.service.ts)
 * and watch/read time (libs/watch-time.ts, libs/read-time.ts).
 */
import React, { useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useTranslation } from "react-i18next";
import { formatPostDate } from "../../../i18n/post-timestamp";
import type { PostStats } from "../../../services/post-stats.service";
import Icon from "../../ui/Icon";
import { StatTile, StatsCard, TileGrid, fmt, fmtDuration, s } from "./StatsParts";
import { defaultCustomDays, reachWindow, shiftDay, sourceRows, type CustomDays, type StatsRange } from "../../../libs/reach-sources";

export { sourceRows };

export type ReachRangeId = StatsRange;

function NewChip() {
  const { t } = useTranslation();
  return (
    <View style={{ backgroundColor: "#FFFFFF", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, alignSelf: "center" }}>
      <Text style={{ color: "#000000", fontSize: 9, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.4 }}>{t("postStats.new")}</Text>
    </View>
  );
}

/** "45s", "12m", "3.4h": total time spent, short. */
function fmtTotal(seconds: number, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (seconds < 60) return t("postStats.secondsShort", { n: Math.round(seconds) });
  if (seconds < 3600) return t("postStats.minutesShort", { n: Math.round(seconds / 60) });
  return t("postStats.hoursShort", { n: fmt(Math.round(seconds / 360) / 10) });
}

/** One end of a custom range: day back, the date (tap for a calendar), day forward. */
export function DayStepper({ label, value, min, max, onChange }: { label: string; value: string; min: string; max: string; onChange: (d: string) => void }) {
  const { i18n } = useTranslation();
  const [picking, setPicking] = useState(false);
  const shown = formatPostDate(new Date(`${value}T12:00:00Z`), i18n.language, { day: "numeric", month: "short" });
  const step = (by: number) => {
    const next = shiftDay(value, by);
    if (next >= min && next <= max) onChange(next);
  };
  const onPick = (_e: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS !== "ios") setPicking(false);
    if (!picked) return;
    const d = new Date(Date.UTC(picked.getFullYear(), picked.getMonth(), picked.getDate())).toISOString().slice(0, 10);
    onChange(d < min ? min : d > max ? max : d);
  };
  const arrow = (dir: -1 | 1, disabled: boolean) => (
    <Pressable onPress={() => step(dir)} disabled={disabled} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${label} ${dir < 0 ? "-1" : "+1"}`}>
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.3 : 1 }}>
        <Icon name={dir < 0 ? "ChevronLeft" : "ChevronRight"} size={18} color="#FFFFFF" />
      </View>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={s.tileLabel}>{label}</Text>
      <View style={[s.tile, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 2, paddingHorizontal: 2 }]}>
        {arrow(-1, value <= min)}
        <Pressable onPress={() => Platform.OS !== "web" && setPicking(p => !p)} accessibilityRole="button" style={{ flex: 1 }}>
          <Text style={[s.strong, { textAlign: "center", fontSize: 14 }]} numberOfLines={1}>{shown}</Text>
        </Pressable>
        {arrow(1, value >= max)}
      </View>
      {picking ? (
        <DateTimePicker
          value={new Date(`${value}T12:00:00Z`)}
          mode="date"
          display={Platform.OS === "ios" ? "inline" : "default"}
          minimumDate={new Date(`${min}T00:00:00Z`)}
          maximumDate={new Date(`${max}T23:59:59Z`)}
          onChange={onPick}
        />
      ) : null}
    </View>
  );
}

export default function ReachSources({ stats, range, custom: shared, onCustom }: {
  stats: Pick<PostStats, "sources" | "engaged" | "daily">;
  range: ReachRangeId;
  /** The custom range, when the screen keeps one across tabs. */
  custom?: CustomDays;
  onCustom?: (next: CustomDays) => void;
}) {
  const { t, i18n } = useTranslation();
  const days = stats.daily?.days ?? [];
  const [own, setOwn] = useState<CustomDays>(() => defaultCustomDays(days));
  const custom = shared ?? own;
  const setCustom = (next: CustomDays | ((c: CustomDays) => CustomDays)) => {
    const value = typeof next === "function" ? next(custom) : next;
    (onCustom ?? setOwn)(value);
  };
  const w = useMemo(() => reachWindow(stats, range, custom), [stats, range, custom]);
  const sources = stats.sources;
  if (!sources || !w) return null;
  const r = w.reach;
  const e = w.engaged;
  const kind = stats.engaged?.kind ?? null;
  const reading = kind === "read";
  const rows = sourceRows(r.bySource || {});
  const dateOpts = { day: "numeric", month: "short", year: "numeric" } as const;
  const since = formatPostDate(new Date(sources.since), i18n.language, dateOpts);
  const dayLabel = (d: string) => formatPostDate(new Date(`${d}T12:00:00Z`), i18n.language, { day: "numeric", month: "short" });
  const title = range === "all"
    ? t("postStats.rangeTitleAll")
    : range === "24h"
      ? t("postStats.range24hTitle")
      : range === "custom"
        ? t("postStats.rangeTitleCustom", { from: dayLabel(custom.from), to: dayLabel(custom.to) })
        : t("postStats.rangeTitleDays", { n: range });
  const fade = (i: number) => Math.max(0.25, 1 - i * 0.2);
  const readSince = reading && stats.engaged?.since ? formatPostDate(new Date(stats.engaged.since), i18n.language, dateOpts) : null;
  const noSessions = !e || e.sessions <= 0;
  const first = days[0] ?? custom.from;
  const lastDay = days[days.length - 1] ?? custom.to;

  return (
    <>
      {range === "custom" && days.length ? (
        <View style={{ flexDirection: "row", gap: 8 }} testID="reach-custom">
          <DayStepper label={t("postStats.customFrom")} value={custom.from} min={first} max={custom.to} onChange={(from) => setCustom(c => ({ ...c, from }))} />
          <DayStepper label={t("postStats.customTo")} value={custom.to} min={custom.from} max={lastDay} onChange={(to) => setCustom(c => ({ ...c, to }))} />
        </View>
      ) : null}

      <StatsCard title={title} aside={t("postStats.countingSince", { date: since })}>
        <TileGrid cols={2}>
          <StatTile
            label={t("postStats.impressions")}
            value={<Text>{fmt(r.impressions)}</Text>}
            sub={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={s.sub}>{t("postStats.impressionsSub")}</Text>
                <NewChip />
              </View>
            }
          />
          <StatTile
            label={t("postStats.viewsTracked")}
            value={fmt(r.views)}
            sub={r.impressions > 0
              ? t("postStats.viewRate", { pct: Math.min(100, Math.round((r.views / r.impressions) * 100)) })
              : t("postStats.inThisRange")}
          />
          {kind ? (
            <StatTile
              label={reading ? t("postStats.postOpens") : t("postStats.plays")}
              value={fmt(e?.sessions ?? 0)}
              sub={reading ? t("postStats.postOpensSub") : t("postStats.playsSub")}
            />
          ) : null}
          {w.people != null ? (
            <StatTile label={t("postStats.rangeViewers")} value={fmt(w.people)} sub={t("postStats.inThisRange")} />
          ) : null}
          {kind ? (
            <StatTile
              label={reading ? t("postStats.readTime") : t("postStats.watchTime")}
              value={noSessions ? "–" : fmtDuration(e!.avgSeconds)}
              sub={noSessions
                ? (readSince ? t("postStats.countingSince", { date: readSince }) : t("postStats.inThisRange"))
                : t(reading ? "postStats.avgPerOpen" : "postStats.avgPerPlay", { total: fmtTotal(e!.seconds, t as never) })}
            />
          ) : null}
          {kind ? (
            <StatTile
              label={reading ? t("postStats.readToEnd") : t("postStats.finished")}
              value={noSessions ? "–" : `${e!.finishedPct}%`}
              sub={reading ? t("postStats.readToEndSub") : t("postStats.finishedSub")}
            />
          ) : null}
        </TileGrid>
      </StatsCard>

      <StatsCard title={t("postStats.whereFrom")}>
        {rows.length ? (
          <View style={{ gap: 12 }} testID="reach-sources">
            <View style={[s.track, { gap: 2 }]}>
              {rows.map((row, i) => (
                <View key={row.key} style={{ height: "100%", width: `${Math.max(row.pct, 1)}%`, backgroundColor: "#FFFFFF", opacity: fade(i) }} />
              ))}
            </View>
            <View style={{ gap: 8 }}>
              {rows.map((row, i) => (
                <View key={row.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={[s.legendDot, { width: 8, height: 8, borderRadius: 4, opacity: fade(i) }]} />
                  <Text style={[s.muted, { flex: 1, fontSize: 14, color: "rgba(255,255,255,0.8)" }]} numberOfLines={1}>{t(`postStats.source.${row.key}`)}</Text>
                  <Text style={s.sub}>{fmt(row.n)}</Text>
                  <Text style={[s.strong, { width: 44, textAlign: "right", fontSize: 14, fontVariant: ["tabular-nums"] }]}>{row.pct}%</Text>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <Text style={s.sub}>{t("postStats.whereFromEmpty", { date: since })}</Text>
        )}
      </StatsCard>
    </>
  );
}
