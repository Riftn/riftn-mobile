import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  useSharedValue,
  useAnimatedStyle,
  useAnimatedScrollHandler,
  withTiming,
  cancelAnimation,
  Easing,
} from 'react-native-reanimated';
import type { LayoutChangeEvent, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import { onRevealNavChrome } from '../libs/nav-chrome-reveal';

const ANIM_DURATION = 380;
const ANIM_CONFIG = { duration: ANIM_DURATION, easing: Easing.bezier(0.25, 1, 0.5, 1) };

const TOP_THRESHOLD = 60;
// 18px is inside the noise band of a normal fling — a finger that wobbles a
// couple of pixels the other way flipped the header, and the reversal was
// visible as a stutter. 40px is still well under a deliberate direction change.
const SCROLL_DEAD_ZONE = 40;
const JUMP_GUARD = 300;
// Must be >= ANIM_DURATION. At 250ms a second toggle could land while the first
// was still animating, cancelAnimation would tear it out mid-flight and the
// header would reverse from a partial offset — the "header flapping" jitter.
const COOLDOWN_MS = ANIM_DURATION;

/**
 * @param collapseHeight How far the header is allowed to slide, in points.
 *   Defaults to its whole measured height. Pass the height of the chrome at its
 *   top — the ScreenHeader — to take only that away and leave the rest of the
 *   header pinned to the top edge. SearchScreen does: its header IS the search
 *   box, and part-way down a list of results is exactly when someone reaches
 *   back for it. Clamped to the measured height, so an over-large value just
 *   gives the default behaviour back.
 */
export const useCollapsibleHeader = ({ collapseHeight, initialHeight = 0, held = false, clearOf = 0 }: { collapseHeight?: number; /** The clock's strip above the page: a hidden header goes past it too, or its last row stayed there, written through the time. */ clearOf?: number; /** Keeps the header in place, whatever the list behind it does. */ held?: boolean; /** The height measured on an earlier run, so the first render already has it. */ initialHeight?: number } = {}) => {
  const translateY = useSharedValue(0);
  const scrollOffset = useSharedValue(0);
  const headerHeightSV = useSharedValue(initialHeight);
  const visibleSV = useSharedValue(1);
  // Mirrored into a shared value for the worklet path and a ref for the JS one,
  // the same split every other measurement in here already uses.
  const collapseHeightSV = useSharedValue(0);
  const collapseHeightRef = useRef(0);
  const clearOfSV = useSharedValue(clearOf);
  const clearOfRef = useRef(clearOf);
  clearOfRef.current = clearOf;
  useEffect(() => { clearOfSV.value = clearOf; }, [clearOf, clearOfSV]);

  const wPrevY = useSharedValue(0);
  const wAccum = useSharedValue(0);
  const wLastToggle = useSharedValue(0);

  const jsPrevY = useRef(0);
  const jsAccum = useRef(0);
  const jsVisible = useRef(true);
  const jsLastToggle = useRef(0);
  const heightRef = useRef(initialHeight);

  const [headerHeight, setHeaderHeight] = useState(initialHeight);

  useEffect(() => {
    const limit = collapseHeight && collapseHeight > 0 ? collapseHeight : 0;
    collapseHeightRef.current = limit;
    collapseHeightSV.value = limit;
  }, [collapseHeight, collapseHeightSV]);

  // Something opened over the list (Home's post page) sits under this header.
  // The list can still be gliding from the flick before the tap, and it used
  // to take the header away from the page on top of it.
  const heldSV = useSharedValue(held);
  const heldRef = useRef(held);
  heldRef.current = held;
  useEffect(() => { heldSV.value = held; }, [held, heldSV]);

  const headerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const takeHeight = useCallback((h: number) => {
    // Repeated identical layout events must not invalidate every list cell.
    if (h > 0 && h !== heightRef.current) {
      heightRef.current = h;
      headerHeightSV.value = h;
      setHeaderHeight(h);
    }
  }, [headerHeightSV]);
  const onHeaderLayout = useCallback((e: LayoutChangeEvent) => takeHeight(e.nativeEvent.layout.height), [takeHeight]);

  // The layout event comes a moment after the first frame. Until then the list
  // had no room left for the header, drew its rows under it and then jumped
  // down (Leaderboard, Communities). Measured here, the first frame is right.
  const headerRef = useRef<any>(null);
  useLayoutEffect(() => {
    const header = headerRef.current as { getBoundingClientRect?: () => { height: number } } | null;
    takeHeight(header?.getBoundingClientRect?.().height ?? 0);
  }, [takeHeight]);

  const animateTo = (target: number) => {
    'worklet';
    cancelAnimation(translateY);
    translateY.value = withTiming(target, ANIM_CONFIG);
    visibleSV.value = target === 0 ? 1 : 0;
  };

  const driveWorklet = (scrollY: number) => {
    'worklet';
    scrollOffset.value = Math.max(0, scrollY);
    const h = headerHeightSV.value;
    if (h <= 0) return;

    const delta = scrollY - wPrevY.value;
    wPrevY.value = scrollY;
    if (scrollY <= TOP_THRESHOLD) {
      if (visibleSV.value !== 1) {
        animateTo(0);
        wLastToggle.value = Date.now();
      }
      wAccum.value = 0;
      return;
    }
    // A jump back to the top must restore the header before this guard.
    if (heldSV.value || Math.abs(delta) > JUMP_GUARD) { wAccum.value = 0; return; }

    if ((delta > 0 && wAccum.value < 0) || (delta < 0 && wAccum.value > 0)) {
      wAccum.value = 0;
    }
    wAccum.value += delta;

    const now = Date.now();
    if (now - wLastToggle.value < COOLDOWN_MS) return;

    // Only hide once the header's own band has been scrolled past. The feed's
    // top spacer is a fixed `headerInset` tall, so hiding earlier would leave a
    // blank strip where the header used to be.
    if (wAccum.value > SCROLL_DEAD_ZONE && visibleSV.value === 1 && scrollY > h) {
      const limit = collapseHeightSV.value;
      animateTo(-(limit > 0 && limit < h ? limit : h + clearOfSV.value));
      wAccum.value = 0;
      wLastToggle.value = now;
    } else if (wAccum.value < -SCROLL_DEAD_ZONE && visibleSV.value === 0) {
      animateTo(0);
      wAccum.value = 0;
      wLastToggle.value = now;
    }
  };

  /**
   * Start measuring scroll travel from `scrollY` without moving the header.
   * Home shares one header between several lists; the first event from a list
   * that was not the one driving it must not be read as travel from the other
   * list's offset (a 200pt "scroll" that was really a page turn).
   */
  const rebaseWorklet = (scrollY: number) => {
    'worklet';
    wPrevY.value = scrollY;
    wAccum.value = 0;
    scrollOffset.value = Math.max(0, scrollY);
  };

  // Empty deps: the worklet reads only shared values and constants. Without
  // them Reanimated rebuilds the handler on every render (its closure is new
  // each time), which hands every list a new onScroll, defeats
  // memo(InfiniteVideoFeed), and under FlashList re-measures every mounted cell.
  const scrollHandler = useAnimatedScrollHandler(
    {
      onScroll: (event) => {
        'worklet';
        driveWorklet(event.contentOffset.y);
      },
    },
    [],
  );

  const driveJS = useCallback(
    (scrollY: number) => {
      scrollOffset.value = Math.max(0, scrollY);
      const h = heightRef.current;
      if (h <= 0) return;

      const delta = scrollY - jsPrevY.current;
      jsPrevY.current = scrollY;
      if (scrollY <= TOP_THRESHOLD) {
        if (!jsVisible.current) {
          jsVisible.current = true;
          jsLastToggle.current = Date.now();
          animateTo(0);
        }
        jsAccum.current = 0;
        return;
      }
      if (heldRef.current || Math.abs(delta) > JUMP_GUARD) { jsAccum.current = 0; return; }

      if ((delta > 0 && jsAccum.current < 0) || (delta < 0 && jsAccum.current > 0)) {
        jsAccum.current = 0;
      }
      jsAccum.current += delta;

      const now = Date.now();
      if (now - jsLastToggle.current < COOLDOWN_MS) return;

      if (jsAccum.current > SCROLL_DEAD_ZONE && jsVisible.current && scrollY > h) {
        jsVisible.current = false;
        jsLastToggle.current = now;
        jsAccum.current = 0;
        const limit = collapseHeightRef.current;
        animateTo(-(limit > 0 && limit < h ? limit : h + clearOfRef.current));
      } else if (jsAccum.current < -SCROLL_DEAD_ZONE && !jsVisible.current) {
        jsVisible.current = true;
        jsLastToggle.current = now;
        jsAccum.current = 0;
        animateTo(0);
      }
    },
    [translateY, scrollOffset],
  );

  const handleScrollOffset = useCallback(
    (offsetY: number, _deltaY: number) => {
      driveJS(offsetY);
    },
    [driveJS],
  );

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      driveJS(e.nativeEvent.contentOffset.y);
    },
    [driveJS],
  );

  const handleScrollEnd = useCallback(() => {}, []);

  const showHeader = useCallback(() => {
    jsVisible.current = true;
    jsAccum.current = 0;
    jsLastToggle.current = Date.now();
    // The worklet path keeps its own accumulator, and every screen that drives
    // this hook with `scrollHandler` uses that one. Leaving it holding the
    // scroll-down travel that was in flight when the header was shown
    // programmatically meant the very next scroll event could push it straight
    // back over SCROLL_DEAD_ZONE and hide the header again.
    wAccum.value = 0;
    wLastToggle.value = Date.now();
    cancelAnimation(translateY);
    translateY.value = withTiming(0, ANIM_CONFIG);
    visibleSV.value = 1;
  }, [translateY, visibleSV, wAccum, wLastToggle]);

  // Back (or any switch) to this screen brings the header back with it.
  // Already showing: nothing to do, and no animation restarted.
  useEffect(
    () =>
      onRevealNavChrome(() => {
        if (visibleSV.value === 1) return;
        showHeader();
      }),
    [showHeader, visibleSV],
  );

  return {
    translateY,
    /** 1 while the header is meant to be on screen, 0 once a scroll down took it. */
    visible: visibleSV,
    scrollOffset,
    headerHeight,
    headerAnimatedStyle,
    scrollHandler,
    handleScroll,
    handleScrollOffset,
    handleScrollEnd,
    onHeaderLayout,
    takeHeaderHeight: takeHeight,
    headerRef,
    showHeader,
    driveWorklet,
    rebaseWorklet,
  };
};
