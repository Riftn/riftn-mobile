import React, { useEffect, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenNames } from "../../navigation/ScreenNames";
import { isEdgeToEdgeRoute, useEdgeToEdgeMedia } from "../../libs/edgeToEdgeMedia";
import { endProfileCover, isProfileCovering, notifyViewerLeaving, onProfileCoverEnd } from "../../libs/profileCover";

type Navigation = {
  addListener: (type: any, listener: (event: any) => void) => () => void;
  dispatch: (action: any) => void;
  setOptions: (options: object) => void;
};

/**
 * Keeps a page where it is while a full-bleed viewer opens over it. The window
 * drops its top safe-area edge for the viewer (on Android the bottom one too),
 * which pulled every page under it up by the height of the status bar, header
 * under the clock. The tabs already pad themselves back down; this does the
 * same for the pages of the stack.
 */
export default function MediaSteadyPage({ name, routeKey, presentation, navigation, children }: {
  name: string;
  routeKey: string;
  presentation?: string;
  navigation: Navigation;
  children: ReactNode;
}) {
  const edgeToEdge = useEdgeToEdgeMedia();
  const { top, bottom } = useSafeAreaInsets();
  const viewer = isEdgeToEdgeRoute(name);
  // iPhone presents modals in a window of their own, which never moves.
  const ownWindow = Platform.OS === "ios" && !!presentation && presentation !== "card";
  const pads = edgeToEdge && !viewer && !ownWindow && name !== ScreenNames.Root;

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

  if (Platform.OS === "android" && viewer && KEEPS_OFF_BUTTONS.includes(name)) {
    return (
      <View style={{ flex: 1, paddingBottom: bottom }}>
        {children}
        {name === ScreenNames.LiveViewer ? <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: bottom, backgroundColor: "#000" }} /> : null}
      </View>
    );
  }
  return <View style={pads ? { flex: 1, paddingTop: top, paddingBottom: Platform.OS === "android" ? bottom : 0 } : FILL}>{children}</View>;
}

const FILL = { flex: 1 } as const;

/** Viewers whose controls reach the bottom edge. The others keep off the system buttons themselves. */
const KEEPS_OFF_BUTTONS: readonly string[] = [ScreenNames.ShortsViewer, ScreenNames.LiveViewer];
