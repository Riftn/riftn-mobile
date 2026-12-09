import React, { memo } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useAppTheme } from "../../context/ThemeContext";
import { COLOURFUL } from "../../theme/colors";

/*
 * Colourful only: the chat pages after karincatraders' mocks (same look as
 * the website's styles/colourful-chat.css). Every chat is its own rounded
 * indigo card with a violet rim, unread ones glow, the open tab is the violet
 * gradient, your bubbles are the gradient, theirs indigo glass, and the
 * composer is one rounded glass bar. Every other theme is untouched.
 */

export const CF_ME = ["#6A5CFF", "#8B3DFF", "#C13FD9"] as const;
export const CF_RIM = ["rgba(167,139,250,0.45)", "rgba(74,168,255,0.2)", "rgba(255,79,163,0.32)"] as const;
export const CF_RIM_HI = ["#A78BFA", "#6A5CFF", "#FF4FA3"] as const;
export const CF_CARD = ["rgba(44,35,104,0.9)", "rgba(26,20,70,0.94)"] as const;
export const CF_CARD_HI = ["rgba(62,44,140,0.94)", "rgba(34,24,88,0.96)"] as const;
export const CF_THEM_BG = "rgba(46,37,108,0.88)";
export const CF_THEM_LINE = "rgba(167,139,250,0.3)";
export const CF_INK_2 = "#C9C2F2";
export const CF_INK_3 = "#A59DE0";
export const CF_TAB_OFF = "rgba(42,34,100,0.72)";
export const CF_TAB_LINE = "rgba(167,139,250,0.26)";
export const CF_CHIP = ["#8B5CFF", "#FF4FA3"] as const;

const DIAGONAL = { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } };
const DOWN = { start: { x: 0, y: 0 }, end: { x: 0, y: 1 } };

/** Whether the saved theme is Colourful. */
export function useColourful(): boolean {
  return useAppTheme().themeChoice === COLOURFUL;
}

/** A gradient that fills its parent: put it first inside a view with overflow hidden. */
export function GradientFill({ colors, down = false, style }: { colors: readonly [string, string, ...string[]]; down?: boolean; style?: ViewStyle }) {
  return <LinearGradient pointerEvents="none" colors={colors} {...(down ? DOWN : DIAGONAL)} style={[StyleSheet.absoluteFill, style]} />;
}

/** One chat in the list: a rounded indigo card, 12px in, 8px from the next. */
function ColourfulChatCardComponent({ children, unread, checked, testID }: { children: React.ReactNode; unread: boolean; checked: boolean; testID?: string }) {
  const lit = unread || checked;
  return (
    <View style={[styles.cardOuter, lit ? styles.cardGlow : styles.cardShadow]} testID={testID}>
      <View style={styles.cardRim}>
        <GradientFill colors={lit ? CF_RIM_HI : CF_RIM} />
        <View style={styles.cardBody}>
          <GradientFill colors={lit ? CF_CARD_HI : CF_CARD} down />
          {children}
        </View>
      </View>
    </View>
  );
}
export const ColourfulChatCard = memo(ColourfulChatCardComponent);

/** The composer: the field and its tools in one rounded glass bar. */
export function ColourfulComposerFrame({ children }: { children: React.ReactNode }) {
  const on = useColourful();
  if (!on) return <>{children}</>;
  return (
    <View style={styles.composerOuter}>
      <View style={styles.cardRim}>
        <GradientFill colors={CF_RIM} />
        <View style={styles.composerBody}>
          <GradientFill colors={CF_CARD} down />
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardOuter: { marginHorizontal: 12, marginVertical: 4, borderRadius: 16 },
  cardShadow: { boxShadow: "0px 8px 20px rgba(8,5,34,0.45)" },
  cardGlow: { boxShadow: "0px 0px 20px rgba(139,92,255,0.38)" },
  cardRim: { borderRadius: 16, padding: 1, overflow: "hidden" },
  cardBody: { borderRadius: 15, overflow: "hidden" },
  composerOuter: { marginHorizontal: 12, marginTop: 8, marginBottom: 8, borderRadius: 16, boxShadow: "0px 8px 24px rgba(8,5,34,0.5)" },
  composerBody: { borderRadius: 15, overflow: "hidden", paddingBottom: 2 },
});
