import React, { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import Animated, { measure, useAnimatedRef, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { frostClock, readFrostClock, scaleAlpha, useBackdropFrost, type Frost } from '../../libs/backdropFrost';
import type { FrostFollow, HostView } from '../../libs/frostFollow';
import { pagerPageIntersectsViewport } from '../../libs/pagerVisibility';

export const FrostPage = createContext<{ index: number; progress: SharedValue<number> } | null>(null);
/** Set by a list that carries its rows' frost with its own scroll (hooks/useFrostFollow). */
export const FrostFollowContext = createContext<FrostFollow | null>(null);

/** How much of the card's own tint stays over the frost. Web's phone cards
 *  sit near 45% smoke over a 24px blur; the app's tints run 70-86%, so this
 *  lands them around 50%: the blurred wallpaper reads through as glass. */
const VEIL = 0.62;
/** measure() runs on the UI runtime on phones; on web everything is one thread. */
const IS_WEB = Platform.OS === 'web';

/**
 * Frosted glass behind a feed card: the shared blurred copy of the wallpaper
 * (libs/backdropFrost), shifted so each card shows the part of the wallpaper
 * that is actually behind it, with the card's own tint laid over it.
 *
 * Returns null until the backdrop has posted a picture, so the card keeps its
 * plain tint (callers pass that tint here and drop it from the card only when
 * `useCardFrost()` says the frost is up).
 */
export const CardFrost = memo(function CardFrost({ radius, tint }: { radius: number; tint?: unknown }) {
  const frost = useBackdropFrost();
  const follow = useContext(FrostFollowContext);
  if (!frost) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      {follow ? <FollowingPicture frost={frost} follow={follow} /> : <ClockedPicture frost={frost} />}
      {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: scaleAlpha(tint, VEIL) }]} /> : null}
    </View>
  );
});

type ShownFrost = NonNullable<Frost>;
const fitOf = (frost: ShownFrost) => (frost.fit === 'cover' ? 'cover' : 'stretch');
const pictureBox = (frost: ShownFrost) => ({ position: 'absolute', left: 0, top: 0, width: frost.width, height: frost.height }) as const;

/** Reads its own spot on every frame a feed moves: bars, sheets and lists that don't carry their frost. */
function ClockedPicture({ frost }: { frost: ShownFrost }) {
  const box = useAnimatedRef<View>();
  const page = useContext(FrostPage);
  const layout = useSharedValue(0);
  const revision = useRef(0);
  useEffect(readFrostClock, []);
  const shift = useAnimatedStyle(() => {
    // Re-run while a feed moves (the clock ticks) and after layout.
    if (!IS_WEB && !globalThis._WORKLET) return { opacity: 0 };
    if (page && !pagerPageIntersectsViewport(page.index, page.progress.value)) return { opacity: 0 };
    layout.value;
    frostClock.value;
    const m = measure(box);
    if (!m) return { opacity: 0 };
    return { opacity: 1, transform: [{ translateX: -m.pageX }, { translateY: -m.pageY }] };
  });
  // A card that mounts or moves in the list re-reads its spot once.
  // Never read a UI shared value from JS or invalidate every other card
  // when a recycled row changes size.
  const onLayout = useCallback(() => { layout.value = ++revision.current; }, [layout]);
  return (
    <Animated.View ref={box} collapsable={false} onLayout={onLayout} style={StyleSheet.absoluteFill}>
      <Animated.Image source={{ uri: frost.uri }} fadeDuration={0} resizeMode={fitOf(frost)} style={[pictureBox(frost), shift]} />
    </Animated.View>
  );
}

/**
 * In a list that carries its rows' frost: up and down comes with the scroll
 * event itself, so nothing here runs while the list moves. Sideways only
 * changes when the row is laid out or its page is swiped.
 */
function FollowingPicture({ frost, follow }: { frost: ShownFrost; follow: FrostFollow }) {
  const box = useAnimatedRef<View>();
  const picture = useRef<Image>(null);
  const page = useContext(FrostPage);
  const layout = useSharedValue(0);
  const revision = useRef(0);
  const row = useRef<{ place(): void } | null>(null);
  const across = useAnimatedStyle(() => {
    if (!IS_WEB && !globalThis._WORKLET) return { opacity: 0 };
    if (page && !pagerPageIntersectsViewport(page.index, page.progress.value)) return { opacity: 0 };
    layout.value;
    const m = measure(box);
    if (!m) return { opacity: 0 };
    return { opacity: 1, transform: [{ translateX: -m.pageX }] };
  });
  const readAcross = useCallback(() => { layout.value = ++revision.current; }, [layout]);
  useLayoutEffect(() => {
    if (!box.current || !picture.current) return;
    const added = follow.add(box.current as unknown as HostView, picture.current, readAcross);
    row.current = added;
    return () => {
      row.current = null;
      added.remove();
    };
  }, [box, follow, readAcross]);
  const onLayout = useCallback(() => {
    readAcross();
    row.current?.place();
  }, [readAcross]);
  return (
    <Animated.View ref={box} collapsable={false} onLayout={onLayout} style={StyleSheet.absoluteFill}>
      <Animated.View style={[pictureBox(frost), across]}>
        <Image ref={picture} source={{ uri: frost.uri }} fadeDuration={0} resizeMode={fitOf(frost)} style={{ width: frost.width, height: frost.height }} />
      </Animated.View>
    </Animated.View>
  );
}

/** True once the frost picture is up: the card then drops its own fill. */
export function useCardFrost(): boolean {
  return !!useBackdropFrost();
}

declare global {
  // Reanimated sets this on the UI runtime.
  // eslint-disable-next-line no-var
  var _WORKLET: boolean | undefined;
}
