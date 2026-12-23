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
 * drops its top safe-area edge for the viewer, which pulled every page under it
 * up by the height of the status bar, header under the clock. The tabs already
 * pad themselves back down; this does the same for the pages of the stack.
 */
export default function MediaSteadyPage({ name, routeKey, presentation, navigation, children }: {
  name: string;
  routeKey: string;
  presentation?: string;
  navigation: Navigation;
  children: ReactNode;
}) {
  const edgeToEdge = useEdgeToEdgeMedia();
  const { top } = useSafeAreaInsets();
  const viewer = isEdgeToEdgeRoute(name);
  // iPhone presents modals in a window of their own, which never moves.
  const ownWindow = Platform.OS === "ios" && !!presentation && presentation !== "card";
  const pads = edgeToEdge && !viewer && !ownWindow && name !== ScreenNames.Root;

  useEffect(() => {
    if (!viewer || !isProfileCovering()) return;
    const offArrived = navigation.addListener("transitionEnd", (event) => {
      if (!event?.data?.closing) endProfileCover();
    });
    // Reads the route's options again, so Back slides the viewer away as usual.
    const offEnd = onProfileCoverEnd(() => navigation.setOptions({}));
    return () => { offArrived(); offEnd(); };
  }, [viewer, navigation]);

  useEffect(() => {
    if (!viewer || Platform.OS !== "android") return;
    let covered = false;
    return navigation.addListener("beforeRemove", (event) => {
      const action = event?.data?.action;
      if (covered || event?.defaultPrevented || (action?.type !== "GO_BACK" && action?.type !== "POP")) return;
      if (notifyViewerLeaving(routeKey, () => { covered = true; navigation.dispatch(action); })) event.preventDefault();
    });
  }, [viewer, navigation, routeKey]);

  return <View style={pads ? { flex: 1, paddingTop: top } : FILL}>{children}</View>;
}

const FILL = { flex: 1 } as const;
