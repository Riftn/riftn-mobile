import React, { useEffect, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenNames } from "../../navigation/ScreenNames";
import { isEdgeToEdgeRoute, useEdgeToEdgeMedia } from "../../libs/edgeToEdgeMedia";
import { endProfileCover, forgetViewerFromProfile, isProfileCovering, noteViewerFromProfile, notifyViewerLeaving, onProfileCoverEnd } from "../../libs/profileCover";

type Navigation = {
  addListener: (type: any, listener: (event: any) => void) => () => void;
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
    noteViewerFromProfile(routeKey);
    const offArrived = navigation.addListener("transitionEnd", (event) => {
      if (!event?.data?.closing) endProfileCover();
    });
    // Reads the route's options again, so Back slides the viewer away as usual.
    const offEnd = onProfileCoverEnd(() => navigation.setOptions({}));
    return () => { offArrived(); offEnd(); };
  }, [viewer, navigation, routeKey]);

  useEffect(() => {
    if (!viewer || Platform.OS !== "android") return;
    const off = navigation.addListener("beforeRemove", (event) => {
      const type = event?.data?.action?.type;
      if (!event?.defaultPrevented && (type === "GO_BACK" || type === "POP")) notifyViewerLeaving(routeKey);
    });
    return () => { off(); forgetViewerFromProfile(routeKey); };
  }, [viewer, navigation, routeKey]);

  return <View style={pads ? { flex: 1, paddingTop: top } : FILL}>{children}</View>;
}

const FILL = { flex: 1 } as const;
