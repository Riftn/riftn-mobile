/**
 * StageCrowdEnergy — the room's live energy under the speaker
 * ===========================================================
 * A score and a meter that climb with reactions and chat and ease back down
 * when the room goes quiet, plus the reactions stacking up beside it. Same
 * model and layout as web's StageCrowdEnergy.
 *
 * Everyone computes it from the same broadcasts (libs/stage-crowd-energy), so
 * the host and the listeners see the same reading. Ticks on its own, so the
 * room around it does not re-render.
 *
 * @module components/Stages/StageCrowdEnergy
 */

import React, { useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { formatCount } from "../../libs/format-count";
import {
  crowdEnergyLevelKey,
  readCrowdEnergy,
  subscribeCrowdEnergy,
  type CrowdEnergy,
} from "../../libs/stage-crowd-energy";
import { stageSynthInks } from "./StageSynthLoops";

const TICK_MS = 500;
const STACKS_SHOWN = 4;

function StackChip({ emoji, count, reduced }: { emoji: string; count: number; reduced: boolean }) {
  const scale = useSharedValue(1);
  const last = useRef(count);
  useEffect(() => {
    if (count > last.current && !reduced) {
      scale.value = withSequence(withTiming(1.18, { duration: 130 }), withTiming(1, { duration: 130 }));
    }
    last.current = count;
  }, [count, reduced, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          height: 28,
          paddingHorizontal: 8,
          borderRadius: 8,
          backgroundColor: "rgba(255,255,255,0.06)",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.1)",
        },
        style,
      ]}
    >
      <Text style={{ fontSize: 13 }}>{emoji}</Text>
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{formatCount(count)}</Text>
    </Animated.View>
  );
}

export default function StageCrowdEnergy({ spaceId, theme }: { spaceId: string; theme?: string | null }) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [energy, setEnergy] = useState<CrowdEnergy>(() => readCrowdEnergy(spaceId));
  const fill = useSharedValue(energy.score);

  useEffect(() => {
    const read = () => setEnergy(readCrowdEnergy(spaceId));
    read();
    const unsubscribe = subscribeCrowdEnergy(read);
    // The score fades on its own, so it is re-read while the app is in front.
    let timer: ReturnType<typeof setInterval> | undefined = setInterval(read, TICK_MS);
    const sub = AppState.addEventListener("change", state => {
      clearInterval(timer);
      timer = undefined;
      if (state === "active") {
        read();
        timer = setInterval(read, TICK_MS);
      }
    });
    return () => {
      unsubscribe();
      clearInterval(timer);
      sub.remove();
    };
  }, [spaceId]);

  const { score, trend, stacks } = energy;

  useEffect(() => {
    fill.value = reduced ? score : withTiming(score, { duration: 500, easing: Easing.out(Easing.cubic) });
  }, [score, reduced, fill]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${Math.max(fill.value, 2)}%` }));
  const [inkA, inkB] = stageSynthInks(theme);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("stages.crowdEnergy.title")}
      accessibilityValue={{ min: 0, max: 100, now: score }}
      style={{
        marginTop: 14,
        padding: 12,
        borderRadius: 16,
        backgroundColor: "rgba(255,255,255,0.04)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.1)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
        <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: "600" }}>{t("stages.crowdEnergy.title")}</Text>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexShrink: 1 }}>
          <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, flexShrink: 1 }} numberOfLines={1}>
            {t(crowdEnergyLevelKey(score))}
          </Text>
          {trend !== 0 && (
            <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
              {trend > 0 ? "↑" : "↓"} {Math.abs(trend)}
            </Text>
          )}
          <Text style={{ color: "#fff", fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{score}%</Text>
        </View>
      </View>
      <View style={{ marginTop: 8, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
        <Animated.View style={[{ height: "100%", borderRadius: 3, overflow: "hidden" }, fillStyle]}>
          <LinearGradient colors={[inkA, inkB]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
        </Animated.View>
      </View>
      {stacks.length > 0 && (
        <View style={{ marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {stacks.slice(0, STACKS_SHOWN).map(([emoji, count]) => (
            <StackChip key={emoji} emoji={emoji} count={count} reduced={reduced} />
          ))}
        </View>
      )}
    </View>
  );
}
