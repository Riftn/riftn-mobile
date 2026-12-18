import React, { useEffect, useMemo, useRef } from "react";
import { Animated, StyleSheet } from "react-native";
import { useTransitionProgress } from "react-native-screens";
import { useAppTheme } from "../context/ThemeContext";

type Listenable = {
  addListener: (type: "transitionStart", cb: (e: { data?: { closing?: boolean } }) => void) => () => void;
};

/**
 * iPhone, canvas themes: the page a push covers fades out under the new one,
 * and fades back in as that page leaves (Back or the edge swipe).
 *
 * On a canvas theme every page is see-through over the live backdrop (see
 * contentStyle in AppNavigator), so during the sideways slide the page
 * underneath showed through the one coming in: Home and Post Info, Public
 * Chat and the rest looked blended for the length of the slide. System,
 * System Light and Minimal pages are solid and do not need this.
 *
 * It follows the native transition's own progress (react-native-screens),
 * so the fade tracks the finger during a swipe back and settles back when
 * the swipe is let go, on the UI thread.
 *
 * Only a page that a push has covered once fades back in: until then its
 * progress values are still the defaults, which would read as "hidden".
 * Sheets and transparent modals never send these events to the page under
 * them, so that page stays as it is.
 */
export default function CoveredPageFade({ navigation, children }: { navigation: Listenable; children: React.ReactNode }) {
  const { skin } = useAppTheme();
  const { progress, closing, goingForward } = useTransitionProgress();
  const armed = useRef(new Animated.Value(0)).current;
  // The fade is always wired and switched by value, never swapped for a
  // plain 1 when the theme has no backdrop. The fade runs on the UI thread,
  // so React never learns that a covered page sits at opacity 0: after
  // Winter -> Settings -> System, the plain 1 matched what React last sent,
  // nothing reached the view, and Back showed a page that stayed invisible,
  // a black screen the app never came back from.
  const themed = useRef(new Animated.Value(skin ? 1 : 0)).current;
  useEffect(() => { themed.setValue(skin ? 1 : 0); }, [skin, themed]);

  useEffect(() => navigation.addListener("transitionStart", (e) => {
    if (e?.data?.closing) armed.setValue(1);
  }), [navigation, armed]);

  const opacity = useMemo(() => {
    // Covered by a push: closing 1, goingForward 1. Gone by 70% of the slide.
    const covered = Animated.multiply(
      Animated.multiply(closing, goingForward),
      progress.interpolate({ inputRange: [0, 0.7], outputRange: [0, 1], extrapolate: "clamp" }),
    );
    // Shown again by a pop: closing 0, goingForward 0. In from 30% on.
    const notClosing = closing.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
    const notForward = goingForward.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
    const revealed = Animated.multiply(
      Animated.multiply(armed, Animated.multiply(notClosing, notForward)),
      progress.interpolate({ inputRange: [0.3, 1], outputRange: [1, 0], extrapolate: "clamp" }),
    );
    return Animated.subtract(1, Animated.multiply(themed, Animated.add(covered, revealed)))
      .interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" });
  }, [progress, closing, goingForward, armed, themed]);

  // The same view on every theme, so a theme change never remounts the page.
  return <Animated.View style={[styles.fill, { opacity }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
