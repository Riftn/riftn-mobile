/**
 * StageSynthLoops — the moving lines around the person on stage
 * ==============================================================
 * Four wavy loops, like an oscilloscope wrapped around the avatar, that follow
 * the room's voice. Same shape and timing as web's StageSynthLoops.
 *
 * The level comes from libs/stage-level (fed by Agora's volume report) into a
 * shared value, and the paths are rebuilt on the UI thread every frame, so the
 * room itself never re-renders on it. Quiet room: calm, nearly round lines.
 * A word swells them at once and they ease back down.
 *
 * Still (one frame) when the phone asks for reduced motion.
 *
 * @module components/Stages/StageSynthLoops
 */

import React, { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";
import Animated, { useAnimatedProps, useFrameCallback, useSharedValue, type SharedValue } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { getStageLevel, subscribeStageLevel } from "../../libs/stage-level";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Line colours per theme. The room is always dark, so white is the default. */
const THEME_INKS: Record<string, [string, string]> = {
  hazy: ["#a391fc", "#f39bff"],
  osaka: ["#ff6fb1", "#7fe3e0"],
};

export function stageSynthInks(theme?: string | null): [string, string] {
  return THEME_INKS[theme ?? ""] ?? ["#ffffff", "#ffffff"];
}

/** radius (x avatar size), ripple count, speed, opacity */
const LOOPS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.66, 6, 1.7, 1],
  [0.76, 9, -2.3, 0.7],
  [0.88, 13, 3.1, 0.45],
  [1.0, 17, -1.2, 0.25],
];

const STEPS = 120;

function loopPath(cx: number, cy: number, size: number, rf: number, n: number, speed: number, amp: number, clock: number): string {
  "worklet";
  let d = "";
  for (let j = 0; j <= STEPS; j++) {
    const th = (j / STEPS) * Math.PI * 2;
    const r = size * rf + amp * Math.sin(n * th + clock * speed * 2) * (0.6 + 0.4 * Math.sin(3 * th - clock * 1.7));
    const x = cx + Math.cos(th) * r;
    const y = cy + Math.sin(th) * r;
    d += `${j === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

interface LoopProps {
  index: number;
  glow?: boolean;
  size: number;
  width: number;
  height: number;
  level: SharedValue<number>;
  clock: SharedValue<number>;
}

function Loop({ index, glow = false, size, width, height, level, clock }: LoopProps) {
  const [rf, n, speed, alpha] = LOOPS[index];
  const animatedProps = useAnimatedProps(() => {
    const lv = level.value;
    const amp = size * (0.012 + 0.17 * lv);
    const line = size * 0.016 * (1 + lv * 0.7);
    const strength = alpha * (0.55 + 0.45 * Math.min(1, lv * 2.5 + 0.2));
    return {
      d: loopPath(width / 2, height / 2, size, rf, n, speed, amp, clock.value),
      strokeWidth: glow ? line * 4 : line,
      strokeOpacity: glow ? strength * (0.08 + 0.18 * lv) : strength,
    };
  });
  return <AnimatedPath animatedProps={animatedProps} fill="none" stroke="url(#stageSynthInk)" strokeLinejoin="round" />;
}

interface StageSynthLoopsProps {
  /** Side of the avatar the loops wrap. */
  avatarSize: number;
  width: number;
  height: number;
  theme?: string | null;
}

const StageSynthLoops: React.FC<StageSynthLoopsProps> = ({ avatarSize, width, height, theme }) => {
  const target = useSharedValue(getStageLevel());
  const level = useSharedValue(0);
  const clock = useSharedValue(0);
  const [reduced, setReduced] = useState(false);
  const [inkA, inkB] = stageSynthInks(theme);

  useEffect(() => subscribeStageLevel(v => { target.value = v; }), [target]);

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (live) setReduced(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => { live = false; sub.remove(); };
  }, []);

  const frame = useFrameCallback(info => {
    const dt = Math.min(50, info.timeSincePreviousFrame ?? 16) / 1000;
    const goal = Math.min(1, target.value * 1.8);
    // Fast attack, slow release: a word lands at once and fades out gently.
    level.value += (goal - level.value) * (goal > level.value ? 0.5 : 0.07);
    clock.value += dt * (0.5 + level.value * 2.6);
  }, false);

  useEffect(() => {
    frame.setActive(!reduced);
    return () => frame.setActive(false);
  }, [frame, reduced]);

  return (
    <Svg width={width} height={height} pointerEvents="none" style={{ position: "absolute" }}>
      <Defs>
        <LinearGradient id="stageSynthInk" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={inkA} />
          <Stop offset="1" stopColor={inkB} />
        </LinearGradient>
      </Defs>
      <Loop index={0} glow size={avatarSize} width={width} height={height} level={level} clock={clock} />
      <Loop index={1} glow size={avatarSize} width={width} height={height} level={level} clock={clock} />
      {LOOPS.map((_, i) => (
        <Loop key={i} index={i} size={avatarSize} width={width} height={height} level={level} clock={clock} />
      ))}
    </Svg>
  );
};

export default StageSynthLoops;
