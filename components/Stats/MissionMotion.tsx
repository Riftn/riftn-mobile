import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import Icon from "../ui/Icon";
import { missionDeadline, splitTimeLeft, type MissionKey } from "./growthReport";

/** Same timing as web's mission-motion.css. */
const GLIDE = { duration: 1500, easing: Easing.bezier(0.22, 0.8, 0.25, 1) } as const;
const SWEEP = { duration: 900, easing: Easing.bezier(0.45, 0, 0.1, 1) } as const;
const ROLL = { duration: 260, easing: Easing.bezier(0.25, 0.8, 0.25, 1) } as const;
const SWEEP_WIDTH = 90;
const LINE = 16;

/** The lit part of a goal's bar: it glides to its value, then one light sweep crosses it. */
export function MissionFill({ percent, order, style }: { percent: number; order: number; style: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const width = useSharedValue(reduced ? percent : 0);
  const sweep = useSharedValue(0);
  const length = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      width.value = percent;
      return;
    }
    const wait = Math.min(order, 5) * 60;
    width.value = withDelay(wait, withTiming(percent, GLIDE));
    sweep.value = 0;
    sweep.value = withDelay(wait + 1250, withTiming(1, SWEEP));
  }, [percent, order, reduced, width, sweep]);

  const fill = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  const light = useAnimatedStyle(() => ({
    transform: [{ translateX: -SWEEP_WIDTH + (length.value + SWEEP_WIDTH) * sweep.value }],
  }));

  return (
    <Animated.View
      style={[style, styles.fill, fill]}
      onLayout={event => { length.value = event.nativeEvent.layout.width; }}
    >
      {percent > 0 && !reduced ? (
        <Animated.View pointerEvents="none" style={[styles.sweep, light]}>
          <LinearGradient
            colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.8)", "rgba(255,255,255,0)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** Starts with the old figure in place, so nothing flashes before the roll begins. */
function Roll({ char, before, style }: { char: string; before: string; style: StyleProp<TextStyle> }) {
  const roll = useSharedValue(0);
  useEffect(() => {
    roll.value = withTiming(1, ROLL);
  }, [roll]);
  const arriving = useAnimatedStyle(() => ({ opacity: roll.value, transform: [{ translateY: LINE * (1 - roll.value) }] }));
  const leaving = useAnimatedStyle(() => ({ opacity: 1 - roll.value, transform: [{ translateY: -LINE * roll.value }] }));
  return (
    <>
      <Animated.Text style={[style, arriving]}>{char}</Animated.Text>
      <Animated.Text style={[style, styles.leaving, leaving]}>{before}</Animated.Text>
    </>
  );
}

/** One character of the clock. A changed one rolls up and out as the next rolls in. */
function Digit({ char, style }: { char: string; style: StyleProp<TextStyle> }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState({ char, before: null as string | null });
  if (shown.char !== char) setShown({ char, before: shown.char });
  return (
    <View style={styles.digit}>
      {shown.before != null && !reduced
        ? <Roll key={shown.before + shown.char} char={shown.char} before={shown.before} style={style} />
        : <Text style={style}>{shown.char}</Text>}
    </View>
  );
}

/** Ticks on the second, so every countdown on the page changes together. */
function useSecond() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      timer = setTimeout(tick, 1000 - time % 1000);
    };
    timer = setTimeout(tick, 1000 - Date.now() % 1000);
    return () => clearTimeout(timer);
  }, []);
  return now;
}

/** How long is left in the goal's day, month or year. */
export function MissionCountdown({ mission }: { mission: MissionKey }) {
  const { t, i18n } = useTranslation();
  const { colors } = useAppTheme();
  const now = useSecond();
  const { clock, ends } = missionDeadline(mission, now);
  const { days, hours, minutes, seconds } = splitTimeLeft(ends, now);
  const two = (n: number) => String(n).padStart(2, "0");
  const coarse = [
    days ? `${days}${t("insights.timeLeft.days")}` : "",
    `${two(hours)}${t("insights.timeLeft.hours")}`,
    `${two(minutes)}${t("insights.timeLeft.minutes")}`,
  ].filter(Boolean);
  let month: string;
  try {
    month = new Date(now).toLocaleDateString(i18n.language || "en", { month: "long", timeZone: "UTC" });
  } catch {
    month = new Date(now).toLocaleDateString("en", { month: "long", timeZone: "UTC" });
  }
  const values = { month, year: new Date(now).getUTCFullYear() };
  const phrase = (time: string) => clock === "today" ? t("insights.timeLeft.today", { time })
    : clock === "month" ? t("insights.timeLeft.month", { time, ...values })
      : t("insights.timeLeft.year", { time, ...values });
  // Each language puts the time where it belongs, so the sentence is split around it.
  const [lead = "", tail = ""] = phrase("\u0000").split("\u0000").map(part => part.trim());
  const time = [...coarse, `${two(seconds)}${t("insights.timeLeft.seconds")}`].join(" ");
  const words = [styles.text, { color: colors.mutedForeground }];
  const figures = [styles.text, styles.figures, { color: colors.foreground }];
  return (
    <View style={styles.row} accessible accessibilityLabel={phrase(coarse.join(" "))}>
      <Icon name="Clock" size={14} color={colors.mutedForeground} />
      <View style={styles.sentence}>
        {lead ? <Text style={words}>{lead}</Text> : null}
        <View style={styles.time}>
          {/* Keyed from the right, so the seconds keep their place when the days drop off. */}
          {[...time].map((char, index) => /\d/.test(char)
            ? <Digit key={time.length - index} char={char} style={figures} />
            : <Text key={time.length - index} style={figures}>{char}</Text>)}
        </View>
        {tail ? <Text style={words}>{tail}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { overflow: "hidden" },
  sweep: { position: "absolute", top: 0, bottom: 0, left: 0, width: SWEEP_WIDTH },
  row: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  sentence: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", columnGap: 4 },
  // Numbers read left to right in every language.
  time: { flexDirection: "row", direction: "ltr" },
  text: { fontSize: 12, lineHeight: LINE, fontVariant: ["tabular-nums"] },
  figures: { fontWeight: "600" },
  digit: { height: LINE, overflow: "hidden" },
  leaving: { position: "absolute", left: 0, top: 0 },
});
