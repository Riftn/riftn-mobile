import React, { type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BehindButtonsContext } from "../../context/BehindButtonsContext";

/**
 * Android: the page stack always runs the whole height of the window, the
 * strips behind the clock and behind the system buttons included, and every
 * page keeps itself between them.
 *
 * The strips used to be handed over only while Home, a video, a story or a
 * live was open. A native page learns its new height from the phone a while
 * after it is drawn: a short opened with a bright strip along its bottom edge
 * and then dropped into place, and every page opened from Home drew the bottom
 * bar a button strip too low, over Home's own, before it jumped up.
 */
export function WholeWindow({ children }: { children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  if (Platform.OS !== "android") return <>{children}</>;
  return <View style={{ flex: 1, marginTop: -top, marginBottom: -bottom }}>{children}</View>;
}

/** A page of the stack that has no MediaSteadyPage around it. */
export function BetweenBars({ children }: { children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  if (Platform.OS !== "android") return <>{children}</>;
  return <View style={{ flex: 1, marginTop: top, marginBottom: bottom }}>{children}</View>;
}

/** What has its typing box at the bottom edge: a chat inside a page that reaches the bottom of the window. */
export function AboveButtons({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  if (Platform.OS !== "android") return <>{children}</>;
  return (
    <BehindButtonsContext.Provider value={false}>
      <View style={{ flex: 1, marginBottom: bottom }}>{children}</View>
    </BehindButtonsContext.Provider>
  );
}

/** What floats over the stack: the bottom bar, the menu. It reaches the bottom of the window. */
export function OverPages({ children }: { children: ReactNode }) {
  const { top } = useSafeAreaInsets();
  if (Platform.OS !== "android") return <>{children}</>;
  return <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { top }]}>{children}</View>;
}
