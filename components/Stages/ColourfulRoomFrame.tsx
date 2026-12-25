import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Reanimated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useAppTheme } from "../../context/ThemeContext";
import { COLOURFUL } from "../../theme/colors";
import { stageRoomColours } from "../../libs/stageRoomColour";

/**
 * Colourful only: a room card in its own colours. Gradient rim, a soft wash and,
 * on live rooms, a slow breathing glow (web styles/colourful.css). Every other
 * theme gets the card untouched.
 */
export function ColourfulRoomFrame({ id, live = false, children }: { id: string | number; live?: boolean; children: React.ReactNode }) {
  const { themeChoice } = useAppTheme();
  if (themeChoice !== COLOURFUL) return <>{children}</>;
  return <Frame id={id} live={live}>{children}</Frame>;
}

function Frame({ id, live, children }: { id: string | number; live: boolean; children: React.ReactNode }) {
  const [a, b] = stageRoomColours(id);
  const reduced = useReducedMotion();
  const glow = useSharedValue(0.35);
  useEffect(() => {
    if (!live || reduced) return;
    glow.value = withRepeat(withTiming(0.8, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [live, reduced, glow]);
  const glowStyle = useAnimatedStyle(() => ({ shadowOpacity: glow.value }));
  return (
    <Reanimated.View style={[styles.shadow, { shadowColor: live ? b : a }, glowStyle]}>
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.rim}>
        <View style={styles.inner}>
          <LinearGradient
            pointerEvents="none"
            colors={[a + "2e", b + "10", "#0c0a1200"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          {children}
        </View>
      </LinearGradient>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  shadow: { marginHorizontal: 10, marginBottom: 10, shadowOffset: { width: 0, height: 0 }, shadowRadius: 14, borderRadius: 16 },
  rim: { borderRadius: 16, padding: 1.5 },
  inner: { borderRadius: 14.5, overflow: "hidden", backgroundColor: "#0c0a12" },
});
