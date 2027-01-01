/**
 * Where the moments viewer and creator open, over whatever screen is up.
 * Mounted once near the app root.
 *
 * The viewer is a page of the app's stack (ScreenNames.StoryViewer, drawn by
 * StoryViewerRoute), opened and closed here as the Moments store changes. A
 * window above the app could not have a page on top of it: a post opened from
 * a Moment closed the viewer, and Back showed Home before the viewer came up
 * again. As a page, the post goes over the viewer and Back shows it at once,
 * on the same Moment. The creator is still a window above the app.
 */
import React, { useContext, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import DarkPageModal from "../ui/DarkPageModal";
import { CommonActions, NavigationContainerRefContext, StackActions } from "@react-navigation/native";
import { subscribe, useSnapshot } from "valtio";
import { closeSquare, closeStoryCreator, closeStoryViewer, requestCloseStoryCreator, storiesState } from "../../store/stories.store";
import type { MadeFilter } from "../../services/made-filters.service";
import { ScreenNames } from "../../navigation/ScreenNames";
import { closeProfileSheetForLink } from "../../libs/deeplink.events";
import StoryCreator from "./StoryCreator";

/** Town Hall Square, read when it is first entered: this host is there from launch. */
function Square() {
  const { SquareWorld } = require("../Stages/SquareDoor") as typeof import("../Stages/SquareDoor");
  return <SquareWorld onLeave={closeSquare} />;
}

/** iPhone: how long the viewer's page takes to leave before another page or window can go up over the app. */
const IOS_AFTER_VIEWER_MS = 450;

/** Launch is well over by then: the code behind a live, a stage or an event in the row is read ahead of the tap. */
const WARM_AFTER_MS = 6000;

type NavState = { key?: string; type?: string; index?: number; routes?: { key: string; name: string; state?: NavState }[] };

/** The stack holding the viewer's page and where it is in it, if it is open. */
export function findStoryRoute(state: NavState | undefined): { stack: NavState; index: number } | null {
  if (!state?.routes) return null;
  const index = state.routes.findIndex((route) => route.name === ScreenNames.StoryViewer);
  if (index >= 0) return { stack: state, index };
  for (const route of state.routes) {
    const found = findStoryRoute(route.state);
    if (found) return found;
  }
  return null;
}

/**
 * iPhone turns a window down while the viewer's page is still leaving, so what
 * a Moment opens (the creator for a remix or a filter, the square) waits for it.
 */
function useAfterViewer(wanted: unknown, nav: React.ContextType<typeof NavigationContainerRefContext>, viewerLeftAt: number) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!wanted) {
      setShown(false);
      return;
    }
    let open = false;
    try { open = !!nav?.isReady() && !!findStoryRoute(nav.getRootState() as unknown as NavState); } catch {}
    const wait = Platform.OS !== "ios" ? 0 : open ? IOS_AFTER_VIEWER_MS : Math.max(0, viewerLeftAt + IOS_AFTER_VIEWER_MS - Date.now());
    if (!wait) {
      setShown(true);
      return;
    }
    const timer = setTimeout(() => setShown(true), wait);
    return () => clearTimeout(timer);
  }, [wanted, nav, viewerLeftAt]);
  return shown;
}

