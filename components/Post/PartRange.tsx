/**
 * Pick any part of a song with two handles: drag the left handle for where it
 * starts, the right one for where it ends (5 to 60 seconds), or drag the lit
 * part itself to move it. The wave shows up to 90 seconds around the part so
 * a short part still has room for both handles; the bar under it moves the
 * part through the whole song. Same as web's features/post/components/PartRange.
 */
import React, { useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Slider from "@react-native-community/slider";
import { useTranslation } from "react-i18next";
import { clock } from "../../libs/soundWindow";
import { useAppTheme } from "../../context/ThemeContext";

export const PART_MIN = 5;
export const PART_MAX = 60;
const VIEW_SPAN = 90;
const BARS = 44;
const GRIP = 16;

/** Same height for the same song and second, so the wave slides, never reshuffles. */
function barHeight(seed: number, bucket: number): number {
  let h = Math.imul(seed ^ (bucket * 2654435761), 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return 0.25 + 0.75 * (((h >>> 0) % 1000) / 1000) * (Math.abs(Math.sin(bucket * 0.45)) * 0.5 + 0.5);
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h;
}

const round = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** A start/end pair that fits the song and the 5 to 60 second limits. */
export function fitPart(start: number, end: number, duration: number): { start: number; end: number } {
  const s = clamp(start, 0, Math.max(0, duration - PART_MIN));
  const e = clamp(end, Math.min(duration, s + PART_MIN), Math.min(duration, s + PART_MAX));
  return { start: round(s), end: round(e) };
}

/** Seconds as "17 s" or "1:00". */
export function partLengthLabel(seconds: number): string {
  const s = Math.round(seconds);
  return s >= 60 ? clock(s) : `${s} s`;
}

/**
 * One bar of the wave. Memoised: the wave holds still while a handle is
 * dragged, so each move only redraws the bars the handle crosses.
 */
const Bar = React.memo(function Bar({ left, width, height, lit, ink }: {
  left: number; width: number; height: number; lit: boolean; ink: string;
}) {
  return (
    <View
      pointerEvents="none"
      style={[styles.bar, { left, width, height: `${height}%`, opacity: lit ? 1 : 0.28, backgroundColor: ink }]}
    />
  );
});

interface Props {
  seed: string;
  duration: number;
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
}

export default function PartRange({ seed, duration, start, end, onChange }: Props) {
  const { t } = useTranslation();
  // The sheet turns light on light themes; the marks follow its ink.
  const { isLight } = useAppTheme();
  const ink = isLight ? "hsla(240,8%,6%,1)" : "hsla(0,0%,100%,1)";
  const sub = isLight ? "hsla(240,6%,10%,0.62)" : "hsla(210,3%,66%,1)";
  const faint = isLight ? "hsla(240,6%,10%,0.5)" : "hsla(216,3%,55%,1)";
  const [width, setWidth] = useState(0);
  const span = Math.min(duration, VIEW_SPAN);
  // The wave holds still while a handle moves, then settles around the part.
  const [frozenFrom, setFrozenFrom] = useState<number | null>(null);
  const centred = clamp((start + end) / 2 - span / 2, 0, Math.max(0, duration - span));
  const from = frozenFrom ?? centred;

  const live = useRef({ start, end, from, span, width, duration, onChange });
  live.current = { start, end, from, span, width, duration, onChange };
  const drag = useRef<{ kind: "start" | "end" | "move"; s0: number; e0: number } | null>(null);

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e) => {
      const { start: s, end: en, from: f, span: sp, width: w, duration: d } = live.current;
      if (!w) return;
      const x = e.nativeEvent.locationX;
      const xs = ((s - f) / sp) * w;
      const xe = ((en - f) / sp) * w;
      setFrozenFrom(f);
      // Grips sit just outside the part, so even a 5 s part has two of them.
      if (Math.abs(x - (xs - GRIP / 2)) <= 22 && x <= xs + 4) drag.current = { kind: "start", s0: s, e0: en };
      else if (Math.abs(x - (xe + GRIP / 2)) <= 22 && x >= xe - 4) drag.current = { kind: "end", s0: s, e0: en };
      else if (x > xs && x < xe) drag.current = { kind: "move", s0: s, e0: en };
      else {
        // A tap outside the part moves the part there.
        const len = en - s;
        const at = f + (x / w) * sp;
        const ns = clamp(at - len / 2, 0, d - len);
        live.current.onChange(round(ns), round(ns + len));
        drag.current = { kind: "move", s0: ns, e0: ns + len };
      }
    },
    onPanResponderMove: (_, g) => {
      const d0 = drag.current;
      const { span: sp, width: w, duration: d } = live.current;
      if (!d0 || !w) return;
      const dt = (g.dx / w) * sp;
      if (d0.kind === "start") {
        const ns = clamp(d0.s0 + dt, Math.max(0, d0.e0 - PART_MAX), d0.e0 - PART_MIN);
        live.current.onChange(round(ns), d0.e0);
      } else if (d0.kind === "end") {
        const ne = clamp(d0.e0 + dt, d0.s0 + PART_MIN, Math.min(d, d0.s0 + PART_MAX));
        live.current.onChange(d0.s0, round(ne));
      } else {
        const shift = clamp(dt, -d0.s0, d - d0.e0);
        live.current.onChange(round(d0.s0 + shift), round(d0.e0 + shift));
      }
    },
    onPanResponderRelease: () => { drag.current = null; setFrozenFrom(null); },
    onPanResponderTerminate: () => { drag.current = null; setFrozenFrom(null); },
  }), []);

  const seedHash = useMemo(() => hashSeed(seed), [seed]);
  const bucket = span / BARS;
  const firstBucket = Math.floor(from / bucket);
  const toX = (sec: number) => (width ? ((sec - from) / span) * width : 0);
  const xs = toX(start);
  const xe = toX(end);
  const len = end - start;

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View>
      <View
        testID="part-range"
        style={styles.wave}
        onLayout={onLayout}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t("profileSong.partRange", { defaultValue: "Part of the song" })}
        accessibilityValue={{ text: `${clock(start)} – ${clock(end)}, ${partLengthLabel(len)}` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          const step = e.nativeEvent.actionName === "increment" ? 1 : -1;
          const next = fitPart(start, end + step, duration);
          onChange(next.start, next.end);
        }}
        {...responder.panHandlers}
      >
        {width > 0 && Array.from({ length: BARS + 2 }).map((_, i) => {
          const k = firstBucket + i;
          const at = k * bucket;
          if (at > duration) return null;
          const x = toX(at);
          if (x < -bucket || x > width) return null;
          const mid = at + bucket / 2;
          const lit = mid >= start && mid <= end;
          return (
            <Bar
              key={k}
              left={x + 1}
              width={Math.max(1.5, width / BARS - 2.5)}
              height={Math.round(barHeight(seedHash, k) * 100)}
              lit={lit}
              ink={ink}
            />
          );
        })}
        {width > 0 && (
          <>
            <View pointerEvents="none" style={[styles.frame, { left: xs, width: Math.max(0, xe - xs), borderColor: ink }]} />
            <View pointerEvents="none" style={[styles.grip, styles.gripStart, { left: xs - GRIP, backgroundColor: ink }]}>
              <View style={styles.gripLine} />
            </View>
            <View pointerEvents="none" style={[styles.grip, styles.gripEnd, { left: xe, backgroundColor: ink }]}>
              <View style={styles.gripLine} />
            </View>
          </>
        )}
      </View>

      {duration > span + 0.5 && (
        <Slider
          style={styles.slider}
          minimumValue={0}
          maximumValue={Math.max(0, duration - len)}
          step={0.5}
          value={start}
          onValueChange={(value) => onChange(round(value), round(value + len))}
          minimumTrackTintColor={ink}
          maximumTrackTintColor={isLight ? "hsla(240,6%,10%,0.2)" : "hsla(0,0%,100%,0.25)"}
          thumbTintColor={ink}
          accessibilityLabel={t("copy.284b838e96e5", { defaultValue: "Where the part starts" })}
        />
      )}

      <View style={styles.times}>
        <Text style={[styles.time, { color: sub }]}>{clock(start)} – {clock(end)}</Text>
        <Text testID="part-length" style={[styles.length, { color: ink }]}>{partLengthLabel(len)}</Text>
      </View>
      <Text style={[styles.hint, { color: faint }]}>{t("profileSong.partHint", { defaultValue: "Drag the ends to pick 5 to 60 seconds" })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wave: { height: 64, marginHorizontal: GRIP, justifyContent: "center" },
  bar: { position: "absolute", top: undefined, alignSelf: "center", borderRadius: 2, backgroundColor: "hsla(0,0%,100%,1)" },
  frame: { position: "absolute", top: 0, bottom: 0, borderTopWidth: 2.5, borderBottomWidth: 2.5, borderColor: "hsla(0,0%,100%,1)", backgroundColor: "hsla(0,0%,100%,0.08)" },
  grip: { position: "absolute", top: 0, bottom: 0, width: GRIP, backgroundColor: "hsla(0,0%,100%,1)", alignItems: "center", justifyContent: "center" },
  gripStart: { borderTopLeftRadius: 8, borderBottomLeftRadius: 8 },
  gripEnd: { borderTopRightRadius: 8, borderBottomRightRadius: 8 },
  gripLine: { width: 2.5, height: 18, borderRadius: 2, backgroundColor: "hsla(0,0%,50%,0.85)" },
  slider: { marginTop: 10, height: 28 },
  times: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 },
  time: { fontSize: 13, color: "hsla(210,3%,66%,1)", fontVariant: ["tabular-nums"] },
  length: { fontSize: 15, fontWeight: "700", color: "hsla(0,0%,100%,1)", fontVariant: ["tabular-nums"] },
  hint: { fontSize: 12, color: "hsla(216,3%,55%,1)", marginTop: 4 },
});
