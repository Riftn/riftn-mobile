import React, { useEffect, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenNames } from "../../navigation/ScreenNames";
import { runsBehindButtons } from "../../navigation/tabBarPages";
import { BehindButtonsContext } from "../../context/BehindButtonsContext";
import { useAppTheme } from "../../context/ThemeContext";
import { isEdgeToEdgeRoute, useEdgeToEdgeMedia, useStackUnderClock } from "../../libs/edgeToEdgeMedia";
import { endProfileCover, isProfileCovering, notifyViewerLeaving, onProfileCoverEnd } from "../../libs/profileCover";

type Navigation = {
  addListener: (type: any, listener: (event: any) => void) => () => void;
  dispatch: (action: any) => void;
  setOptions: (options: object) => void;
};

/**
 * Keeps a page where it is while a full-bleed viewer opens over it. On iPhone
 * the window drops its top safe-area edge for the viewer, which moved every
 * page under it. The tabs already make up for it themselves; this does the
 * same for the pages of the stack.
 *
 * The stack runs down behind the phone's own bottom bar (WholeWindow), and a
 * page without our bottom bar keeps itself above it. On Android the stack runs
 * up behind the clock too, so there every page but a viewer keeps itself under
 * it all the time, and in the Scroller theme on iPhone too. Margins, not padding: a page's opening shell is laid over
 * it edge to edge.
 */
export default function MediaSteadyPage({ name, routeKey, presentation, overWindow = false, onSheet = false, navigation, children }: {
  name: string;
  routeKey: string;
  presentation?: string;
  /** iPhone: an ordinary page opened while a video, a live or sign-in is up (navigation/ownWindow). */
  overWindow?: boolean;
  /** The post page over the notifications or a Moment, which keeps itself under the clock. */
  onSheet?: boolean;
  navigation: Navigation;
  children: ReactNode;
}) {
  const underClock = useStackUnderClock();
  const edgeToEdge = useEdgeToEdgeMedia() || underClock;
  const { colors } = useAppTheme();
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useSafeAreaFrame();
  const android = Platform.OS === "android";
  const viewer = isEdgeToEdgeRoute(name);
  // iPhone presents modals in a window of their own, which never moves.
  const ownWindow = Platform.OS === "ios" && !overWindow && !!presentation && presentation !== "card";
  const inStack = !viewer && !ownWindow && name !== ScreenNames.Root;

  // Opened from a profile, which stays up until this page is in place.
  useEffect(() => {
    if (!isProfileCovering()) return;
    let frame = 0;
    let offArrived = () => {};
    if (viewer) {
      offArrived = navigation.addListener("transitionEnd", (event) => {
        if (!event?.data?.closing) endProfileCover();
      });
    } else {
      // A page without an entrance is on screen a frame after it is attached.
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(endProfileCover); });
    }
    // Reads the route's options again, so Back moves the page away as usual.
    const offEnd = onProfileCoverEnd(() => navigation.setOptions({}));
    return () => { cancelAnimationFrame(frame); offArrived(); offEnd(); };
  }, [viewer, name, navigation]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    let covered = false;
    return navigation.addListener("beforeRemove", (event) => {
      const action = event?.data?.action;
      if (covered || event?.defaultPrevented || (action?.type !== "GO_BACK" && action?.type !== "POP")) return;
      if (notifyViewerLeaving(routeKey, () => { covered = true; navigation.dispatch(action); })) event.preventDefault();
    });
  }, [navigation, routeKey]);

  // A sheet over the page is given the whole window too, and keeps itself
  // between the bars: held between them, its dim stopped under the clock and
  // the page behind it showed below its bottom edge.
  if (android && isAndroidSheet(name, presentation)) return <View style={{ height }}>{children}</View>;
  // A viewer is as tall as the window.
  if (android && (viewer || name === ScreenNames.ImageViewer)) {
    if (!KEEPS_OFF_BUTTONS.includes(name)) return <View style={{ height }}>{children}</View>;
    return (
      <View style={{ height, paddingBottom: bottom }}>
        {children}
        {name === ScreenNames.LiveViewer ? <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: bottom, backgroundColor: "#000" }} /> : null}
      </View>
    );
  }
  const behind = !ownWindow && runsBehindButtons(name);
  const page = (
    <BehindButtonsContext.Provider value={behind}>
      <View style={inStack ? { flex: 1, marginTop: android || edgeToEdge || overWindow ? top : 0, marginBottom: behind ? 0 : bottom } : FILL}>{children}</View>
    </BehindButtonsContext.Provider>
  );
  // These lie over another window, not over the live scenery, so they bring a
  // picture of it.
  const Scene = overWindow || onSheet ? require("../theme/ScenePageBack").default as React.ComponentType : null;
  // Always two places, so a page whose window has gone keeps what it holds.
  if (!BLACK_PAGES.includes(name)) {
    // Home's video runs behind the clock there: the page covers it as it slides in.
    const strip = underClock && inStack && !Scene;
    return (
      <>
        {Scene ? <Scene /> : strip ? <View testID="clock-strip" pointerEvents="none"
          style={{ position: "absolute", left: 0, right: 0, top: 0, height: top, backgroundColor: colors.background }} /> : null}
        {page}
      </>
    );
  }
  // Black to the edges of the window: on a light theme the strips behind the
  // clock and the system buttons stood white above and below it.
  return (
    <>
      <View testID="black-page-strips" pointerEvents="none"
        style={{ position: "absolute", left: 0, right: 0, top: android || underClock ? 0 : -top, bottom: 0, backgroundColor: "#000" }} />
      {page}
    </>
  );
}

const FILL = { flex: 1 } as const;

/** Pages that are black on every theme but keep between the bars. */
const BLACK_PAGES: readonly string[] = [ScreenNames.ArcadeGame, ScreenNames.WrapUp];

/** Pages that are a sheet over the page they were opened from, on Android. */
const ANDROID_SHEETS: readonly string[] = [ScreenNames.Upload, ScreenNames.SignIn, ScreenNames.Notifications];
const isAndroidSheet = (name: string, presentation?: string) => presentation === "transparentModal" && ANDROID_SHEETS.includes(name);

/** Viewers whose controls reach the bottom edge. The others keep off the system buttons themselves. */
const KEEPS_OFF_BUTTONS: readonly string[] = [ScreenNames.ShortsViewer, ScreenNames.LiveViewer];
