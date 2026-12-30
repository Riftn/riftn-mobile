import React, { createContext, memo, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref, type RefObject } from 'react';
import { Dimensions, Platform, StyleSheet, View, type ViewProps } from 'react-native';
import Animated, { measure, useAnimatedRef, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { FROST_FADE_MS, frostClock, frostJustCame, readFrostClock, useBackdropFrost, type Frost } from '../../libs/backdropFrost';
import { useFrostFollowSwitch, type FrostFollow, type HostView } from '../../libs/frostFollow';
import { pageFrost } from '../../libs/pageFrost';
import { pagerPageIntersectsViewport } from '../../libs/pagerVisibility';
import { useAppTheme } from '../../context/ThemeContext';
import { useSceneText } from '../../theme/sceneText';
import { OnPaneContext } from '../page/openPage';
import { FrostRest } from './frostRest';

/** `landed` counts the slides that have ended: a reading taken with the last step of one is a frame early, and left the pane half blurred. */
export const FrostPage = createContext<{ index: number; progress: SharedValue<number>; landed: SharedValue<number> } | null>(null);
/** Set by a list that carries its rows' frost with its own scroll (hooks/useFrostFollow). */
export const FrostFollowContext = createContext<FrostFollow | null>(null);

/** Reads the place again once the layer around it has come to rest. */
function usePlaceAtRest(place: () => void) {
  const rest = useContext(FrostRest);
  useEffect(() => { if (rest) place(); }, [rest, place]);
}

/** measure() runs on the UI runtime on phones; on web everything is one thread. */
const IS_WEB = Platform.OS === 'web';

/**
 * The glass behind a feed card: the shared, slightly softened copy of the
 * wallpaper (libs/backdropFrost), shifted so each card shows the part of the
 * wallpaper that is actually behind it. Clear, as the first Winter Drops drew
 * it: nothing is laid over it (web: scene-glass.css). `tint` is only what the
 * card wore until the picture came.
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
  const [arriving] = useState(frostJustCame);
  if (!frost) return null;
  const glass = follow ? <FollowingPicture frost={frost} follow={follow} placer={placer} />
    : page ? <PagePicture frost={frost} placer={placer} />
      : <ClockedPicture frost={frost} />;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      {glass}
      {arriving ? <Arriving tint={tint} /> : null}
    </View>
  );
});

const ARRIVE_MS = 280;
/**
 * The first glass after a start comes out from under the tint the pane had:
 * every pane on the page changed colour in one frame.
 *
 * It is the tint that fades, never the glass. A page that is covered by
 * another one is frozen, and a fade that runs there is lost: Home behind the
 * sign-in page kept its glass at zero for as long as the app was open. A lost
 * fade now only means the tint goes in one step.
 */
function Arriving({ tint }: { tint?: unknown }) {
  const [here, setHere] = useState(!!tint);
  const left = useSharedValue(1);
  useEffect(() => {
    left.value = withTiming(0, { duration: ARRIVE_MS });
    const gone = setTimeout(() => setHere(false), ARRIVE_MS + 40);
    return () => clearTimeout(gone);
  }, [left]);
  const fade = useAnimatedStyle(() => ({ opacity: left.value }));
  return here ? <Animated.View testID="frost-tint" style={[StyleSheet.absoluteFill, { backgroundColor: tint as string }, fade]} /> : null;
}

type ShownFrost = NonNullable<Frost>;
/** A chip further along a sideways row starts past the picture's edge: it takes the nearest part, so it is never clear glass. */
function acrossAt(x: number, width: number, picture: number) {
  'worklet';
  return -Math.max(0, Math.min(x, picture - width));
}
const fitOf = (frost: ShownFrost) => (frost.fit === 'cover' ? 'cover' : 'stretch');
/**
 * Where a pane stands, known before its first frame is drawn. What carries
 * the picture from then on (the list's own scroll, or a reading on the UI
 * thread) starts a few frames later, and until then every pane showed the top
 * of the wallpaper: a sheet of northern lights over the snow, then a swap.
 */
type Spot = { x: number; y: number; width: number; height: number };
function useFirstSpot(box: RefObject<unknown>, skip: boolean): Spot | null {
  const [spot, setSpot] = useState<Spot | null>(null);
  useLayoutEffect(() => {
    if (IS_WEB || skip) return;
    (box.current as HostView | null)?.measure?.((_x, _y, width, height, x, y) => {
      // Rows built ahead, below the edge, have the time to be placed.
      if (width > 0 && height > 0 && y < Dimensions.get('window').height && y + height > 0) setSpot({ x, y, width, height });
    });
  }, [box, skip]);
  return spot;
}
/** One copy of the scene. The old one fades off the one that takes over, which is whole from the start (see Arriving). */
function Copy({ uri, frost }: { uri: string; frost: ShownFrost }) {
  const goes = uri !== frost.uri;
  const seen = useSharedValue(1);
  useEffect(() => { seen.value = goes ? withTiming(0, { duration: FROST_FADE_MS }) : 1; }, [goes, seen]);
  const style = useAnimatedStyle(() => ({ opacity: seen.value }));
  return <Animated.Image source={{ uri }} fadeDuration={0} resizeMode={fitOf(frost)} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }, style]} />;
}
/** Fills the box that is moved to its place. Keyed by picture, so the copy that was there stays as it is, on top of the next. */
function Copies({ frost }: { frost: ShownFrost }) {
  return <>{[...new Set([frost.uri, frost.was])].map((uri) => (uri ? <Copy key={uri} uri={uri} frost={frost} /> : null))}</>;
}
const pictureBox = (frost: ShownFrost) => ({ position: 'absolute', left: 0, top: 0, width: frost.width, height: frost.height }) as const;

