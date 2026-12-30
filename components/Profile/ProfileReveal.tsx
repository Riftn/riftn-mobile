import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

type Props = { enabled: boolean; open: boolean; children: React.ReactNode; resizeOnly?: boolean; fixedHeight?: number };

export default function ProfileReveal({ enabled, open, children, resizeOnly, fixedHeight }: Props) {
  const reduced = useReducedMotion();
  if (!enabled || reduced) return open || resizeOnly ? <>{children}</> : null;
  return <MeasuredReveal open={open} resizeOnly={resizeOnly} fixedHeight={fixedHeight}>{children}</MeasuredReveal>;
}

function MeasuredReveal({ open, children, resizeOnly, fixedHeight }: Omit<Props, "enabled">) {
  const [present, setPresent] = useState(open);
  const [bioReady, setBioReady] = useState(false);
  // Lay out the first bio in normal flow. Starting at zero pushes the tabs down
  // a frame later, even when nobody has tapped More.
  const height = useSharedValue(resizeOnly ? -1 : 0);
  const natural = useRef(fixedHeight ?? 0);
  const latest = useRef(open);
  const finishClose = useCallback(() => {
    if (!latest.current) setPresent(false);
  }, []);
  const resize = useCallback((target: number) => {
    height.value = withTiming(target, {
      duration: open ? 290 : 230,
      easing: Easing.bezier(0.22, 0.75, 0.22, 1),
    }, finished => {
      if (finished && !open && !resizeOnly) runOnJS(finishClose)();
    });
  }, [open, resizeOnly, height, finishClose]);

  useLayoutEffect(() => {
    latest.current = open;
    if (resizeOnly) return;
    if (open) setPresent(true);
    const target = fixedHeight ?? natural.current;
    if (target) resize(open ? target : 0);
    else if (!open) setPresent(false);
  }, [open, resize, resizeOnly, fixedHeight]);

  const measure = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    const next = nativeEvent.layout.height;
    if (next === natural.current) return;
    if (resizeOnly && !natural.current) {
      height.value = next;
      setBioReady(true);
    } else if (latest.current || resizeOnly) resize(next);
    natural.current = next;
  }, [height, resize, resizeOnly]);
  const clip = useAnimatedStyle(() => ({ height: height.value < 0 ? undefined : height.value }));
  if (!open && !present && !resizeOnly) return null;
  return (
    <Animated.View style={[{ overflow: "hidden" }, clip]}
      pointerEvents={open || resizeOnly ? "auto" : "none"}
      accessibilityElementsHidden={!open && !resizeOnly}
      importantForAccessibility={open || resizeOnly ? "auto" : "no-hide-descendants"}>
      {/* Measure at the real width without inheriting the clipped height.
          A zero-height parent can otherwise keep Android details at zero.
          Only the initial three-line bio needs to reserve space in flow. */}
      <View collapsable={false} onLayout={fixedHeight == null ? measure : undefined}
        style={fixedHeight != null || (resizeOnly && !bioReady)
          ? { flexShrink: 0 }
          : { position: "absolute", left: 0, right: 0, top: 0 }}>
        {children}
      </View>
    </Animated.View>
  );
}
