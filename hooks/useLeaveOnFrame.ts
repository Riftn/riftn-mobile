import { useContext, useEffect, useRef } from "react";
import { Platform } from "react-native";
import { NavigationRouteContext, useNavigation } from "@react-navigation/native";
import { openOnFrame } from "../libs/videoOpening";
import type { ImageRef } from "expo-image";

const BACK = new Set(["GO_BACK", "POP"]);

/**
 * Going back from a post whose clip is on screen: its card returns on the same
 * frame instead of its cover. Back waits for the copy, at most a few frames.
 * Android only, where the frame can be copied.
 */
export function useLeaveOnFrame(url: string | null | undefined, showing: boolean, copy: () => Promise<ImageRef | null>): void {
  const navigation = useNavigation<any>();
  // Cards are also drawn outside any page, on a profile, where there is no route.
  const routeKey = useContext(NavigationRouteContext)?.key;
  const latest = useRef({ url, showing, copy });
  latest.current = { url, showing, copy };
  useEffect(() => {
    if (Platform.OS !== "android" || !routeKey) return;
    let state: "here" | "copying" | "leaving" = "here";
    return navigation.addListener("beforeRemove", (event: any) => {
      const { url: clip, showing: ready, copy: frame } = latest.current;
      if (state === "leaving" || !BACK.has(event.data.action.type)) return;
      if (state === "here" && (!clip || !ready)) return;
      event.preventDefault();
      // A second Back while the first one waits is the same Back.
      if (state === "copying") return;
      state = "copying";
      void openOnFrame(clip!, frame, () => {
        state = "leaving";
        const open = navigation.getState()?.routes.some((entry: any) => entry.key === routeKey);
        if (open) navigation.dispatch(event.data.action);
      });
    });
  }, [navigation, routeKey]);
}