/** Reads its own spot on every frame a feed moves: bars, sheets and lists that don't carry their frost. */
function ClockedPicture({ frost, covers, placer }: { frost: ShownFrost; covers?: boolean; placer?: Ref<FrostPlacer> }) {
  const box = useAnimatedRef<View>();
  const page = useContext(FrostPage);
  const layout = useSharedValue(0);
  const revision = useRef(0);
  const spot = useFirstSpot(box, !!page);
  const room = spot ? Math.max(frost.height, spot.height) : 0;
  const first = spot && (covers
    ? { height: room, transform: [{ translateX: acrossAt(spot.x, spot.width, frost.width) }, { translateY: -Math.max(0, Math.min(spot.y, room - spot.height)) }] }
    : { transform: [{ translateX: -spot.x }, { translateY: -spot.y }] });
  useEffect(readFrostClock, []);
  const shift = useAnimatedStyle(() => {
    // Re-run while a feed moves (the clock ticks) and after layout.
    if (!IS_WEB && !globalThis._WORKLET) return { opacity: page ? 0 : 1 };
    if (page && !pagerPageIntersectsViewport(page.index, page.progress.value)) return { opacity: 0 };
    layout.value;
    frostClock.value;
    page?.landed.value;
    const m = measure(box);
    if (!m) return { opacity: 1 };
    if (!covers) return { opacity: 1, transform: [{ translateX: -m.pageX }, { translateY: -m.pageY }] };
    // Nothing moves this one later, so wherever it starts it is filled to its edges.
    const height = Math.max(frost.height, m.height);
    return { opacity: 1, height, transform: [{ translateX: page ? -m.pageX : acrossAt(m.pageX, m.width, frost.width) }, { translateY: -Math.max(0, Math.min(m.pageY, height - m.height)) }] };
  });
  // A card that mounts or moves in the list re-reads its spot once.
  // Never read a UI shared value from JS or invalidate every other card
  // when a recycled row changes size.
  const onLayout = useCallback(() => { layout.value = ++revision.current; }, [layout]);
  usePlaceAtRest(onLayout);
  useImperativeHandle(placer, () => ({ place: onLayout }), [onLayout]);
  return (
    <Animated.View ref={box} collapsable={false} onLayout={onLayout} style={StyleSheet.absoluteFill}>
      <Animated.View style={[pictureBox(frost), first, shift]}><Copies frost={frost} /></Animated.View>
    </Animated.View>
  );
}

