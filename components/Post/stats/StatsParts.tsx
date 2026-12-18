/**
 * Small pieces shared by the post stats sheet and the Post Info stats card.
 * Written in the app's dark greys; System Light's colour pass (libs/jsx/tone)
 * flips them, the same as the rest of Post Info.
 */
import { useBadgeTierLabel } from '../../../i18n/badge-tier-label';
import React, { useId } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";
import { useTranslation } from "react-i18next";
import BadgeArtwork from "../../common/BadgeArtwork";
import { badgeImage } from "../../../libs/misc";
import { formatCompactNumber } from "../../../libs/numbers.util";
import { useAppTheme } from "../../../context/ThemeContext";
import type { PostStatsBadge } from "../../../services/post-stats.service";
import { CoinAmount } from "../../common/TokenAmount";

export const fmt = (n: number | null | undefined) => formatCompactNumber(Math.max(0, Math.round(n ?? 0)));

export function fmtDuration(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/** Smallest count worth comparing against the creator's usual post. */
const MIN_COMPARE = 5;

/** "2.3× usual" against the creator's average post. */
export function VsUsual({ value, usual }: { value: number; usual: number | null | undefined }) {
  const { t } = useTranslation();
  if (usual == null || usual <= 0) return null;
  // Tiny numbers make silly ratios (1 save vs a usual of 0.1 reads as "10x").
  // Only compare once this post or the usual reaches a few, and cap at 10+.
  if (Math.max(value, usual) < MIN_COMPARE) return null;
  const ratio = value / usual;
  if (ratio >= 0.9 && ratio <= 1.1) return <Text style={s.sub}>{t("postStats.aboutUsual")}</Text>;
  const up = ratio > 1;
  return (
    <Text style={[s.sub, { color: up ? "#34D399" : "#F87171", fontWeight: "600" }]}>
      {up ? "▲" : "▼"} {t("postStats.timesUsual", { ratio: ratio > 10 ? "10+" : ratio >= 9.95 ? "10" : ratio.toFixed(1) })}
    </Text>
  );
}

export function StatTile({ label, value, sub, style, icon, coin }: { label: string; value: React.ReactNode; sub?: React.ReactNode; style?: StyleProp<ViewStyle>; icon?: string; /** Value is a token amount: show it with the gold coin beside it. */ coin?: boolean }) {
  return (
    <View style={[s.tile, style]}>
      {icon ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={{ fontSize: 13, lineHeight: 15 }}>{icon}</Text>
          <Text style={[s.tileLabel, { flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{label}</Text>
        </View>
      ) : (
        <Text style={s.tileLabel}>{label}</Text>
      )}
      {coin ? (
        <CoinAmount amount={value} size={16} style={s.tileValue} />
      ) : (
        <Text style={s.tileValue} numberOfLines={1}>{value}</Text>
      )}
      {sub ? (typeof sub === "string" ? <Text style={s.sub}>{sub}</Text> : sub) : null}
    </View>
  );
}

/** Same card as PostInfoScreen's Section. */
export function StatsCard({ title, aside, children }: { title: string; aside?: string; children: React.ReactNode }) {
  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text style={s.cardTitle}>{title}</Text>
        {aside ? <Text style={s.cardAside}>{aside}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** Rows of tiles, `cols` to a row. */
export function TileGrid({ cols, children }: { cols: number; children: React.ReactNode }) {
  const items = React.Children.toArray(children);
  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return (
    <View style={{ gap: 8 }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          {row.map((item, j) => <View key={j} style={{ flex: 1, minWidth: 0 }}>{item}</View>)}
          {row.length < cols ? Array.from({ length: cols - row.length }, (_, k) => <View key={`f${k}`} style={{ flex: 1 }} />) : null}
        </View>
      ))}
    </View>
  );
}

/** Two-part bar: first share solid, rest faint, labels under it. */
export function SplitBar({ left, right, leftLabel, rightLabel, percent = false }: { left: number; right: number; leftLabel: string; rightLabel: string; /** Show each side as a share of the total instead of a count. */ percent?: boolean }) {
  const total = left + right;
  const pct = total ? Math.round((left / total) * 100) : 0;
  // Right side is 100 minus the left so the two always add up to 100.
  const leftText = percent ? (total ? `${pct}%` : "–") : fmt(left);
  const rightText = percent ? (total ? `${100 - pct}%` : "–") : fmt(right);
  return (
    <View style={{ gap: 6 }}>
      <View style={s.track}>
        <View style={[s.fill, { width: `${pct}%` }]} />
      </View>
      <View style={s.splitLabels}>
        <Text style={s.muted}><Text style={s.strong}>{leftText}</Text> {leftLabel}</Text>
        <Text style={s.muted}><Text style={s.strong}>{rightText}</Text> {rightLabel}</Text>
      </View>
    </View>
  );
}

/**
 * One or two series as an area chart. The second is stacked on the first and
 * drawn fainter, so members + signed out read as one total.
 */
export function AreaChart({ series, height = 72, marker }: { series: number[][]; height?: number; marker?: number | null }) {
  const gradId = `g${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const n = Math.max(0, ...series.map((x) => x.length));
  if (!n) return null;
  const stacked = series.map((_, i) =>
    Array.from({ length: n }, (_, x) => series.slice(0, i + 1).reduce((sum, row) => sum + (row[x] ?? 0), 0)),
  );
  const top = stacked[stacked.length - 1];
  const max = Math.max(1, ...top);
  const w = 300;
  const pad = 3;
  const X = (i: number) => (n === 1 ? w / 2 : (i / (n - 1)) * w);
  const Y = (v: number) => pad + (height - pad * 2) * (1 - v / max);
  const line = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const area = (upper: number[], lower: number[] | null) =>
    `${line(upper)} ${lower ? lower.map((_, i) => { const j = lower.length - 1 - i; return `L${X(j).toFixed(1)} ${Y(lower[j]).toFixed(1)}`; }).join(" ") : `L${w} ${height} L0 ${height}`} Z`;
  const peak = top.indexOf(max);
  const ink = "#FFFFFF";
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={ink} stopOpacity={0.35} />
          <Stop offset="1" stopColor={ink} stopOpacity={0.05} />
        </LinearGradient>
      </Defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <Line key={f} x1={0} x2={w} y1={pad + (height - pad * 2) * f} y2={pad + (height - pad * 2) * f} stroke={ink} strokeOpacity={0.1} strokeWidth={1} />
      ))}
      {stacked.map((upper, i) => (
        <Path key={`a${i}`} d={area(upper, i ? stacked[i - 1] : null)} fill={i ? ink : `url(#${gradId})`} fillOpacity={i ? 0.12 : 1} />
      ))}
      {stacked.map((upper, i) => (
        <Path key={`l${i}`} d={line(upper)} fill="none" stroke={ink} strokeOpacity={i ? 0.45 : 1} strokeWidth={1.8} strokeDasharray={i ? "3 3" : undefined} strokeLinejoin="round" />
      ))}
      {marker != null && marker >= 0 && marker < n ? (
        <Line x1={X(marker)} x2={X(marker)} y1={0} y2={height} stroke={ink} strokeOpacity={0.6} strokeDasharray="2 3" strokeWidth={1} />
      ) : null}
      <Circle cx={X(peak)} cy={Y(max)} r={3} fill={ink} />
    </Svg>
  );
}

