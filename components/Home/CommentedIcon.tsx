/**
 * The comment button once this viewer has commented: the bubble fills in like
 * a liked thumb, and its three lines (cut through the fill) draw in left to
 * right, then a glint runs across them. Plays when the button lights up and on
 * each fresh comment; at rest it is a still, filled bubble.
 */
import React, { useEffect, useId, useRef } from "react";
import { AccessibilityInfo, Animated, Easing } from "react-native";
import Svg, { Defs, Mask, Path, Rect } from "react-native-svg";

const AnimatedRect = Animated.createAnimatedComponent(Rect);

// Hsla so System Light's tone pass leaves the mask alone (see cut-icons.tsx).
const MASK_SHOW = "hsla(0, 0%, 100%, 1)";
const MASK_HIDE = "hsla(0, 0%, 0%, 1)";

const BUBBLE = "M5 6H21Q27 6 27 12V26L20 21H11Q5 21 5 15Z";
const LINE_X = 10.5;
const LINE_H = 1.9;
const LINES = [
  { y: 9.6, w: 11 },
  { y: 12.75, w: 7.9 },
  { y: 15.9, w: 11 },
];
const GLINT_W = 2.4;

// Posts whose bubble already played its draw-in this session: scrolling back
// to one shows it still, so a feed of commented posts never keeps animating.
const played = new Set<string>();

export function CommentedIcon({ size, color, playKey, postId }: { size: number; color: string; playKey: number; postId: string }) {
  const maskId = `commented-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const draw = useRef(new Animated.Value(1)).current;
  const glint = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (playKey === 0 && played.has(postId)) return;
    played.add(postId);
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || reduce) return;
      draw.setValue(0);
      glint.setValue(0);
      Animated.sequence([
        Animated.timing(draw, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.timing(glint, { toValue: 1, duration: 620, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      ]).start();
    });
    return () => { cancelled = true; };
  }, [playKey, postId, draw, glint]);

  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Defs>
        <Mask id={maskId} x="0" y="0" width="32" height="32" maskUnits="userSpaceOnUse">
          <Rect x="0" y="0" width="32" height="32" fill={MASK_SHOW} />
          {LINES.map((l, i) => {
            const start = i * 0.18;
            return (
              <AnimatedRect
                key={`l${i}`}
                x={LINE_X}
                y={l.y}
                height={LINE_H}
                rx={LINE_H / 2}
                fill={MASK_HIDE}
                width={draw.interpolate({ inputRange: [0, start, Math.min(1, start + 0.64), 1], outputRange: [0, 0, l.w, l.w], extrapolate: "clamp" })}
              />
            );
          })}
          {/* The glint re-fills a sliver of each line as it passes, top line
              first, so the flash reads as one diagonal sweep. */}
          {LINES.map((l, i) => {
            const start = i * 0.12;
            return (
              <AnimatedRect
                key={`g${i}`}
                y={l.y}
                height={LINE_H}
                width={GLINT_W}
                fill={MASK_SHOW}
                x={glint.interpolate({
                  inputRange: [0, start, Math.min(1, start + 0.76), 1],
                  outputRange: [LINE_X - GLINT_W, LINE_X - GLINT_W, LINE_X + l.w, LINE_X + l.w],
                  extrapolate: "clamp",
                })}
                opacity={glint.interpolate({ inputRange: [0, 0.02, 0.98, 1], outputRange: [0, 1, 1, 0] })}
              />
            );
          })}
        </Mask>
      </Defs>
      <Path d={BUBBLE} fill={color} stroke={color} strokeWidth={2.4} strokeLinejoin="round" mask={`url(#${maskId})`} />
    </Svg>
  );
}
