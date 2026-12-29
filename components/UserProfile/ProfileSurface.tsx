import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Modal, Platform, StyleSheet, useWindowDimensions } from "react-native";
import { useBackPress } from "../../hooks/useBackPress";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ItemMenuHost from "../common/ItemMenuHost";
import { useBehindButtons } from "../../context/BehindButtonsContext";
import SafetyHost from "../Safety/SafetyHost";
import { FrostRest } from "../theme/frostRest";
import { coverDockTarget } from "../../libs/magneticDock";

// Plain JS shared with the JSX runtime (libs/jsx/surface.js).
const { SceneSurfaceScope } = require("../../libs/jsx/surface") as { SceneSurfaceScope: React.FC<{ children: React.ReactNode }> };

/** Keep profile motion short enough to follow the tap and the back gesture. */
export const PROFILE_OPEN_MS = 220;
export const PROFILE_CLOSE_MS = 120;
/** Uncovering a viewer that is already in place under the profile. */
export const PROFILE_WIPE_AWAY_MS = 240;
/** Covering it again. The viewer only goes once this is done (libs/profileCover). */
export const PROFILE_WIPE_BACK_MS = 260;

/**
 * Opening grows a little into place and is fully solid well before it stops.
 * Closing only fades, in place: a page that shrank over the one coming back
 * drew a second, smaller copy of every bar and button next to the real ones.
 */
function useProfileMotion() {
  const progress = useSharedValue(0);
  const grow = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, progress.value * 1.5),
    transform: [{ translateY: (1 - grow.value) * 16 }, { scale: 0.94 + grow.value * 0.06 }],
  }));
  return { progress, grow, style };
}

/** Keep Android media in the activity window, where AppState can track focus. */
export default function ProfileSurface({ visible, held, wipe, keepMounted, onClose, onOpenComplete, onCloseComplete, onWindowShown, onNeverShown, children }: {
  visible: boolean;
  /** Android: closed, but solid until what was opened from it is in place under it. */
  held?: boolean;
  /**
   * Android: a full-screen viewer comes or goes under it. The profile is
   * uncovered from the bottom up, and covers it again from the top down
   * before the viewer goes. Fading showed both pages through each other.
   */
  wipe?: boolean;
  /** Android: stay built while hidden, so the same profile can come straight back. */
  keepMounted?: boolean;
  onClose: () => void;
  /** The page has finished arriving, so its content can be built. */
  onOpenComplete?: () => void;
  /** The page has finished fading away and is no longer drawn. */
  onCloseComplete?: () => void;
  /** iPhone: the profile's window is really on screen. */
  onWindowShown?: () => void;
  /** iPhone: the window was turned down twice. Defaults to closing the profile. */
  onNeverShown?: () => void;
  children: React.ReactNode;
}) {
  // Glass read its place while the page was still small and on its way in, and
  // kept it: the blurred picture stopped short of the pane's right edge.
  const [arrivals, setArrivals] = useState(0);
  const handleOpened = useCallback(() => {
    setArrivals((n) => n + 1);
    onOpenComplete?.();
  }, [onOpenComplete]);
  // Before the launch logo asks where to land.
  useLayoutEffect(() => (visible ? coverDockTarget() : undefined), [visible]);
  const page = <FrostRest.Provider value={arrivals}>{children}</FrostRest.Provider>;
  if (Platform.OS !== "android") {
    return <IosProfileSurface visible={visible} onClose={onClose} onOpenComplete={handleOpened} onCloseComplete={onCloseComplete} onWindowShown={onWindowShown} onNeverShown={onNeverShown}>{page}</IosProfileSurface>;
  }
  return <AndroidProfileSurface visible={visible} held={held} wipe={wipe} keepMounted={keepMounted} onClose={onClose} onOpenComplete={handleOpened} onCloseComplete={onCloseComplete}>{page}</AndroidProfileSurface>;
}

