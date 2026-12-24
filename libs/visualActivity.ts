import { createContext, useContext, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

export function createVisualActivity() {
  let foreground = true;
  let focused = true;
  let callBusy = false;
  let publishers = 0;
  let callCovered = false;
  let storyViewerOpen = false;
  let settled = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  const settle = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    settled = false;
    notify();
    if (foreground && focused) {
      timer = setTimeout(() => { timer = null; settled = true; notify(); }, 250);
    }
  };
  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    isVisualActive: () => foreground && focused && settled && !callCovered,
    isForeground: () => foreground && focused,
    isAppForeground: () => foreground,
    isCallBusy: () => callBusy,
    isPublishingLive: () => publishers > 0,
    // A publisher may stay mounted under a game or overlap its replacement.
    holdLivePublisher: () => {
      if (++publishers === 1) notify();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (--publishers === 0) notify();
      };
    },
    isStoryViewerOpen: () => storyViewerOpen,
    // Native sheets move Android window focus without hiding their owning feed.
    isFeedSurfaceActive: () => foreground && !callBusy,
    // A live room holds its own options, tip and share sheets. Opening one blurs
    // the Android window, and closing the room for that took the sheet with it.
    isLiveRoomAllowed: () => foreground && !callBusy && !publishers && !storyViewerOpen,
    // What a Stories page plays itself: the open viewer only holds back the feed behind it.
    isStoryPlaybackAllowed: () => foreground && focused && settled && !callBusy && !publishers,
    isFeedPlaybackAllowed: () => foreground && focused && settled && !callBusy && !publishers && !storyViewerOpen,
    setStoryViewerOpen: (next: boolean) => {
      if (storyViewerOpen === next) return;
      storyViewerOpen = next;
      notify();
    },
    setForeground: (next: boolean) => { if (foreground !== next) { foreground = next; settle(); } },
    setFocused: (next: boolean) => { if (focused !== next) { focused = next; settle(); } },
    setCall: (busy: boolean, covered: boolean) => {
      if (callBusy === busy && callCovered === covered) return;
      callBusy = busy;
      callCovered = covered;
      settle();
    },
    dispose: () => { if (timer) clearTimeout(timer); timer = null; listeners.clear(); },
  };
}

export const visualActivity = createVisualActivity();
// A profile can slide out and stay mounted without its navigation route blurring.
export const ProfileSongVisibleContext = createContext(true);
export const FeedPlaybackActiveContext = createContext(true);
export const useFeedPlaybackAllowed = (inStory = false) => {
  const surfaceActive = useContext(FeedPlaybackActiveContext);
  const appActive = useSyncExternalStore(visualActivity.subscribe, inStory ? visualActivity.isStoryPlaybackAllowed : visualActivity.isFeedPlaybackAllowed, () => true);
  return surfaceActive && appActive;
};
export const useFeedSurfaceActive = () => {
  const surfaceActive = useContext(FeedPlaybackActiveContext);
  const appActive = useSyncExternalStore(visualActivity.subscribe, visualActivity.isFeedSurfaceActive, () => true);
  return surfaceActive && appActive;
};
/** A live room stays up under its own sheets; everything else that stops a feed still closes it. */
export const useLiveRoomAllowed = () => {
  const surfaceActive = useContext(FeedPlaybackActiveContext);
  const appActive = useSyncExternalStore(visualActivity.subscribe, visualActivity.isLiveRoomAllowed, () => true);
  return surfaceActive && appActive;
};
/**
 * The app is on screen. Animations and playhead ticks gate on this: a song
 * keeps playing with the phone locked, and nobody sees its visualizer then.
 */
export const useAppForeground = () =>
  useSyncExternalStore(visualActivity.subscribe, visualActivity.isAppForeground, () => true);
export const useCallInProgress = () =>
  useSyncExternalStore(visualActivity.subscribe, visualActivity.isCallBusy, () => false);

export function trackVisualActivity(): () => void {
  visualActivity.setForeground(AppState.currentState === "active");
  const change = AppState.addEventListener("change", state => {
    // Background activities can return without a matching focus event.
    if (state === "active") visualActivity.setFocused(true);
    visualActivity.setForeground(state === "active");
  });
  const blur = Platform.OS === "android" ? AppState.addEventListener("blur", () => visualActivity.setFocused(false)) : null;
  const focus = Platform.OS === "android" ? AppState.addEventListener("focus", () => visualActivity.setFocused(true)) : null;
  return () => { change.remove(); blur?.remove(); focus?.remove(); };
}

