import React, { createContext, memo, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import Animated, { measure, useAnimatedRef, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { frostClock, readFrostClock, scaleAlpha, useBackdropFrost, type Frost } from '../../libs/backdropFrost';
import { useFrostFollowSwitch, type FrostFollow, type HostView } from '../../libs/frostFollow';
import { pageFrost } from '../../libs/pageFrost';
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
 *
 * `page` is for a pane on an ordinary page: it follows the scroller it sits
 * in. Give it `placer` too and call that when the pane itself is laid out, so
 * a pane pushed down by content above it lines up again.
 */
export type FrostPlacer = { place(): void };
export const CardFrost = memo(function CardFrost({ radius, tint, page, placer }: { radius: number; tint?: unknown; page?: boolean; placer?: Ref<FrostPlacer> }) {
  const frost = useBackdropFrost();
  const follow = useContext(FrostFollowContext);
  if (!frost) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      {follow ? <FollowingPicture frost={frost} follow={follow} placer={placer} /> : page ? <PagePicture frost={frost} placer={placer} /> : <ClockedPicture frost={frost} />}
      {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: scaleAlpha(tint, VEIL) }]} /> : null}
    </View>
  );
});

type ShownFrost = NonNullable<Frost>;
const fitOf = (frost: ShownFrost) => (frost.fit === 'cover' ? 'cover' : 'stretch');
const pictureBox = (frost: ShownFrost) => ({ position: 'absolute', left: 0, top: 0, width: frost.width, height: frost.height }) as const;

/** Reads its own spot on every frame a feed moves: bars, sheets and lists that don't carry their frost. */
function ClockedPicture({ frost, covers, placer }: { frost: ShownFrost; covers?: boolean; placer?: Ref<FrostPlacer> }) {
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
    if (!covers) return { opacity: 1, transform: [{ translateX: -m.pageX }, { translateY: -m.pageY }] };
    // Nothing moves this one later, so wherever it starts it is filled to its edges.
    const height = Math.max(frost.height, m.height);
    return { opacity: 1, height, transform: [{ translateX: -m.pageX }, { translateY: -Math.max(0, Math.min(m.pageY, height - m.height)) }] };
  });
  // A card that mounts or moves in the list re-reads its spot once.
  // Never read a UI shared value from JS or invalidate every other card
  // when a recycled row changes size.
  const onLayout = useCallback(() => { layout.value = ++revision.current; }, [layout]);
  useImperativeHandle(placer, () => ({ place: onLayout }), [onLayout]);
  return (
    <Animated.View ref={box} collapsable={false} onLayout={onLayout} style={StyleSheet.absoluteFill}>
      <Animated.Image source={{ uri: frost.uri }} fadeDuration={0} resizeMode={fitOf(frost)} style={[pictureBox(frost), shift]} />
    </Animated.View>
  );
}

/** A pane on an ordinary page: with the page's own scroller, or still when it isn't in one. */
function PagePicture({ frost, placer }: { frost: ShownFrost; placer?: Ref<FrostPlacer> }) {
  const follows = useFrostFollowSwitch();
  const [still, setStill] = useState(false);
  const stay = useCallback(() => setStill(true), []);
  return follows && !still
    ? <FollowingPicture frost={frost} follow={pageFrost} placer={placer} onStill={stay} />
    : <ClockedPicture frost={frost} covers placer={placer} />;
}

/**
 * In a list that carries its rows' frost: up and down comes with the scroll
 * event itself, so nothing here runs while the list moves. Sideways only
 * changes when the row is laid out or its page is swiped.
 */
function FollowingPicture({ frost, follow, placer, onStill }: {
  frost: ShownFrost;
  follow: Pick<FrostFollow, 'add'> | typeof pageFrost;
  placer?: Ref<FrostPlacer>;
  /** Told when the pane turns out not to be in a scroller. */
  onStill?: () => void;
}) {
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
    if (!added) {
      onStill?.();
      return;
    }
    return () => {
      row.current = null;
      added.remove();
    };
  }, [box, follow, onStill, readAcross]);
  const onLayout = useCallback(() => {
    readAcross();
    row.current?.place();
  }, [readAcross]);
  useImperativeHandle(placer, () => ({ place: onLayout }), [onLayout]);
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
