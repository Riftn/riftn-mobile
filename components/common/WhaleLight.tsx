import React, { useEffect } from "react";
import { I18nManager, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from "react-native-reanimated";

const BAND = 60;
/** Past this a name may wrap, and the light would no longer lie on its letters. */
const LONGEST = 22;

/**
 * A soft light passing over a whale's name now and then. It lies over the name
 * itself, so give it the same text style and put it where the name starts. Whatever
 * shares the line inside the same text (a badge) goes in as children, because it
 * can move the letters.
 */
export function WhaleLight({ name, className, style, children }: { name: string; className?: string; style?: StyleProp<TextStyle>; children?: React.ReactNode }) {
  const still = useReducedMotion();
  const at = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    at.value = withRepeat(withSequence(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.ease) }), withDelay(3400, withTiming(0, { duration: 0 }))), -1);
    return () => cancelAnimation(at);
  }, [still, at]);
  const width = Math.min(name.length, LONGEST) * 11;
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: -BAND + at.value * (width + BAND) }] }));
  if (still || LONGEST < name.length || I18nManager.isRTL) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.over}>
      <MaskedView maskElement={<Text numberOfLines={1} className={className} style={style}>{name}{children}</Text>}>
        {/* Gives the mask its size; the letters under it are the real name. */}
        <Text numberOfLines={1} className={className} style={[style, styles.clear]}>{name}{children}</Text>
        <Animated.View style={[styles.band, moving]}>
          <LinearGradient style={styles.fill} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} colors={["hsla(203, 100%, 74%, 0)", "hsl(203, 100%, 74%)", "hsla(203, 100%, 74%, 0)"]} />
        </Animated.View>
      </MaskedView>
    </View>
  );
}

/** A whale's badge walking in: two soft beats, 1.5 seconds, once. */
export function WhaleBeat({ children }: { children: React.ReactNode }) {
  const still = useReducedMotion();
  const size = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    const beat = (to: number, duration: number) => withTiming(to, { duration, easing: Easing.inOut(Easing.ease) });
    size.value = withSequence(beat(1.24, 230), beat(1.04, 220), beat(1.24, 480), beat(1, 570));
    return () => cancelAnimation(size);
  }, [still, size]);
  const beating = useAnimatedStyle(() => ({ transform: [{ scale: size.value }] }));
  return <Animated.View style={beating}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: 0, top: 0 },
  clear: { opacity: 0 },
  band: { position: "absolute", top: 0, bottom: 0, left: 0, width: BAND },
  fill: { flex: 1 },
});
