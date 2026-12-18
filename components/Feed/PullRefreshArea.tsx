import { TrackedListScroll, type ListMotion } from "../common/TrackedListScroll";
import React, { createContext, forwardRef, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, View, type ScrollViewProps } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SwipeBackPan } from "../../hooks/useSwipeBack";
import PullRefreshMark, { PULL_HOLD, PULL_HOLD_MAX_MS } from "./PullRefreshMark";
import { PULL_CANCEL_MS, PULL_RETURN_MS, pullForDrag, pullShouldRefresh, pullSpringProgress } from "../../libs/pill-pull-motion";

/** A list scrolled this recently (ms) is still gliding from a fling. */
const SCROLL_SETTLE_MS = 140;

type AreaList = ListMotion;
const AreaContext = createContext<AreaList | null>(null);

/**
 * The list's scroll view inside a PullRefreshArea (FlatList / FlashList:
 * `renderScrollComponent={PullRefreshScrollView}`). It tells the area where
 * the list is and shares the finger with it. Outside an area it is a plain
 * ScrollView.
 */
export const PullRefreshScrollView = forwardRef<ScrollView, ScrollViewProps>(function PullRefreshScrollView(props, ref) {
  const area = useContext(AreaContext);
  if (!area) return <ScrollView ref={ref} {...props} />;
  return <TrackedListScroll {...props} ref={ref} motion={area} refreshControl={undefined} />;
});

/**
 * Pull to refresh that always answers the finger: pulled down from the top
 * of the list, the rows lower with it and a refresh mark turns in the gap;
 * let go past the mark's full turn and the list holds there with a spinner
 * until the refresh reports back. Replaces the native RefreshControl, whose
 * spinner the app hides, so a pull showed nothing and only a very long one
 * (about twice the spinner's travel) refreshed at all.
 */
export default function PullRefreshArea({ refreshing, onRefresh, enabled = true, children }: {
  refreshing: boolean;
  onRefresh: () => void;
  enabled?: boolean;
  children: React.ReactNode;
}) {
  const scrollY = useSharedValue(0);
  const lastScrollAt = useSharedValue(0);
  // Linked to the page's swipe back (if any): on iOS the list's own pan
  // otherwise cancels the back pan, so a sideways drag only went back after
  // several tries (Messages, Explore). Same link as SwipeBackScroll.
  const backPan = useContext(SwipeBackPan);
  const native = useMemo(() => {
    const gesture = Gesture.Native();
    if (backPan) gesture.shouldCancelWhenOutside(false).simultaneousWithExternalGesture(backPan);
    return gesture;
  }, [backPan]);
  const area = useMemo(() => ({ gesture: native, scrollY, lastScrollAt }), [native, scrollY, lastScrollAt]);

  const pull = useSharedValue(0);
  const armed = useSharedValue(false);
  const pulling = useSharedValue(false);
  const holding = useSharedValue(false);
  const busy = useSharedValue(refreshing);
  const [spinning, setSpinning] = useState(false);
  const refreshingRef = useRef(refreshing);
  refreshingRef.current = refreshing;

  const settle = useCallback(() => {
    holding.value = false;
    pull.value = withTiming(0, { duration: PULL_RETURN_MS, easing: pullSpringProgress });
    setSpinning(false);
  }, [holding, pull]);
  const run = useCallback(() => {
    setSpinning(true);
    onRefresh();
    // A refresh that was skipped (one already running) never reports back.
    setTimeout(() => { if (!refreshingRef.current && holding.value) settle(); }, 700);
  }, [onRefresh, holding, settle]);
  useEffect(() => {
    busy.value = refreshing;
    if (!refreshing && holding.value) settle();
  }, [refreshing, busy, holding, settle]);
  useEffect(() => {
    if (!spinning) return;
    const timer = setTimeout(settle, PULL_HOLD_MAX_MS);
    return () => clearTimeout(timer);
  }, [spinning, settle]);

  const pan = useMemo(() => Gesture.Pan()
    .enabled(enabled)
    .maxPointers(1)
    .activeOffsetY(10)
    .failOffsetY(-10)
    .failOffsetX([-16, 16])
    .simultaneousWithExternalGesture(native)
    // A slanted swipe back drifts down past this pan's 10 pt before it is
    // sideways enough to claim, and the pull then cancelled it under the
    // arrow. The pull waits for the back drag to give up instead (it does
    // within 14 pt of a plain downward pull).
    .requireExternalGestureToFail(...(backPan ? [backPan] : []))
    .onTouchesDown((_event, state) => {
      if (scrollY.value > 1 || busy.value || holding.value) state.fail();
    })
    .onBegin(() => {
      armed.value = scrollY.value <= 1 && Date.now() - lastScrollAt.value > SCROLL_SETTLE_MS && !busy.value && !holding.value;
      pulling.value = false;
    })
    .onUpdate((e) => {
      if (!armed.value) return;
      if (!pulling.value) {
        if (scrollY.value > 1 || e.translationY < -4) { armed.value = false; return; }
        if (e.translationY <= 0) return;
        pulling.value = true;
      }
      pull.value = pullForDrag(e.translationY);
    })
    .onEnd((e) => {
      if (!pulling.value) return;
      pulling.value = false;
      armed.value = false;
      if (pullShouldRefresh(pull.value, e.velocityY) && !busy.value) {
        holding.value = true;
        pull.value = withTiming(PULL_HOLD, { duration: PULL_RETURN_MS, easing: pullSpringProgress });
        runOnJS(run)();
      } else {
        pull.value = withTiming(0, { duration: PULL_CANCEL_MS, easing: pullSpringProgress });
      }
    })
    .onFinalize(() => {
      if (pulling.value && !holding.value) pull.value = withTiming(0, { duration: PULL_CANCEL_MS, easing: pullSpringProgress });
      pulling.value = false;
      armed.value = false;
    }), [enabled, native, backPan, scrollY, lastScrollAt, busy, holding, armed, pulling, pull, run]);

  const listStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));
  return (
    <GestureDetector gesture={pan}>
      <View style={styles.root}>
        <PullRefreshMark pull={pull} holding={holding} spinning={spinning} />
        <Animated.View style={[styles.root, listStyle]}>
          <AreaContext.Provider value={area}>{children}</AreaContext.Provider>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden" },
});
