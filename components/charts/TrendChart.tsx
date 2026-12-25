/**
 * The one trend chart Stats, Earnings and Post Info share (web has the same
 * one). A line or bars over time, the period before drawn dashed behind it,
 * and a label with each point's numbers while a finger is on the chart (and a
 * moment after). Written in the app's dark ink; System Light's tone pass
 * flips it with the rest of the screen.
 */
import React, { useEffect, useId, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { useKitColors } from "../page/PageKit";
import { formatCount } from "../../libs/format-count";
import { isLightToneOn } from "../../libs/jsx/tone";
import { changeOf } from "../../libs/chart-compare";

export interface TrendPoint {
  /** Short axis label. */
  tick: string;
  /** Full label at the top of the touch label. */
  title: string;
  /** Stacked parts, in the order of `parts`. */
  values: number[];
}

/** A 40pt picture standing on one point of the line. */
export interface ChartPin { index: number; node: React.ReactNode }

/** A spike or dip on the line; `note` says so in the touch label. */
export interface ChartMark { index: number; up: boolean; note: string }

const INK = "#FFFFFF";
/** Green up, red down; darker on System Light, where the pale ones wash out. */
export const changeInk = (up: boolean) => (isLightToneOn() ? (up ? "#047857" : "#B91C1C") : up ? "#34D399" : "#F87171");
/** The arrow dots keep one green, one red and a dark arrow on every theme. */
const MARK_UP = "hsla(158, 64%, 52%, 1)";
const MARK_DOWN = "hsla(0, 91%, 71%, 1)";
const MARK_INK = "hsla(147, 41%, 5%, 1)";
const PAD_TOP = 6;
const PAD_BOTTOM = 2;
/** Room above the line for a pinned 40pt picture and its stem. */
const PAD_PINS = 58;
const PIN = 44;
const MARK = 18;
const TIP_WIDTH = 168;
/** Fill strength of each stacked part, solid first. */
const shade = (k: number) => (k ? (k === 1 ? 0.4 : 0.2) : 1);
/** How long the label stays after the finger lifts. */
const LINGER_MS = 3000;

const pctText = (pct: number) => {
  const a = Math.abs(pct);
  if (a >= 999.5) return "999+";
  return a < 10 ? a.toFixed(1).replace(/\.0$/, "") : String(Math.round(a));
};

/** "▲ +1.2K (12%) vs previous period", or New / Same when a percent means nothing. */
export function ChartChange({ now, before, format = formatCount, size = 12 }: {
  now: number;
  before: number | null | undefined;
  format?: (n: number) => string;
  size?: number;
}) {
  const { t } = useTranslation();
  const c = changeOf(now, before);
  if (!c) return null;
  const muted = [styles.change, { fontSize: size, color: "rgba(255,255,255,0.6)" }];
  if (c.pct == null) return now > 0 ? <Text style={muted}>{t("earnings.newThisPeriod")}</Text> : null;
  if (Math.abs(c.pct) < 0.05) return <Text style={muted}>{t("earnings.same")}</Text>;
  const up = c.abs > 0;
  const abs = `${up ? "+" : "−"}${format(Math.abs(c.abs))}`;
  const pct = pctText(c.pct);
  return (
    <Text
      accessibilityLabel={t("charts.change", { abs, pct })}
      style={[styles.change, { fontSize: size, color: changeInk(up) }]}
      numberOfLines={1}
    >
      {up ? "▲" : "▼"} {abs} ({pct}%)
    </Text>
  );
}

function DashSwatch({ opacity = 0.6, width = 12 }: { opacity?: number; width?: number }) {
  return (
    <Svg width={width} height={2}>
      <Line x1={0} x2={width} y1={1} y2={1} stroke={INK} strokeOpacity={opacity} strokeWidth={2} strokeDasharray="3 2" />
    </Svg>
  );
}

/** Chip that turns the dashed previous-period line on and off. */
export function CompareToggle({ on, onChange, disabled }: { on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const ink = on ? c.activeInk : c.chipInk;
  return (
    <Pressable
      onPress={() => onChange(!on)}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: !!disabled }}
      style={({ pressed }) => ({ opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}
    >
      {/* Fill on the inner view, so the controls pass leaves it alone. */}
      <View style={[styles.chip, { backgroundColor: on ? c.activeBg : c.chipBg, borderWidth: c.isMinimal && !on ? 1 : 0, borderColor: c.hairline }]}>
        <Svg width={14} height={2}>
          <Line x1={0} x2={14} y1={1} y2={1} stroke={ink} strokeWidth={2} strokeDasharray="3 2" />
        </Svg>
        <Text style={[styles.chipLabel, { color: ink }]}>{t("charts.compare")}</Text>
      </View>
    </Pressable>
  );
}

export function TrendChart({
  points,
  parts,
  previous,
  previousTitles,
  format = formatCount,
  height = 120,
  label,
  marker,
  fitMin = false,
  kind = "area",
  legend,
  pins,
  marks,
  usual,
}: {
  points: TrendPoint[];
  /** Names of the stacked parts, same order as each point's `values`. */
  parts: string[];
  /** Totals of the same-length period just before, lined up with `points`. */
  previous?: number[] | null;
  previousTitles?: string[];
  format?: (n: number) => string;
  height?: number;
  label: string;
  /** Index to draw a dotted line at. */
  marker?: number | null;
  /** Start the value axis at the lowest value, for running totals. */
  fitMin?: boolean;
  kind?: "area" | "bars";
  /** Show the legend; on by default when there is more than one line. */
  legend?: boolean;
  /** Pictures standing on points of the line. */
  pins?: ChartPin[];
  /** Spikes and dips, as green and red arrows on the line. */
  marks?: ChartMark[];
  /** The range a usual point falls in, shaded behind the line. */
  usual?: readonly [number, number] | null;
}) {
  const { t } = useTranslation();
  const gradId = `t${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const n = points.length;
  if (!n) return null;
  const bars = kind === "bars";
  const padTop = pins?.length ? PAD_PINS : PAD_TOP;
  const stacked = points.map((p) => p.values.reduce<number[]>((acc, v, i) => [...acc, (acc[i - 1] ?? 0) + (Number.isFinite(v) ? v : 0)], []));
  const depth = Math.max(1, ...stacked.map((s) => s.length));
  const totals = stacked.map((s) => s[s.length - 1] ?? 0);
  const prev = previous ? previous.slice(0, n) : null;
  const drawn = [...totals, ...(prev ?? [])];
  const hi = Math.max(...drawn);
  const lo = fitMin ? Math.min(...drawn) : Math.min(0, ...drawn);
  const max = hi > lo ? hi : lo + 1;
  const w = Math.max(1, width);
  const slot = w / n;
  const X = (i: number) => (bars ? (i + 0.5) * slot : n === 1 ? w / 2 : (i / (n - 1)) * w);
  const Y = (v: number) => padTop + (height - padTop - PAD_BOTTOM) * (1 - (v - lo) / (max - lo));
  const line = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const layer = (k: number) => stacked.map((s) => s[Math.min(k, s.length - 1)] ?? 0);
  const area = (k: number) => {
    const top = layer(k);
    const base = k ? layer(k - 1) : null;
    const back = base
      ? base.map((_, i) => { const j = base.length - 1 - i; return `L${X(j).toFixed(1)} ${Y(base[j]).toFixed(1)}`; }).join(" ")
      : `L${X(n - 1).toFixed(1)} ${height} L${X(0).toFixed(1)} ${height}`;
    return `${line(top)} ${back} Z`;
  };

  const pick = (e: GestureResponderEvent) => {
    if (width <= 0) return;
    const rel = Math.min(1, Math.max(0, e.nativeEvent.locationX / width));
    if (timer.current) clearTimeout(timer.current);
    setActive(bars ? Math.min(n - 1, Math.floor(rel * n)) : Math.round(rel * (n - 1)));
  };
  const release = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setActive(null), LINGER_MS);
  };

  const a = active != null && active < n ? active : null;
  const before = a != null && prev && a < prev.length ? prev[a] : null;
  const peak = totals.indexOf(Math.max(...totals));
  const mid = n > 2 ? Math.floor((n - 1) / 2) : null;
  const showLegend = legend ?? (parts.length > 1 || !!prev);
  const tipLeft = a == null ? 0 : X(a) > w / 2 ? Math.max(0, X(a) - TIP_WIDTH - 10) : Math.min(Math.max(0, w - TIP_WIDTH), X(a) + 10);
  const spoken = (i: number) => `${points[i].title}: ${format(totals[i])}${prev && i < prev.length ? `, ${t("charts.previous")} ${format(prev[i])}` : ""}`;

  return (
    <View>
      <View
        style={{ height }}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={release}
        onResponderTerminate={release}
        onResponderTerminationRequest={() => true}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: spoken(a ?? n - 1) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          const at = a ?? n - 1;
          setActive(Math.min(n - 1, Math.max(0, at + (e.nativeEvent.actionName === "increment" ? 1 : -1))));
        }}
      >
        {width > 0 ? (
          <Svg width={w} height={height} pointerEvents="none">
            <Defs>
              <LinearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={INK} stopOpacity={0.35} />
                <Stop offset="1" stopColor={INK} stopOpacity={0.04} />
              </LinearGradient>
            </Defs>
            {[0.25, 0.5, 0.75].map((f) => (
              <Line key={f} x1={0} x2={w} y1={padTop + (height - padTop - PAD_BOTTOM) * f} y2={padTop + (height - padTop - PAD_BOTTOM) * f} stroke={INK} strokeOpacity={0.1} strokeWidth={1} />
            ))}
            {usual ? (
              <Rect x={0} width={w} y={Y(usual[1])} height={Math.max(2, Y(usual[0]) - Y(usual[1]))} fill={INK} fillOpacity={0.1} />
            ) : null}
            {bars
              ? stacked.map((s, i) => s.map((top, k) => {
                  const base = k ? s[k - 1] : Math.max(lo, 0);
                  const h = Math.max(top > base ? 1.5 : 1, Math.abs(Y(base) - Y(top)));
                  const bw = Math.max(1, Math.min(28, slot * 0.72));
                  return (
                    <Rect key={`b${i}-${k}`} x={X(i) - bw / 2} y={top > base ? Y(top) : Y(base) - h} width={bw} height={h} rx={Math.min(3, bw / 3)}
                      fill={INK} fillOpacity={(a == null || a === i ? 1 : 0.55) * (k ? shade(k) : top > base ? 1 : 0.3)} />
                  );
                }))
              : Array.from({ length: depth }, (_, k) => (
                  <Path key={`a${k}`} d={area(k)} fill={k ? INK : `url(#${gradId})`} fillOpacity={k ? shade(k) * 0.3 : 1} />
                ))}
            {prev && prev.length > 1 ? (
              <Path d={line(prev)} fill="none" stroke={INK} strokeOpacity={0.5} strokeWidth={1.6} strokeDasharray="4 3" strokeLinejoin="round" />
            ) : null}
            {!bars ? Array.from({ length: depth }, (_, k) => (
              <Path key={`l${k}`} d={line(layer(k))} fill="none" stroke={INK} strokeOpacity={k ? 0.45 : 1} strokeWidth={1.8} strokeDasharray={k ? "3 3" : undefined} strokeLinejoin="round" />
            )) : null}
            {marker != null && marker >= 0 && marker < n ? (
              <Line x1={X(marker)} x2={X(marker)} y1={0} y2={height} stroke={INK} strokeOpacity={0.6} strokeDasharray="2 3" strokeWidth={1} />
            ) : null}
            {a != null && !bars ? <Line x1={X(a)} x2={X(a)} y1={0} y2={height} stroke={INK} strokeOpacity={0.25} strokeWidth={1} /> : null}
          </Svg>
        ) : null}
        {width > 0 ? pins?.filter((p) => p.index >= 0 && p.index < n).map((p) => {
          const x = X(p.index);
          const top = Y(totals[p.index]);
          return (
            <View key={p.index} pointerEvents="none" style={[StyleSheet.absoluteFill, a != null && a !== p.index && { opacity: 0.4 }]}>
              <View style={[styles.stem, { left: x - 1, top: top - 10 }]} />
              <View style={[styles.pinDot, { left: x - 4, top: top - 4 }]} />
              {/* The picture stays inside the chart at both ends; the stem keeps the real spot. */}
              <View style={[styles.pin, { left: Math.min(Math.max(0, x - PIN / 2), Math.max(0, w - PIN)), top: top - 52 }]}>
                <View style={styles.pinArt}>{p.node}</View>
              </View>
            </View>
          );
        }) : null}
        {width > 0 ? marks?.filter((m) => m.index >= 0 && m.index < n).map((m) => (
          <View
            key={m.index}
            pointerEvents="none"
            style={[
              styles.mark,
              { left: Math.min(Math.max(0, X(m.index) - MARK / 2), w - MARK), top: Math.min(height - MARK, Y(totals[m.index]) - MARK / 2), backgroundColor: m.up ? MARK_UP : MARK_DOWN },
              a != null && a !== m.index && { opacity: 0.4 },
            ]}
          >
            <Svg width={8} height={7}><Path d={m.up ? "M4 0 L8 7 L0 7 Z" : "M0 0 L8 0 L4 7 Z"} fill={MARK_INK} /></Svg>
          </View>
        )) : null}
        {width > 0 && !bars && !marks?.some((m) => m.index === (a ?? peak)) ? (
          <View pointerEvents="none" style={[styles.dot, { left: X(a ?? peak) - 3, top: Y(totals[a ?? peak]) - 3 }]} />
        ) : null}
        {width > 0 && a != null && before != null && !bars ? (
          <View pointerEvents="none" style={[styles.ring, { left: X(a) - 3, top: Y(before) - 3 }]} />
        ) : null}
        {width > 0 && a != null ? (
          <View pointerEvents="none" style={[styles.tip, { left: tipLeft }]}>
            <Text style={styles.tipTitle} numberOfLines={1}>{points[a].title}</Text>
            {parts.length > 1 ? (
              <>
                {parts.map((name, k) => (
                  <View key={name} style={styles.tipRow}>
                    <View style={[styles.swatch, { opacity: shade(k) }]} />
                    <Text style={[styles.tipText, { flex: 1 }]} numberOfLines={1}>{name}</Text>
                    <Text style={styles.tipValue}>{format(points[a].values[k] ?? 0)}</Text>
                  </View>
                ))}
                <View style={styles.tipRow}>
                  <Text style={[styles.tipText, { flex: 1 }]}>{t("charts.total")}</Text>
                  <Text style={styles.tipValue}>{format(totals[a])}</Text>
                </View>
              </>
            ) : (
              <Text style={styles.tipText} numberOfLines={1}>
                <Text style={styles.tipValue}>{format(totals[a])}</Text>{parts[0] ? ` ${parts[0]}` : ""}
              </Text>
            )}
            {marks?.filter((m) => m.index === a).map((m) => (
              <Text key={m.index} style={[styles.tipText, { fontWeight: "600", color: changeInk(m.up) }]}>{m.up ? "▲" : "▼"} {m.note}</Text>
            ))}
            {before != null ? (
              <View style={styles.tipPrev}>
                <View style={styles.tipRow}>
                  <DashSwatch />
                  <Text style={[styles.tipText, { flex: 1 }]} numberOfLines={1}>{previousTitles?.[a] ?? t("charts.previous")}</Text>
                  <Text style={styles.tipValue}>{format(before)}</Text>
                </View>
                <ChartChange now={totals[a]} before={before} format={format} size={11} />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      <View style={styles.axis}>
        <Text style={styles.axisText}>{points[0].tick}</Text>
        {mid != null ? <Text style={styles.axisText}>{points[mid].tick}</Text> : null}
        {n > 1 ? <Text style={styles.axisText}>{points[n - 1].tick}</Text> : null}
      </View>
      {showLegend ? (
        <View style={styles.legend}>
          {parts.map((name, k) => (
            <View key={name} style={styles.legendItem}>
              <View style={[styles.swatch, { opacity: shade(k) }]} />
              <Text style={styles.legendText}>{name}</Text>
            </View>
          ))}
          {prev ? (
            <View style={styles.legendItem}>
              <DashSwatch />
              <Text style={styles.legendText}>{t("charts.previous")}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  change: { fontWeight: "600", fontVariant: ["tabular-nums"], lineHeight: 16 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 30, paddingHorizontal: 10, borderRadius: 10 },
  chipLabel: { fontSize: 12, fontWeight: "600" },
  dot: { position: "absolute", width: 6, height: 6, borderRadius: 3, backgroundColor: INK },
  stem: { position: "absolute", width: 2, height: 10, backgroundColor: INK },
  pinDot: { position: "absolute", width: 8, height: 8, borderRadius: 4, backgroundColor: INK },
  pin: { position: "absolute", width: PIN, height: PIN, borderRadius: 10, padding: 2, backgroundColor: INK },
  pinArt: { flex: 1, borderRadius: 8, overflow: "hidden", backgroundColor: "#18181B" },
  mark: { position: "absolute", width: MARK, height: MARK, borderRadius: MARK / 2, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", width: 6, height: 6, borderRadius: 3, borderWidth: 1, borderColor: INK },
  tip: {
    position: "absolute",
    top: 0,
    width: TIP_WIDTH,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "rgba(24,24,27,0.94)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    gap: 2,
  },
  tipTitle: { color: "rgba(255,255,255,0.72)", fontSize: 11, marginBottom: 2 },
  tipRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  tipText: { color: "rgba(255,255,255,0.8)", fontSize: 12 },
  tipValue: { color: INK, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  tipPrev: { marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.15)", gap: 2 },
  swatch: { width: 12, height: 2, borderRadius: 1, backgroundColor: INK },
  axis: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: 6 },
  axisText: { color: "rgba(255,255,255,0.5)", fontSize: 11, fontVariant: ["tabular-nums"] },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4, marginTop: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendText: { color: "rgba(255,255,255,0.6)", fontSize: 11 },
});

export default TrendChart;