export function ChartLegend({ items }: { items: { label: string; faint?: boolean }[] }) {
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      {items.map((it) => (
        <View key={it.label} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ width: 12, height: 2, borderRadius: 1, backgroundColor: "#FFFFFF", opacity: it.faint ? 0.4 : 1 }} />
          <Text style={s.legend}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

// Donut slice shades, strongest first: the stats' white ink at falling
// opacity, so System Light's colour pass flips the chart with the rest.
const SHADES = [1, 0.72, 0.5, 0.34, 0.22, 0.14];
const shade = (i: number) => SHADES[Math.min(i, SHADES.length - 1)];

/** Whole percentages that still add up to 100 (largest remainder first). */
export function percentages(values: number[]): number[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  if (!total) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map((v) => Math.floor(v));
  let left = 100 - out.reduce((sum, v) => sum + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

// A circle of radius 100 / 2π has a circumference of 100, so a slice's dash
// length is simply its share.
const R = 15.9155;

function Donut({ values }: { values: number[] }) {
  const total = values.reduce((sum, v) => sum + v, 0) || 1;
  const gap = values.length > 1 ? 1.5 : 0;
  const ink = "#FFFFFF";
  // Dash offset 25 starts the first slice at 12 o'clock.
  let offset = 25;
  return (
    <Svg width={96} height={96} viewBox="0 0 42 42">
      <Circle cx={21} cy={21} r={R} fill="none" stroke={ink} strokeOpacity={0.08} strokeWidth={6} />
      {values.map((v, i) => {
        const share = (v / total) * 100;
        const dash = Math.max(0.01, share - gap);
        const slice = (
          <Circle
            key={i}
            cx={21}
            cy={21}
            r={R}
            fill="none"
            stroke={ink}
            strokeOpacity={shade(i)}
            strokeWidth={6}
            strokeDasharray={`${dash} ${100 - dash}`}
            strokeDashoffset={offset}
          />
        );
        offset -= share;
        return slice;
      })}
    </Svg>
  );
}

/**
 * Who saw the post, by the badge they held when they first saw it, as shares
 * of everyone it reached: a donut and a legend of percentages. No badge and
 * signed out close the list, so the slices add up to 100%.
 */
export function BadgeBreakdown({ badges, signedOut, limit }: { badges: PostStatsBadge[]; signedOut: number; limit?: number }) {
  const { t } = useTranslation();
  const tierLabel = useBadgeTierLabel();
  const { isLight } = useAppTheme();
  const withBadge = badges.filter((b) => b.tier >= 0);
  const noBadge = badges.find((b) => b.tier < 0)?.people ?? 0;
  const shown = limit ? withBadge.slice(0, limit) : withBadge;
  const folded = limit ? withBadge.slice(limit).reduce((sum, b) => sum + b.people, 0) : 0;
  const rows = [
    ...shown.map((b) => ({ key: `t${b.tier}`, name: b.name ? tierLabel(b.name) : '', image: badgeImage(b.name, isLight ? "light" : "dark"), people: b.people })),
    ...(folded ? [{ key: "other", name: t("postStats.otherBadges"), image: undefined, people: folded }] : []),
    ...(noBadge ? [{ key: "none", name: t("postStats.noBadge"), image: undefined, people: noBadge }] : []),
    ...(signedOut ? [{ key: "out", name: t("postStats.signedOutViewers"), image: undefined, people: signedOut }] : []),
  ].filter((r) => r.people > 0);
  if (!rows.length) return <Text style={s.muted}>{t("postStats.noViewersYet")}</Text>;
  const pct = percentages(rows.map((r) => r.people));
  return (
    <View style={s.donutRow}>
      <Donut values={rows.map((r) => r.people)} />
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        {rows.map((r, i) => (
          <View key={r.key} style={s.badgeRow}>
            <View style={[s.legendDot, { opacity: shade(i) }]} />
            {r.image ? <BadgeArtwork source={r.image} style={{ width: 18, height: 18 }} /> : null}
            <Text style={[s.badgeName, { flex: 1, minWidth: 0 }]} numberOfLines={1}>{r.name}</Text>
            <Text style={s.badgeCount}>{pct[i]}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export const s = StyleSheet.create({
  card: {
    backgroundColor: "rgba(255,255,255,0.05)",
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 12,
  },
  cardHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  cardTitle: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "600" },
  cardAside: { color: "rgba(255,255,255,0.5)", fontSize: 12 },
  inner: { backgroundColor: "rgba(255,255,255,0.05)", borderRadius: 10, padding: 12, gap: 8 },
  tile: { backgroundColor: "rgba(255,255,255,0.05)", borderRadius: 10, padding: 12, gap: 2, flexGrow: 1 },
  tileLabel: { color: "rgba(255,255,255,0.6)", fontSize: 12, lineHeight: 15 },
  tileValue: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", lineHeight: 23, fontVariant: ["tabular-nums"] },
  sub: { color: "rgba(255,255,255,0.5)", fontSize: 11, lineHeight: 14 },
  muted: { color: "rgba(255,255,255,0.6)", fontSize: 12 },
  strong: { color: "#FFFFFF", fontWeight: "700" },
  legend: { color: "rgba(255,255,255,0.6)", fontSize: 11 },
  track: { height: 8, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 999, overflow: "hidden", flexDirection: "row" },
  fill: { height: "100%", backgroundColor: "#FFFFFF", borderRadius: 999 },
  splitLabels: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  donutRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  legendDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#FFFFFF" },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  badgeName: { color: "#FFFFFF", fontSize: 12 },
  badgeCount: { color: "#FFFFFF", fontSize: 12, fontWeight: "600", width: 44, textAlign: "right", fontVariant: ["tabular-nums"] },
});
