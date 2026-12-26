import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, View } from "react-native";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { navigationRef } from "../App";
import StandaloneTabBar from "./StandaloneTabBar";
import { NO_TAB_BAR, TAB_PAGES } from "./tabBarPages";
import { onFrontRoute, useOwnTabBarCount } from "../libs/tab-bar-presence";
import { subscribePageEvents } from "../libs/returnTrip";
import { usePerfProbe } from "../libs/perfTrace";
import { PUT_AWAY } from "../libs/put-away";

function currentRouteName(): string | undefined {
  return navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
}

/** Longer than any way back to the tabs; only matters if they never say they are in view. */
const BACK_TO_TABS_MS = Platform.OS === "ios" ? 900 : 600;
/** As long as a page takes to come or go. */
const BAR_IN_MS = 220;

/**
 * The bottom bar over pages pushed on top of the tabs, so it doesn't vanish
 * the moment you leave Home. It stands down where a page draws its own copy,
 * on the pages above, and while the keyboard is up.
 *
 * It takes over from the tabs' own bar in the commit that opens a page, and on
 * Back it stays until the tabs are in view again: they come up under a page
 * still leaving, and there was no bar at all for the length of that.
 */
export default function AppWideTabBar() {
  usePerfProbe("AppWideTabBar");
  const [route, setRoute] = useState(currentRouteName);
  const [keyboardUp, setKeyboardUp] = useState(false);
  const ownBars = useOwnTabBarCount();

  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const sync = () => setRoute(currentRouteName());
    sync();
    const offs = [onFrontRoute(setRoute), navigationRef.addListener("state", sync)];
    return () => offs.forEach((off) => off());
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardUp(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardUp(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const overPage = !!route && !NO_TAB_BAR.has(route);
  // Set while rendering: an effect would leave one frame with no bar.
  const wasOverPage = useRef(overPage);
  if (wasOverPage.current !== overPage) {
    wasOverPage.current = overPage;
    setLeaving(!overPage && !!route && TAB_PAGES.has(route));
  }
  useEffect(() => {
    if (!leaving) return;
    const done = () => setLeaving(false);
    const timer = setTimeout(done, BACK_TO_TABS_MS);
    const off = subscribePageEvents((event) => { if (event.kind === "shown") done(); });
    return () => { clearTimeout(timer); off(); };
  }, [leaving]);

  // Back from a page with no bar, such as an open photo: that page is still
  // fading out, and the bar was suddenly there on top of it. It fades in with
  // the page that comes back.
  const bare = !!route && NO_TAB_BAR.has(route);
  const seen = useSharedValue(1);
  const seenStyle = useAnimatedStyle(() => ({ opacity: seen.value }));
  useEffect(() => {
    seen.value = bare ? 0 : withTiming(1, { duration: BAR_IN_MS });
  }, [bare, seen]);

  const standDown = !(overPage || leaving) || ownBars > 0 || keyboardUp;
  // Built the first time a page needs it, then kept and only hidden: building
  // a fresh copy on every push was a fifth of the time a post, the
  // notifications or search took to open.
  const built = useRef(false);
  if (!standDown) built.current = true;
  if (!built.current) return null;
  return (
    <View
      collapsable={false}
      style={standDown ? styles.away : StyleSheet.absoluteFill}
      pointerEvents={standDown ? "none" : "box-none"}
      accessibilityElementsHidden={standDown}
      importantForAccessibility={standDown ? "no-hide-descendants" : "auto"}
    >
      <Reanimated.View style={[StyleSheet.absoluteFill, seenStyle]} pointerEvents="box-none" collapsable={false}>
        <StandaloneTabBar appWide />
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  away: { ...StyleSheet.absoluteFillObject, ...PUT_AWAY },
});
