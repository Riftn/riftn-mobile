import React, { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { Animated, Pressable, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from "react-native";
import { Haptics } from "../../libs/haptics";
import { useKitColors } from "../page/PageKit";
import { uses12Hour, wheelColumns, wheelIndexes, wheelLabels, wheelMinutes } from "../../libs/clockWheel";

const ITEM = 40;
const VISIBLE = 5;

interface WheelProps {
  rows: number;
  items: string[];
  value: number;
  onChange: (index: number) => void;
  label: string;
}

/**
 * One row of a wheel. Memoised with its interpolations kept: built inline,
 * every render of the sheet (a typed letter, a day tap, a wheel settling) made
 * three new animated nodes for each of the ~40 rows and re-attached them all.
 */
const WheelRow = memo(function WheelRow({ text, index, y, onPick }: {
  text: string;
  index: number;
  y: Animated.Value;
  onPick: (index: number) => void;
}) {
  const style = useMemo<React.ComponentProps<typeof Animated.Text>["style"]>(() => {
    const i = index;
    const range = [(i - 2) * ITEM, (i - 1) * ITEM, i * ITEM, (i + 1) * ITEM, (i + 2) * ITEM];
    return [
      styles.text,
      {
        opacity: y.interpolate({ inputRange: range, outputRange: [0.25, 0.5, 1, 0.5, 0.25], extrapolate: "clamp" }),
        transform: [
          { scale: y.interpolate({ inputRange: range, outputRange: [0.82, 0.9, 1, 0.9, 0.82], extrapolate: "clamp" }) },
          { perspective: 300 },
          { rotateX: y.interpolate({ inputRange: [(i - 2) * ITEM, i * ITEM, (i + 2) * ITEM], outputRange: ["40deg", "0deg", "-40deg"], extrapolate: "clamp" }) },
        ],
      },
    ];
  }, [index, y]);
  const press = useCallback(() => onPick(index), [onPick, index]);
  return (
    <Pressable onPress={press} style={styles.row} accessibilityElementsHidden importantForAccessibility="no">
      <Animated.Text style={style}>{text}</Animated.Text>
    </Pressable>
  );
});

/**
 * One spinning column, like the iPhone clock: flick it and it settles on the
 * row in the middle band, with a light tick per row. Tapping a row picks it.
 */
const Wheel = memo(function Wheel({ items, value, onChange, label, rows }: WheelProps) {
  const ref = useRef<ScrollView>(null);
  const y = useRef(new Animated.Value(value * ITEM)).current;
  // Rows call the newest onChange through this, so they never need a new handler.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const pick = useCallback((i: number) => onChangeRef.current(i), []);
  const moving = useRef(false);
  const ticked = useRef(value);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clamp = (i: number) => Math.max(0, Math.min(items.length - 1, i));

  // Follow outside changes (a pick, typed text) unless the finger is on it.
  useEffect(() => {
    if (moving.current) return;
    ticked.current = value;
    ref.current?.scrollTo({ y: value * ITEM, animated: true });
  }, [value]);
  useEffect(() => () => clearTimeout(settleTimer.current), []);

  const settle = (offset: number) => {
    moving.current = false;
    const i = clamp(Math.round(offset / ITEM));
    if (i !== value) onChange(i);
  };

  const onScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
      useNativeDriver: true,
      listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const i = clamp(Math.round(event.nativeEvent.contentOffset.y / ITEM));
        if (i === ticked.current) return;
        ticked.current = i;
        try { void Haptics.selectionAsync(); } catch { /* not supported */ }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [y, items.length],
  );

  return (
    <View style={[styles.column, { height: ITEM * rows }]}>
      <Animated.ScrollView
        ref={ref as never}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM}
        decelerationRate="fast"
        contentOffset={{ x: 0, y: value * ITEM }}
        // contentOffset is only a first guess on some Androids; land on the value once laid out.
        onLayout={() => ref.current?.scrollTo({ y: value * ITEM, animated: false })}
        contentContainerStyle={{ paddingVertical: ITEM * ((rows - 1) / 2) }}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onScrollBeginDrag={() => { moving.current = true; clearTimeout(settleTimer.current); }}
        // A slow release has no momentum phase (Android never sends one), so
        // settle shortly after the finger lifts unless a fling takes over.
        onScrollEndDrag={event => {
          const offset = event.nativeEvent.contentOffset.y;
          clearTimeout(settleTimer.current);
          settleTimer.current = setTimeout(() => settle(offset), 220);
        }}
        onMomentumScrollBegin={() => clearTimeout(settleTimer.current)}
        // Android also ends momentum after a programmatic scroll on open.
        // Only a gesture can commit a new value from a wheel offset.
        onMomentumScrollEnd={event => { if (moving.current) settle(event.nativeEvent.contentOffset.y); }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: items[value] }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={event => {
          const next = clamp(value + (event.nativeEvent.actionName === "increment" ? 1 : -1));
          if (next !== value) onChange(next);
        }}
      >
        {items.map((text, i) => (
          <WheelRow key={i} text={text} index={i} y={y} onPick={pick} />
        ))}
      </Animated.ScrollView>
    </View>
  );
});

