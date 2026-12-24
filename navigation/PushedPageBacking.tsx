import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useTransitionProgress } from "react-native-screens";
import { useAppTheme } from "../context/ThemeContext";
import { BACKING_CLEAR_MS, usePageFill } from "../components/theme/PageBacking";

type Listenable = {
  addListener: (type: "transitionEnd", cb: (e: { data?: { closing?: boolean } }) => void) => () => void;
};

/** The entrance is 220ms; this only matters if its "done" never arrives. */
const ARRIVE_BACKSTOP_MS = 700;

/**
 * Android, canvas themes: a pushed page is solid while it moves over the page
 * it came from, both ways, and see-through to the live wallpaper once it has
 * arrived. Without it the words and buttons of both pages were readable at
 * once for the length of every open and every Back.
 *
 * Arriving: solid from the page's first frame until its transition ends.
 * Leaving: solid the moment the native exit starts, read from the native
 * transition itself, because the page's React side is already gone by then.
 *
 * iPhone slides pages sideways and fades the covered one (CoveredPageFade).
 */
export default function PushedPageBacking({ navigation, first, children }: {
  navigation: Listenable;
  /** The stack's first page never moves over anything. */
  first: boolean;
  children: React.ReactNode;
}) {
  const { skin, isLight } = useAppTheme();
  const fill = usePageFill();
  const { closing, goingForward } = useTransitionProgress();
  const canvas = !!skin && !isLight;
  const arriving = useRef(new Animated.Value(first ? 0 : 1)).current;
  // Always wired and switched by value: see CoveredPageFade for what swapping
  // a native-driven opacity for a plain number does after a theme change.
  const themed = useRef(new Animated.Value(canvas ? 1 : 0)).current;
  useEffect(() => { themed.setValue(canvas ? 1 : 0); }, [canvas, themed]);

  useEffect(() => {
    if (first) return;
    let done = false;
    const clear = () => {
      if (done) return;
      done = true;
      Animated.timing(arriving, { toValue: 0, duration: BACKING_CLEAR_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    };
    const timer = setTimeout(clear, ARRIVE_BACKSTOP_MS);
    const off = navigation.addListener("transitionEnd", (e) => { if (!e?.data?.closing) clear(); });
    return () => { clearTimeout(timer); off(); };
  }, [first, navigation, arriving]);

  const opacity = useMemo(() => {
    // Popped: closing 1, goingForward 0. Covered by a push: both 1.
    const leaving = Animated.multiply(closing, goingForward.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }));
    return Animated.multiply(themed, Animated.add(arriving, leaving))
      .interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" });
  }, [arriving, closing, goingForward, themed]);

  return (
    <View style={styles.fill}>
      <Animated.View testID="pushed-page-backing" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fill, opacity }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
