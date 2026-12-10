import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, I18nManager, Keyboard, Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { completesSwipeBack, pageSwipeAllowed, settlesSwipeBack, SWIPE_BACK_EDGE, SWIPE_BACK_PAGE_DISTANCE, SWIPE_BACK_SPRING, swipeBackProgress } from '../../libs/swipe-back';
import { setTabPeek, tabPeekReveal } from '../../navigation/tabPeek';
import { SwipeBackActions, SwipeBackEdgeOwner, SwipeBackPan, TabSlideBack, type BackAction, type ClaimEdgeSwipe, type RegisterBackAction } from '../../hooks/useSwipeBack';
import { PagerGestureProvider } from '../../context/PagerGestureContext';

export default function SwipeBackBoundary({ children, onBack, enabled = true, isFocused, allowIOS = false, protectSideways = false, slide = false, peekKey = null, focused }: {
  children: React.ReactNode;
  onBack?: BackAction;
  enabled?: boolean;
  isFocused?: () => boolean;
  /** For surfaces that own their dismissal and have no native-stack swipe. */
  allowIOS?: boolean;
  /** Reserve horizontal galleries and controls even near the edge. */
  protectSideways?: boolean;
  /**
   * The page can follow the finger (iPhone tab pages). Fixed for the life of
   * the screen: it adds the layer that moves.
   */
  slide?: boolean;
  /**
   * With `slide`: the tab route Back lands on. It is kept drawn under the
   * page while the swipe is held, and the page goes with the finger.
   */
  peekKey?: string | null;
  /** With `slide`: whether the page is the one on screen (puts it back in place on return). */
  focused?: boolean;
}) {
  const actions = useRef(new Map<symbol, BackAction>());
  const [hasAction, setHasAction] = useState(false);
  const locked = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const register = useCallback<RegisterBackAction>((action) => {
    const key = Symbol();
    actions.current.set(key, action);
    setHasAction(true);
    return () => {
      actions.current.delete(key);
      setHasAction(actions.current.size > 0);
    };
  }, []);
  // A screen with its own interactive edge back (see useOwnEdgeSwipe).
  const [edgeOwners, setEdgeOwners] = useState(0);
  const claimEdge = useCallback<ClaimEdgeSwipe>(() => {
    setEdgeOwners(count => count + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      setEdgeOwners(count => Math.max(0, count - 1));
    };
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // Read when the swipe ends. The navigators hand this boundary new `onBack`
  // and `isFocused` functions on every render of every mounted screen (each
  // navigation), and with them as dependencies the pan below was rebuilt and
  // pushed to its native handler each time, for nothing a swipe would notice.
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const back = useCallback((): boolean => {
    if (locked.current || isFocusedRef.current?.() === false) return false;
    const entries = Array.from(actions.current.values());
    const local = entries[entries.length - 1];
    const action = local ?? onBackRef.current;
    if (!action) return false;
    locked.current = true;
    Keyboard.dismiss();
    timer.current = setTimeout(() => { locked.current = false; }, 600);
    action();
    return true;
  }, []);
  const direction = I18nManager.isRTL ? -1 : 1;
  const screenWidth = Dimensions.get('window').width;
  // The page following the finger (slide + peekKey). `drag` is how far it
  // has gone; `sliding` is set once Home has been asked to stay under it.
  const drag = useSharedValue(0);
  const sliding = useSharedValue(false);
  const peekRef = useRef(peekKey);
  peekRef.current = peekKey;
  const slides = slide && !!peekKey;
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (resetTimer.current) clearTimeout(resetTimer.current); }, []);
  const startSlide = useCallback(() => {
    if (peekRef.current) setTabPeek(peekRef.current);
  }, []);
  // Let go far enough: the page is off screen with Home drawn under it, so
  // the tab switch itself shows nothing new. The page goes back in place only
  // once it has been taken off screen by the switch.
  const finishSlide = useCallback(() => {
    if (!back()) {
      drag.value = withSpring(0, SWIPE_BACK_SPRING);
      tabPeekReveal.value = withTiming(0, { duration: 160 });
      setTabPeek(null);
      if (resetTimer.current) clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => { tabPeekReveal.value = 1; }, 320);
      return;
    }
    setTabPeek(null);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => { drag.value = 0; tabPeekReveal.value = 1; }, 320);
  }, [back, drag]);
  // Let go too early: Home is taken away again once the page is back, and
  // only shown fully again once it is no longer drawn.
  const cancelSlide = useCallback(() => {
    setTabPeek(null);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => { tabPeekReveal.value = 1; }, 160);
  }, []);
  // The back arrow, as the same slide: Home is asked to stay under the page,
  // and once it has had a frame to draw the page leaves.
  const slideBack = useCallback((): boolean => {
    const key = peekRef.current;
    if (!key || sliding.value || locked.current || isFocusedRef.current?.() === false) return false;
    sliding.value = true;
    tabPeekReveal.value = 0;
    setTabPeek(key);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      tabPeekReveal.value = withTiming(1, { duration: 200 });
      drag.value = withTiming(screenWidth, { duration: 260, easing: Easing.out(Easing.cubic) }, (finished) => {
        'worklet';
        sliding.value = false;
        if (finished) runOnJS(finishSlide)();
        else runOnJS(cancelSlide)();
      });
    }));
    return true;
  }, [drag, sliding, screenWidth, finishSlide, cancelSlide]);
  // Back on this page: it is in place, whatever a hidden page missed.
  useEffect(() => {
    if (!slide || !focused) return;
    if (!sliding.value) drag.value = 0;
  }, [slide, focused, drag, sliding]);
  const pageStyle = useAnimatedStyle(() => (
    drag.value > 0 ? { transform: [{ translateX: drag.value * direction }] } : { transform: [{ translateX: 0 }] }
  ));
  const active = enabled && edgeOwners === 0 && (hasAction || !!onBack) && (Platform.OS !== 'ios' || allowIOS);
  // Where the finger went down: ordinary pages give the edge to Back; the
  // photo drawer reserves sideways lists, text fields and sliders there too.
  // Read on the UI thread, where the claim has to be made: a gesture's state
  // can only be set from a worklet.
  const pageOk = useSharedValue(false);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const fromEdge = useSharedValue(true);
  const multi = useSharedValue(false);
  const page = useRef<View>(null);
  const pagerRef = useRef<GestureType | undefined>(undefined);
  const markTouch = useCallback((event: GestureResponderEvent) => {
    pageOk.value = active && pageSwipeAllowed(event.target, page.current);
  }, [active, pageOk]);
  // The round arrow that comes in from the edge while the drag is held.
  const cueX = useSharedValue(0);
  const cueY = useSharedValue(0);
  const cueShown = useSharedValue(0);
  const cueStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, cueX.value * 1.6) * cueShown.value,
    transform: [
      { translateX: (-52 + 64 * cueX.value) * direction },
      { translateY: cueY.value },
      { scale: cueX.value >= 1 ? 1.08 : 0.8 + 0.2 * cueX.value },
    ],
  }));
  const gesture = useMemo(() => Gesture.Pan()
    .withRef(pagerRef)
    .enabled(active)
    // Decided by hand: a drag claims back only once it is clearly sideways,
    // so lists still scroll and inner swipes (pagers, reply swipes, pinch)
    // that claim at a smaller offset keep their drags.
    .manualActivation(true)
    .maxPointers(1)
    .onBegin(() => { 'worklet'; multi.value = false; })
    .onTouchesDown((event, state) => {
      'worklet';
      if (event.numberOfTouches > 1) { multi.value = true; state.fail(); return; }
      const touch = event.allTouches[0];
      if (!touch) return;
      startX.value = touch.absoluteX;
      startY.value = touch.absoluteY;
      fromEdge.value = (direction < 0 ? screenWidth - touch.absoluteX : touch.absoluteX) <= SWIPE_BACK_EDGE;
    })
    .onTouchesMove((event, state) => {
      'worklet';
      const touch = event.allTouches[0];
      if (!touch || event.numberOfTouches > 1) { multi.value = true; state.fail(); return; }
      const dx = (touch.absoluteX - startX.value) * direction;
      const dy = Math.abs(touch.absoluteY - startY.value);
      if (dy > 14 && dy >= Math.abs(dx)) { state.fail(); return; }
      if (dx < -14) { state.fail(); return; }
      const claim = fromEdge.value ? 14 : 24;
      if (dx > claim && dx > dy * 2) {
        if ((!fromEdge.value || protectSideways) && !pageOk.value) { state.fail(); return; }
        state.activate();
      }
    })
    .onStart((event) => {
      'worklet';
      if (slides) {
        // Home is drawn under the page from here on, faded out at first.
        sliding.value = true;
        tabPeekReveal.value = 0;
        drag.value = Math.max(0, event.translationX * direction);
        runOnJS(startSlide)();
        return;
      }
      cueY.value = Math.max(20, event.y - 22);
      cueShown.value = 1;
    })
    .onUpdate((event) => {
      'worklet';
      if (sliding.value) {
        const distance = Math.max(0, event.translationX * direction);
        drag.value = distance;
        tabPeekReveal.value = Math.min(1, swipeBackProgress(distance, screenWidth) * 2.5);
        return;
      }
      const need = fromEdge.value ? 64 : SWIPE_BACK_PAGE_DISTANCE;
      cueX.value = Math.min(1, Math.max(0, (event.translationX * direction) / need));
      cueY.value = Math.max(20, event.y - 22);
    })
    .onEnd((event, success) => {
      'worklet';
      if (sliding.value) {
        sliding.value = false;
        const velocity = event.velocityX * direction;
        if (success && !multi.value && settlesSwipeBack(drag.value, velocity, screenWidth)) {
          tabPeekReveal.value = withTiming(1, { duration: 160 });
          drag.value = withSpring(screenWidth, { ...SWIPE_BACK_SPRING, velocity: Math.max(0, velocity) }, (finished) => {
            'worklet';
            if (finished) runOnJS(finishSlide)();
          });
        } else {
          tabPeekReveal.value = withTiming(0, { duration: 160 });
          drag.value = withSpring(0, { ...SWIPE_BACK_SPRING, velocity: Math.min(0, velocity) }, () => {
            'worklet';
            runOnJS(cancelSlide)();
          });
        }
        return;
      }
      const need = fromEdge.value ? 64 : SWIPE_BACK_PAGE_DISTANCE;
      if (success && !multi.value && completesSwipeBack(event.translationX * direction, event.translationY, event.velocityX * direction, need)) runOnJS(back)();
    })
    .onFinalize(() => {
      'worklet';
      cueShown.value = withTiming(0, { duration: 160 });
      cueX.value = withTiming(0, { duration: 160 });
    }), [active, direction, screenWidth, back, pageOk, startX, startY, fromEdge, multi, cueX, cueY, cueShown, protectSideways, slides, sliding, drag, startSlide, finishSlide, cancelSlide]);
  return <TabSlideBack.Provider value={slides ? slideBack : null}>
  <SwipeBackActions.Provider value={register}>
    <SwipeBackEdgeOwner.Provider value={claimEdge}>
      <GestureDetector gesture={gesture}>
        <View ref={page} style={{ flex: 1 }} collapsable={false} onTouchStart={markTouch}>
          <SwipeBackPan.Provider value={active ? gesture : null}>
            {slide ? (
              <Animated.View style={[styles.fill, pageStyle]}>
                {protectSideways ? <PagerGestureProvider gestureRef={pagerRef}>{children}</PagerGestureProvider> : children}
              </Animated.View>
            ) : protectSideways ? <PagerGestureProvider gestureRef={pagerRef}>{children}</PagerGestureProvider> : children}
          </SwipeBackPan.Provider>
          <Animated.View pointerEvents="none" style={[styles.cue, I18nManager.isRTL ? { right: 0 } : { left: 0 }, cueStyle]}>
            <Ionicons name="arrow-back" size={20} color="#fff" style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined} />
          </Animated.View>
        </View>
      </GestureDetector>
    </SwipeBackEdgeOwner.Provider>
  </SwipeBackActions.Provider>
  </TabSlideBack.Provider>;
}

// A dark chip with a white arrow reads on every theme, like the arrow on media.
const styles = StyleSheet.create({
  fill: { flex: 1 },
  cue: {
    position: 'absolute', top: 0, width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', zIndex: 1000, elevation: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
});