export default function StoriesHost() {
  const { creator, square } = useSnapshot(storiesState);
  const nav = useContext(NavigationContainerRefContext);
  const [viewerLeftAt, setViewerLeftAt] = useState(0);

  // Read at the tap, it left the opened page empty of words for a moment.
  useEffect(() => {
    const timer = setTimeout(() => {
      void import("./ActivityPage").then(() => import("../common/LiveFeedPreview")).catch(() => {});
    }, WARM_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  // The viewer's page follows the store, and the store follows the page.
  useEffect(() => {
    if (!nav) return;
    let seen = false;
    let requested: unknown = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let leftAt = 0;
    const left = () => {
      leftAt = Date.now();
      setViewerLeftAt(leftAt);
    };
    const sync = () => {
      if (retry) clearTimeout(retry);
      retry = null;
      if (!nav.isReady()) {
        // Opened before the app's pages are up (a notification at launch).
        if (storiesState.viewer) retry = setTimeout(sync, 150);
        return;
      }
      const viewer = storiesState.viewer;
      const found = findStoryRoute(nav.getRootState() as unknown as NavState);
      if (viewer) {
        if (found) {
          seen = true;
          requested = null;
          return;
        }
        if (seen) {
          // Its page was left (Back, the Android key, a link clearing the
          // way): the Moments are closed too.
          seen = false;
          left();
          closeStoryViewer();
          return;
        }
        if (requested === viewer) return;
        // iPhone: the next person's Moments opened while the last page was
        // still fading out left the screen white and stuck.
        const wait = Platform.OS === "ios" ? leftAt + IOS_AFTER_VIEWER_MS - Date.now() : 0;
        if (wait > 0) {
          retry = setTimeout(sync, wait);
          return;
        }
        requested = viewer;
        // A profile sheet stands above the pages: the story played behind it.
        // It comes back by itself when the viewer closes.
        closeProfileSheetForLink();
        (nav.navigate as (name: string) => void)(ScreenNames.StoryViewer);
        return;
      }
      seen = false;
      requested = null;
      if (!found?.stack.key || !found.stack.routes) return;
      left();
      const { stack, index } = found;
      const routes = found.stack.routes;
      const top = stack.index ?? routes.length - 1;
      if (index === top) {
        nav.dispatch({ ...StackActions.pop(), target: stack.key });
        return;
      }
      // Closed from a page on top of it: only the viewer's page goes.
      const rest = routes.filter((_, i) => i !== index);
      nav.dispatch({
        ...CommonActions.reset({ ...(stack as any), routes: rest, index: top > index ? top - 1 : top }),
        target: stack.key,
      });
    };
    sync();
    const offStore = subscribe(storiesState, sync);
    const offNav = nav.addListener("state", sync);
    return () => {
      if (retry) clearTimeout(retry);
      offStore();
      offNav();
    };
  }, [nav]);

  const creatorShown = useAfterViewer(creator, nav, viewerLeftAt);
  const squareShown = useAfterViewer(square, nav, viewerLeftAt);

  const goLive = () => {
    closeStoryCreator();
    (nav?.navigate as ((name: string, params: object) => void) | undefined)?.(ScreenNames.Upload, { live: true });
  };

  // Closing emptied the page first, so a black sheet slid down over Home. The
  // story stays on it while it fades, and steps back a little as it goes.
  const lastCreator = useRef(creator);
  if (creator) lastCreator.current = creator;
  const drawn = creator ?? lastCreator.current;
  const back = useSharedValue(1);
  useEffect(() => {
    back.value = creator ? 1 : withTiming(0.9, { duration: 260 });
  }, [creator, back]);
  const backStyle = useAnimatedStyle(() => ({ transform: [{ scale: back.value }] }));

  return (
    <>
    {square && squareShown ? <Square /> : null}
    <DarkPageModal
      visible={!!creator && creatorShown}
      animationType={creator && !creator.remixSource && creator.postTokenId == null ? "slide" : "fade"}
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={requestCloseStoryCreator}
    >
      {drawn ? (
        <Reanimated.View style={[{ flex: 1 }, backStyle]} pointerEvents={creator ? "auto" : "none"}>
          <StoryCreator onClose={closeStoryCreator} remixSource={drawn.remixSource} postTokenId={drawn.postTokenId} postImageIndex={drawn.postImageIndex} post={drawn.post} filter={drawn.filter as MadeFilter | undefined} photo={drawn.photo} onLive={drawn.live ? goLive : undefined} />
        </Reanimated.View>
      ) : null}
    </DarkPageModal>
    </>
  );
}
