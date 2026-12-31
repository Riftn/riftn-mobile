import React, { createContext, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BehindButtonsContext } from "../../context/BehindButtonsContext";
import { useStackUnderClock } from "../../libs/edgeToEdgeMedia";

/**
 * The page stack runs down to the bottom edge of the window, behind the phone's
 * own buttons or home line, and a page that must not keeps itself above them.
 * On Android, and on iPhone in the Scroller theme, it reaches up behind the
 * clock as well.
 *
 * The strips used to be handed over only while Home, a video, a story or a
 * live was open. A native page learns its new height from the phone a while
 * after it is drawn: a short opened with a bright strip along its bottom edge
 * and then dropped into place, and every page opened from Home drew the bottom
 * bar a button strip too low, over Home's own, before it jumped up.
 */
export function WholeWindow({ children }: { children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  const underClock = useStackUnderClock() || Platform.OS === "android";
  return <View style={{ flex: 1, marginTop: underClock ? -top : 0, marginBottom: -bottom }}>{children}</View>;
}

/**
 * Whether the page already stands between the clock and the home line. A page
 * that then left that room itself (PageSafeArea) left it twice: the first page
 * of the app began 60 points under the clock on iPhone.
 */
export const FramedPage = createContext(false);

/** A page of the stack that has no MediaSteadyPage around it. */
export function BetweenBars({ children }: { children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  const underClock = useStackUnderClock() || Platform.OS === "android";
  return (
    <FramedPage.Provider value>
      <View style={{ flex: 1, marginTop: underClock ? top : 0, marginBottom: bottom }}>{children}</View>
    </FramedPage.Provider>
  );
}

/** What has its typing box at the bottom edge: a chat inside a page that reaches the bottom of the window. */
export function AboveButtons({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <BehindButtonsContext.Provider value={false}>
      <View style={{ flex: 1, marginBottom: bottom }}>{children}</View>
    </BehindButtonsContext.Provider>
  );
}

/** What floats over the stack: the bottom bar, the menu. It reaches the bottom of the window. */
export function OverPages({ children }: { children: ReactNode }) {
  const { top } = useSafeAreaInsets();
  const underClock = useStackUnderClock() || Platform.OS === "android";
  if (!underClock) return <>{children}</>;
  return <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { top }]}>{children}</View>;
}