/**
 * A pane that nothing scrolls. Its place is read before its first frame is
 * drawn: read on the UI thread it came later, and the sharp wallpaper stood
 * behind the words until then.
 */
function StillPicture({ frost, placer }: { frost: ShownFrost; placer?: Ref<FrostPlacer> }) {
  const box = useRef<View>(null);
  const [at, setAt] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const place = useCallback(() => {
    box.current?.measure((_x, _y, width, height, x, y) => {
      if (!(width > 0 && height > 0)) return;
      setAt((was) => (was && was.x === x && was.y === y && was.width === width && was.height === height ? was : { x, y, width, height }));
    });
  }, []);
  useLayoutEffect(place, [place]);
  usePlaceAtRest(place);
  useImperativeHandle(placer, () => ({ place }), [place]);
  const height = Math.max(frost.height, at?.height ?? 0);
  return (
    <View ref={box} collapsable={false} onLayout={place} style={StyleSheet.absoluteFill}>
      <View
        style={[pictureBox(frost), { height }, at && { transform: [
          { translateX: acrossAt(at.x, at.width, frost.width) },
          { translateY: -Math.max(0, Math.min(at.y, height - at.height)) },
        ] }]}
      >
        <Copies frost={frost} />
      </View>
    </View>
  );
}

/** A pane on an ordinary page: with the page's own scroller, or still when it isn't in one. */
function PagePicture({ frost, placer }: { frost: ShownFrost; placer?: Ref<FrostPlacer> }) {
  const follows = useFrostFollowSwitch();
  const [still, setStill] = useState(false);
  const stay = useCallback(() => setStill(true), []);
  const swiped = !!useContext(FrostPage);
  if (still && !swiped) return <StillPicture frost={frost} placer={placer} />;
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
  const picture = useRef<View>(null);
  const page = useContext(FrostPage);
  const alone = follow === pageFrost && !page;
  const layout = useSharedValue(0);
  const revision = useRef(0);
  const row = useRef<{ place(): void } | null>(null);
  const spot = useFirstSpot(box, !!page);
  const across = useAnimatedStyle(() => {
    if (!IS_WEB && !globalThis._WORKLET) return { opacity: page ? 0 : 1 };
    if (page && !pagerPageIntersectsViewport(page.index, page.progress.value)) return { opacity: 0 };
    layout.value;
    page?.landed.value;
    const m = measure(box);
    if (!m) return { opacity: 1 };
    return { opacity: 1, transform: [{ translateX: alone ? acrossAt(m.pageX, m.width, frost.width) : -m.pageX }] };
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
  usePlaceAtRest(onLayout);
  useImperativeHandle(placer, () => ({ place: onLayout }), [onLayout]);
  return (
    <Animated.View ref={box} collapsable={false} onLayout={onLayout} style={StyleSheet.absoluteFill}>
      <Animated.View style={[pictureBox(frost), spot && { transform: [{ translateX: alone ? acrossAt(spot.x, spot.width, frost.width) : -spot.x }] }, across]}>
        <View ref={picture} collapsable={false} style={[{ width: frost.width, height: frost.height }, spot && { transform: [{ translateY: -spot.y }] }]}><Copies frost={frost} /></View>
      </Animated.View>
    </Animated.View>
  );
}

/** True once the frost picture is up: the card then drops its own fill. */
export function useCardFrost(): boolean {
  return !!useBackdropFrost();
}

/**
 * A card on a page in the theme's own material (`skin.card` in `style`), with
 * the wallpaper blurred behind it like behind a feed card. A plain view where
 * the theme has no wallpaper, the style has no card, or it is already on a
 * pane or in a sheet, which have their own glass.
 */
export function FrostCard({ style, onLayout, children, ...props }: ViewProps) {
  const { skin } = useAppTheme();
  const placer = useRef<FrostPlacer>(null);
  const frostUp = useCardFrost();
  const onPane = useContext(OnPaneContext);
  const { backgroundColor, borderRadius } = StyleSheet.flatten(style) ?? {};
  const glass = frostUp && !onPane && !!skin && backgroundColor === skin.card.backgroundColor;
  // One shape for both: the words stay mounted when the picture arrives.
  return (
    <View {...props} onLayout={glass ? (e) => { placer.current?.place(); onLayout?.(e); } : onLayout} style={glass ? [style, { backgroundColor: 'transparent' }] : style}>
      {glass ? <CardFrost page placer={placer} radius={Number(borderRadius ?? 12)} tint={backgroundColor} /> : null}
      <OnPaneContext.Provider value={onPane || glass}>{children}</OnPaneContext.Provider>
    </View>
  );
}

/**
 * The blurred wallpaper for a pane whose place on the screen is known before it
 * is laid out (a loading shape). Nothing is measured, so it is there in the
 * pane's first frame: a shape that is handed from the route to the page went
 * back to the sharp wallpaper for a moment. Null where the theme has no blur.
 */
export function FrostAt({ left, top, radius }: { left: number; top: number; radius: number }) {
  const frost = useBackdropFrost();
  if (!frost) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <View style={[pictureBox(frost), { left: -left, top: -top }]}><Copies frost={frost} /></View>
    </View>
  );
}

/**
 * Behind a sheet or drawer of a frosted theme (Winter): the softened lower half
 * of its wallpaper under smoked glass (skin.veil, web --float-glass): a sheet
 * lies over words and photos, so it is darker than the cards. It moves with the sheet, so it never has to be measured again. A bar
 * docked in the sheet has its own copy, `lift` above the end of the screen: the
 * two pictures meet, and the list still goes away behind the bar. `keys` is the
 * room the sheet keeps for the keyboard, which moves the bar further up.
 */
export function SheetFrost({ lift = 0, keys }: {
  lift?: number;
  keys?: SharedValue<number>;
}) {
  const { skin } = useAppTheme();
  const frost = useBackdropFrost();
  if (!skin?.pillTint) return null;
  if (!frost) {
    // No picture of the scene (yet, or on a phone that can't draw it): the
    // theme's own colour, as every other sheet, not the caller's near black.
    return (
      <View testID="sheet-tint" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: skin.page }]}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: skin.card.backgroundColor }]} />
      </View>
    );
  }
  const { top: _fromTheTop, ...box } = pictureBox(frost);
  const picture = <View style={[box, { bottom: -lift }]}><Copies frost={frost} /></View>;
  return (
    <>
      {keys ? <Riding keys={keys}>{picture}</Riding> : picture}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: skin.veil }]} />
    </>
  );
}

function Riding({ keys, children }: { keys: SharedValue<number>; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: keys.value }] }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

/**
 * Behind a whole chat: its lines have no card of their own, so the wallpaper is
 * blurred under all of them. Themes without a blurred picture use the card's
 * tint. Nothing on themes without a scene.
 */
export function ChatFrost() {
  const { skin } = useAppTheme();
  const onScene = !!useSceneText();
  const frosted = useCardFrost();
  if (!skin || !onScene) return null;
  const tint = skin.card.backgroundColor;
  return frosted
    ? <CardFrost page radius={0} tint={tint} />
    : <View testID="chat-tint" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />;
}

declare global {
  // Reanimated sets this on the UI runtime.
  // eslint-disable-next-line no-var
  var _WORKLET: boolean | undefined;
}