/**
 * iPhone: the same short centre expansion as Android, over the page it opened
 * from. It used to be the system's full-screen sheet, which slides for about
 * half a second each way, so going through a few profiles felt slow next to
 * Android's 220ms.
 *
 * The page under it steps out of the way once it is up, so on a canvas theme
 * the live scenery shows through it, as on Android. A Modal's own fills are
 * solid, which put every profile on a flat colour (SceneSurfaceScope).
 *
 * Still a Modal, with its own motion switched off, because iPhone presents
 * some pages (a video, a live, the composer, a comments sheet) above the app's
 * root view: a page drawn inside that view would open underneath them.
 */
function IosProfileSurface({ visible, onClose, onOpenComplete, onCloseComplete, onWindowShown, onNeverShown, children }: {
  visible: boolean;
  onClose: () => void;
  onOpenComplete?: () => void;
  onCloseComplete?: () => void;
  onWindowShown?: () => void;
  onNeverShown?: () => void;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(visible);
  const { progress, grow, style: motion } = useProfileMotion();
  // Nothing to fade away on a first render that is closed: its "gone" would
  // reach the app while a profile link is still being opened.
  const opened = useRef(false);
  // Which try at putting the window up this is (see the open watch below).
  const [attempt, setAttempt] = useState(0);
  const shown = useRef(false);
  const latest = useRef({ onClose, onCloseComplete, onWindowShown, onNeverShown });
  latest.current = { onClose, onCloseComplete, onWindowShown, onNeverShown };

  useEffect(() => {
    if (visible) {
      opened.current = true;
      setMounted(true);
      // A close cut short leaves the page in place: it only fades back.
      if (progress.value === 0) grow.value = 0;
      grow.value = withTiming(1, { duration: PROFILE_OPEN_MS, easing: Easing.out(Easing.cubic) });
      progress.value = withTiming(1, { duration: PROFILE_OPEN_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (finished && onOpenComplete) runOnJS(onOpenComplete)();
      });
      return;
    }
    if (!opened.current) return;
    progress.value = withTiming(0, { duration: PROFILE_CLOSE_MS, easing: Easing.in(Easing.quad) }, (finished) => {
      if (!finished) return;
      runOnJS(setMounted)(false);
      if (onCloseComplete) runOnJS(onCloseComplete)();
    });
  }, [visible, progress, grow, onOpenComplete, onCloseComplete]);

  // The window has to go once the page has faded, even if the fade's own
  // "done" never comes back (cut short by another animation, the app set
  // aside mid-fade). A see-through window left up takes every tap on the
  // screen: the app looks fine and answers nothing until it is quit.
  useEffect(() => {
    if (visible || !mounted) return;
    const timer = setTimeout(() => {
      setMounted(false);
      latest.current.onCloseComplete?.();
    }, PROFILE_CLOSE_MS + CLOSE_BACKSTOP_MS);
    return () => clearTimeout(timer);
  }, [visible, mounted]);

  // The window going up is UIKit's call. When the screen underneath is busy
  // presenting or dismissing something else, UIKit turns it down without a
  // word, and React Native never asks again: the profile never shows, while
  // the page under it stays locked for it, so the app froze until it was
  // quit (opening a profile from Search, a follow). The window says when it
  // is up (onShow); without that it is put up once more, and if that fails
  // too the profile is closed so the page answers again.
  const windowUp = visible || mounted;
  useEffect(() => {
    if (!windowUp) {
      shown.current = false;
      setAttempt(0);
      return;
    }
    if (shown.current) return;
    const timer = setTimeout(() => {
      if (shown.current) return;
      reportWindowNotShown(attempt);
      if (attempt < 1) setAttempt(attempt + 1);
      else (latest.current.onNeverShown ?? latest.current.onClose)();
    }, OPEN_WATCH_MS);
    return () => clearTimeout(timer);
  }, [windowUp, attempt]);
  const handleShow = useCallback(() => {
    shown.current = true;
    latest.current.onWindowShown?.();
  }, []);

  // The window goes only once the page has faded out, or Back would cut it off.
  if (!visible && !mounted) return null;
  return (
    <Modal key={attempt} visible transparent animationType="none" presentationStyle="overFullScreen"
      onRequestClose={onClose} onShow={handleShow} statusBarTranslucent>
      <Animated.View pointerEvents={visible ? "auto" : "none"} style={[StyleSheet.absoluteFill, motion]}>
        <SceneSurfaceScope>{children}</SceneSurfaceScope>
      </Animated.View>
      <ItemMenuHost nested active={visible} />
      <SafetyHost nested active={visible} />
    </Modal>
  );
}

/** Past the fade's own length, the window is taken down anyway. */
const CLOSE_BACKSTOP_MS = 600;
/**
 * How long the window has to come up. It is up within a frame or two when it
 * works; this leaves room for a slow phone and a busy moment.
 */
const OPEN_WATCH_MS = 2_500;

function reportWindowNotShown(attempt: number) {
  try {
    require("../../libs/errorReporter").reportError("ProfileSurface", ["profile window never showed"], {
      level: "info",
      metadata: { attempt, then: attempt < 1 ? "put up again" : "closed" },
    });
  } catch {}
}

/**
 * Expand from the centre on the UI thread, keeping the source page behind it.
 * The full-height slide made an ordinary profile feel like a modal sheet.
 */
function AndroidProfileSurface({ visible, held = false, wipe = false, keepMounted, onClose, onOpenComplete, onCloseComplete, children }: {
  visible: boolean;
  held?: boolean;
  wipe?: boolean;
  keepMounted?: boolean;
  onClose: () => void;
  onOpenComplete?: () => void;
  onCloseComplete?: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const behindButtons = useBehindButtons();
  const { progress, grow, style: motion } = useProfileMotion();
  // How much of the profile shows, from the top down.
  const shown = useSharedValue(1);
  const travel = useWindowDimensions().height + insets.top + insets.bottom;
  // See IosProfileSurface.
  const opened = useRef(false);
  const wipeRef = useRef(wipe);
  wipeRef.current = wipe;
  const frame = useAnimatedStyle(() => ({ transform: [{ translateY: (shown.value - 1) * travel }] }), [travel]);
  const still = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - shown.value) * travel }] }), [travel]);

  // Before paint, so the first frame of a return is not the whole profile.
  useLayoutEffect(() => {
    if (visible) {
      opened.current = true;
      setMounted(true);
      if (wipeRef.current) {
        progress.value = 1;
        grow.value = 1;
        shown.value = 0;
        shown.value = withTiming(1, { duration: PROFILE_WIPE_BACK_MS, easing: Easing.out(Easing.quad) }, (finished) => {
          if (finished && onOpenComplete) runOnJS(onOpenComplete)();
        });
        return;
      }
      shown.value = 1;
      // A close cut short leaves the page in place: it only fades back.
      if (progress.value === 0) grow.value = 0;
      grow.value = withTiming(1, { duration: PROFILE_OPEN_MS, easing: Easing.out(Easing.cubic) });
      progress.value = withTiming(1, { duration: PROFILE_OPEN_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (finished && onOpenComplete) runOnJS(onOpenComplete)();
      });
      return;
    }
    if (held || !opened.current) return;
    if (wipeRef.current) {
      shown.value = withTiming(0, { duration: PROFILE_WIPE_AWAY_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (!finished) return;
        progress.value = 0;
        runOnJS(setMounted)(false);
        if (onCloseComplete) runOnJS(onCloseComplete)();
      });
      return;
    }
    // Fast at first, while the page under it comes back (UnderProfile): the
    // words of both are only there together for a frame or three.
    progress.value = withTiming(0, { duration: PROFILE_CLOSE_MS, easing: Easing.out(Easing.quad) }, (finished) => {
      if (!finished) return;
      runOnJS(setMounted)(false);
      if (onCloseComplete) runOnJS(onCloseComplete)();
    });
  }, [visible, held, progress, grow, shown, onOpenComplete, onCloseComplete]);

  useBackPress(onClose, visible);

  // Rendered in the same commit as the tap, not an effect later.
  if (!visible && !mounted && !keepMounted) return null;
  return (
    <Animated.View
      pointerEvents={visible ? "auto" : "none"}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      style={[StyleSheet.absoluteFill, {
        top: -insets.top, bottom: behindButtons ? 0 : -insets.bottom,
        left: -insets.left, right: -insets.right,
        overflow: "hidden",
      }, frame]}>
      <Animated.View style={[StyleSheet.absoluteFill, still]}>
        <Animated.View style={[StyleSheet.absoluteFill, motion]}>
          {children}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
