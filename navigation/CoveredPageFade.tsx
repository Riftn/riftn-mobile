import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Platform, StyleSheet } from "react-native";
import { useTransitionProgress } from "react-native-screens";
import { useAppTheme } from "../context/ThemeContext";
import { useBackHalfway } from "./useBackHalfway";

type Listenable = {
  addListener: (type: "transitionStart" | "transitionEnd" | "focus" | "blur", cb: (e: { data?: { closing?: boolean } }) => void) => () => void;
};

/** Longer than any slide; this only matters if the page's "arrived" never comes. */
const ARRIVE_BACKSTOP_MS = Platform.OS === "android" ? 450 : 900;

/**
 * Android: how long a page that has the focus again may wait for its slide to
 * begin. The focus comes with the tap on Back, but a busy phone can need half a
 * second before the first frame of the slide. Counted from the focus, the
 * backstop above went off in the middle of it, and the page stood in full under
 * the one still leaving.
 */
const SLIDE_LATE_MS = 1500;

/**
 * The stretch of a push over which the covered page fades out, and of a pop
 * over which it comes back. On iPhone the pages slide apart.
 *
 * On Android they lie on top of each other and only fade. The old page used to
 * be gone within the first 33 ms, before the new one had been drawn, and the
 * bare wallpaper flashed up between them. So it stays until the new page is
 * more than half there, then goes quickly: their words share only a few frames.
 * A pop lasts 120 ms, and the page comes back while the leaving one clears,
 * with no moment of bare wallpaper between the two.
 */
const GOES: [number, number] = Platform.OS === "android" ? [0.35, 0.8] : [0, 0.7];
const RETURNS: [number, number] = Platform.OS === "android" ? [0.25, 0.85] : [0.3, 1];

/**
 * Canvas themes: the page a push covers fades out under the new one, and fades
 * back in as that page leaves (Back or the edge swipe).
 *
 * On a canvas theme every page is see-through over the live backdrop (see
 * contentStyle in AppNavigator), so during the move the page underneath
 * showed through the one coming in: Home and Post Info, Public Chat and the
 * rest looked blended for the length of it. System, System Light and Minimal
 * pages are solid and do not need this.
 *
 * Android used to make the moving page solid instead. The words stayed apart,
 * but the wallpaper went dark and came back on every open and every Back.
 *
 * It follows the native transition's own progress (react-native-screens),
 * so the fade tracks the finger during a swipe back and settles back when
 * the swipe is let go, on the UI thread.
 *
 * Only a page that a push has covered once fades back in: until then its
 * progress values are still the defaults, which would read as "hidden".
 *
 * A covered page is frozen, and freezing lets go of the values behind the
 * fade while they say "covered". If it wakes up after the slide has already
 * finished (a reply just sent keeps the app busy), no later progress comes to
 * correct them and the page stayed invisible: a blank screen until the app was
 * restarted. So a page that has arrived always puts them back to "in view".
 *
 * Sheets and transparent modals never send these events to the page under
 * them, so that page stays as it is.
 */
export default function CoveredPageFade({ navigation, routeKey, children }: { navigation: Listenable; routeKey?: string; children: React.ReactNode }) {
  const { skin } = useAppTheme();
  const { progress, closing, goingForward } = useTransitionProgress();
  useBackHalfway(routeKey, progress, closing);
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

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const inView = () => {
      closing.setValue(0);
      goingForward.setValue(0);
      progress.setValue(1);
    };
    const offs = [
      navigation.addListener("transitionEnd", (e) => {
        if (!e?.data?.closing) { inView(); return; }
        // Covered. The native side alone knows that, and Back wakes the page
        // up with what React knows: for one frame it stood there in full over
        // the page still leaving. Leave it as a Back finds it, about to fade in.
        if (Platform.OS !== "android") return;
        closing.setValue(0);
        goingForward.setValue(0);
        progress.setValue(0);
      }),
      navigation.addListener("focus", () => {
        clearTimeout(timer);
        timer = setTimeout(inView, Platform.OS === "android" ? SLIDE_LATE_MS : ARRIVE_BACKSTOP_MS);
      }),
      navigation.addListener("transitionStart", (e) => {
        if (Platform.OS !== "android" || e?.data?.closing) return;
        clearTimeout(timer);
        timer = setTimeout(inView, ARRIVE_BACKSTOP_MS);
      }),
      navigation.addListener("blur", () => clearTimeout(timer)),
    ];
    return () => { clearTimeout(timer); offs.forEach((off) => off()); };
  }, [navigation, closing, goingForward, progress]);

  const opacity = useMemo(() => {
    // Covered by a push: closing 1, goingForward 1.
    const covered = Animated.multiply(
      Animated.multiply(closing, goingForward),
      progress.interpolate({ inputRange: GOES, outputRange: [0, 1], extrapolate: "clamp" }),
    );
    // Shown again by a pop: closing 0, goingForward 0. Android's stack turns
    // goingForward back to 1 on any update that comes while the pop is still
    // running, and the page stood in full under the one still leaving: there,
    // a page that was covered and isn't closing can only be coming back.
    const notClosing = closing.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
    const notForward = goingForward.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
    const comingBack = Platform.OS === "android" ? notClosing : Animated.multiply(notClosing, notForward);
    const revealed = Animated.multiply(
      Animated.multiply(armed, comingBack),
      progress.interpolate({ inputRange: RETURNS, outputRange: [1, 0], extrapolate: "clamp" }),
    );
    return Animated.subtract(1, Animated.multiply(themed, Animated.add(covered, revealed)))
      .interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" });
  }, [progress, closing, goingForward, armed, themed]);

  // The same view on every theme, so a theme change never remounts the page.
  return <Animated.View needsOffscreenAlphaCompositing style={[styles.fill, { opacity }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