interface TimeWheelProps {
  compact?: boolean;
  /** Minutes after midnight. */
  minutes: number;
  onChange: (minutes: number) => void;
  locale?: string;
}

/** Hours, minutes and (for 12-hour clocks) AM/PM, side by side over one highlight band. Same as web. */
export default function TimeWheel({ minutes, onChange, locale, compact = false }: TimeWheelProps) {
  const rows = compact ? 3 : VISIBLE;
  const c = useKitColors();
  const cols = useMemo(() => wheelColumns(locale), [locale]);
  const twelve = useMemo(() => uses12Hour(locale), [locale]);
  const labels = useMemo(() => wheelLabels(locale), [locale]);
  const idx = wheelIndexes(minutes, twelve);
  // One handler per wheel for the life of the sheet, reading the newest time
  // through a ref: a wheel whose own value has not moved is then skipped.
  const latest = useRef({ idx, twelve, onChange });
  latest.current = { idx, twelve, onChange };
  const set = useCallback((patch: Partial<typeof idx>) => {
    const now = latest.current;
    now.onChange(wheelMinutes({ ...now.idx, ...patch }, now.twelve));
  }, []);
  const setHour = useCallback((hour: number) => set({ hour }), [set]);
  const setMinute = useCallback((minute: number) => set({ minute }), [set]);
  const setPeriod = useCallback((period: number) => set({ period }), [set]);

  return (
    <View style={[styles.wrap, { height: ITEM * rows }]}>
      {/* The band the picked row sits in; the fill is on its own View so the control pass leaves it alone. */}
      <View pointerEvents="none" style={[styles.band, { top: ITEM * ((rows - 1) / 2), backgroundColor: c.chipBg, borderColor: c.hairline, borderWidth: c.isMinimal ? 1 : 0 }]} />
      <Wheel rows={rows} items={cols.hours} value={idx.hour} onChange={setHour} label={labels.hour} />
      <View pointerEvents="none" style={styles.colon}><Animated.Text style={styles.text}>:</Animated.Text></View>
      <Wheel rows={rows} items={cols.minutes} value={idx.minute} onChange={setMinute} label={labels.minute} />
      {cols.periods ? <Wheel rows={rows} items={cols.periods} value={idx.period} onChange={setPeriod} label={labels.period} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", alignSelf: "center", width: "100%", maxWidth: 280, gap: 4 },
  band: { position: "absolute", left: 0, right: 0, height: ITEM, borderRadius: 12 },
  column: { flex: 1 },
  row: { height: ITEM, alignItems: "center", justifyContent: "center" },
  colon: { justifyContent: "center" },
  text: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] },
});
