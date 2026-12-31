/**
 * Hold-and-drag reordering for a row or grid of equal slots (the menu drawer's
 * tiles, the bottom bar's icons). Same behaviour as dehubweb
 * hooks/use-drag-reorder:
 *
 *   - hold an item still for a moment and it lifts (a light haptic), drag it
 *     to its new spot, let go;
 *   - moving before the hold completes is a scroll, and a short tap is a tap;
 *   - the scroller scrolls when the finger nears its edge.
 *
 * Motion follows dehubweb .agents/skills/dehub-ui-craft (Motion): the press
 * shows while it holds and the lift grows out of it, the item follows the
 * finger 1:1 (only scale and shadow ease), neighbours glide one slot, the
 * drop decelerates into its slot, and a reset glides everything back in a
 * short stagger. Reanimated's timings and layout transitions follow the
 * system's reduce-motion setting, so the reorder still happens, unanimated.
 *
 * Slots are taken by index when the drag starts: every item is the same size
 * and laid out by position, so "which slot is under the finger" never depends
 * on a layout that is still catching up with the last move. The other items
 * glide to their new places with a layout transition.
 *
 * Carrying to another page (the menu drawer's tabs): with `edge`, a lifted
 * item resting at the side of the screen calls `edge.onFlip` after a moment,
 * and keeps calling it while it rests there. The owner slides its pages and
 * moves `followX` along with them so the item stays under the finger, sets
 * `frozen` while the item is over another page (no slot changes here), and
 * puts the gap it should land in on `carryDrop`, which a release glides into.
 *
 * Usage: `const reorder = useReorder({ ids, onCommit, scrollRef })`, render
 * `reorder.order`, wrap each item in `<ReorderItem id reorder>`, and give the
 * scroller `ref={reorder.scrollRef}` as a Reanimated ScrollView.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  LinearTransition,
  runOnJS,
  scrollTo,
  useAnimatedRef,
  useAnimatedStyle,
  useFrameCallback,
  useScrollOffset,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { Haptics } from "../../libs/haptics";

type Rect = { x: number; y: number; w: number; h: number };

const HOLD_MS = 380;
/**
 * How long the finger rests over another slot before the others make room,
 * as on the Android home screen: sweeping across the grid moves nothing, a
 * pause does. Letting go over a slot takes it straight away.
 */
const DWELL_MS = 200;
const EDGE = 44;
/** Arrival curve: fast out, soft landing, no bounce. */
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const PRESS_DELAY = 90;
const PRESS_SCALE = 0.96;
const LIFT_MS = 250;
const SLIDE_MS = 320;
const DROP_MS = 280;
const STAGGER_MS = 40;
/** How long a lifted item rests at the side of the screen before the page turns. */
export const EDGE_HOLD_MS = 650;
/** Width of the strip at each side that counts as "at the edge". */
const EDGE_ZONE = 34;
/** After a turn, no new wait at the side until the page has landed. */
const EDGE_GUARD_MS = 360;
const SLIDE = LinearTransition.duration(SLIDE_MS).easing(EASE);
const RESET_SLIDES = Array.from({ length: 11 }, (_, i) =>
  LinearTransition.duration(SLIDE_MS).easing(EASE).delay(i * STAGGER_MS));

/** When the last drag ended, so a press that rides in on its release is ignored. */
let lastDropAt = 0;
export const justDropped = () => Date.now() - lastDropAt < 350;

interface Options {
  ids: string[];
  onCommit: (ids: string[]) => void;
  onDropOutside?: (id: string, x: number, y: number) => boolean;
  disabled?: boolean;
  horizontal?: boolean;
  /** Scale while lifted: 1.06 for tiles, 1.08 for small icons. */
  liftScale?: number;
  /**
   * A single row of items of different widths sitting side by side with even
   * gaps (the menu's tab words): slots are worked out from each item's width.
   */
  packed?: boolean;
  /** Turning pages while lifted (see the header). */
  edge?: {
    screenWidth: number;
    /** 1: may turn left, 2: may turn right (bits). */
    allowed: SharedValue<number>;
    /** -1..1 while resting at a side: how close the page is to turning. */
    progress: SharedValue<number>;
    onFlip: (dir: number) => void;
  };
  /** Extra x for the lifted item: how far its page slid away under the finger. */
  followX?: Readonly<SharedValue<number>>;
  /** True while the lifted item is over another page: its own list holds still. */
  frozen?: SharedValue<boolean>;
  /** Where a carried item lands, in its own grid's coordinates. */
  carryDrop?: SharedValue<Rect | null>;
}

export interface ReorderCtx {
  disabled: boolean;
  horizontal: boolean;
  packed: boolean;
  liftScale: number;
  followX: Readonly<SharedValue<number>>;
  frozen: SharedValue<boolean>;
  carryDrop: SharedValue<Rect | null>;
  draggingId: string | null;
  /** Set while a reset glides everything back: each item's stagger slot. */
  resetIndex: Map<string, number> | null;
  layouts: SharedValue<Record<string, Rect>>;
  order: SharedValue<string[]>;
  /** The order React last laid out: where each item's own slot really is. */
  rendered: SharedValue<string[]>;
  slots: SharedValue<Rect[]>;
  active: SharedValue<string>;
  startIndex: SharedValue<number>;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  absX: SharedValue<number>;
  absY: SharedValue<number>;
  scroll: SharedValue<number>;
  scrollStart: SharedValue<number>;
  viewport: SharedValue<{ x: number; y: number; w: number; h: number }>;
  dropX: SharedValue<number>;
  dropY: SharedValue<number>;
  dropping: SharedValue<string>;
  scrollRef: ReturnType<typeof useAnimatedRef<Animated.ScrollView>>;
  begin: (id: string) => void;
  hitTest: () => void;
  settle: (force: boolean) => void;
  pending: SharedValue<number>;
  end: (next: string[], committed: boolean, id: string, x: number, y: number) => void;
}

/**
 * A packed row's slot for `id` in `ord`: the first slot's x plus the widths of
 * the items before it, so words of different widths line up exactly.
 */
function packedSlot(ord: string[], id: string, all: Record<string, Rect>, s: Rect[]): Rect | null {
  "worklet";
  const first = s[0];
  if (!first) return null;
  const gap = s.length > 1 ? s[1].x - (first.x + first.w) : 0;
  let x = first.x;
  for (let i = 0; i < ord.length; i += 1) {
    const r = all[ord[i]];
    if (!r) return null;
    if (ord[i] === id) return { x, y: first.y, w: r.w, h: r.h };
    x += r.w + gap;
  }
  return null;
}

export function useReorder({
  ids, onCommit, onDropOutside, disabled = false, horizontal = false, liftScale = 1.06, packed = false,
  edge, followX: followXIn, frozen: frozenIn, carryDrop: carryDropIn,
}: Options) {
  const followXOwn = useSharedValue(0);
  const frozenOwn = useSharedValue(false);
  const carryDropOwn = useSharedValue<Rect | null>(null);
  const followX = followXIn ?? followXOwn;
  const frozen = frozenIn ?? frozenOwn;
  const carryDrop = carryDropIn ?? carryDropOwn;
  const edgeDir = useSharedValue(0);
  const edgeSince = useSharedValue(0);
  const edgeAllowedFallback = useSharedValue(0);
  const edgeProgressFallback = useSharedValue(0);
  const edgeAllowed = edge?.allowed ?? edgeAllowedFallback;
  const edgeProgress = edge?.progress ?? edgeProgressFallback;
  const edgeWidth = edge?.screenWidth ?? 0;
  const edgeFlipRef = useRef(edge?.onFlip);
  edgeFlipRef.current = edge?.onFlip;
  const edgeFlip = useCallback((dir: number) => edgeFlipRef.current?.(dir), []);
  const edgeEnter = useCallback(() => {
    Haptics.selectionAsync().catch(() => { /* no haptics */ });
  }, []);
  const [liveOrder, setLiveOrder] = useState<string[] | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [resetIndex, setResetIndex] = useState<Map<string, number> | null>(null);
  const order = liveOrder ?? ids;

  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scroll = useScrollOffset(scrollRef);
  const layouts = useSharedValue<Record<string, Rect>>({});
  const orderSV = useSharedValue<string[]>(ids);
  const rendered = useSharedValue<string[]>(ids);
  const slots = useSharedValue<Rect[]>([]);
  const active = useSharedValue("");
  const startIndex = useSharedValue(-1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const absX = useSharedValue(0);
  const absY = useSharedValue(0);
  const scrollStart = useSharedValue(0);
  const viewport = useSharedValue({ x: 0, y: 0, w: 0, h: 0 });
  const dropX = useSharedValue(0);
  const dropY = useSharedValue(0);
  const dropping = useSharedValue("");

  // The lifted item is drawn relative to the slot it is laid out in. The
  // UI-thread order runs a render ahead of that layout, and measuring from it
  // made the held icon jump a slot and back each time the others moved.
  useLayoutEffect(() => {
    rendered.value = order;
  }, [order, rendered]);

  // Keep the UI-thread copy of the order in step while nothing is lifted.
  useEffect(() => {
    if (!active.value) orderSV.value = ids;
  }, [ids, active, orderSV]);

  const idsRef = useRef(ids);
  idsRef.current = ids;
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  const dropOutside = useRef(onDropOutside);
  dropOutside.current = onDropOutside;

  const begin = useCallback((id: string) => {
    setDraggingId(id);
    setLiveOrder(idsRef.current);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { /* no haptics */ });
  }, []);
  const moved = useCallback((next: string[]) => setLiveOrder(next), []);
  const end = useCallback((next: string[], committed: boolean, id: string, x: number, y: number) => {
    lastDropAt = Date.now();
    setDraggingId(null);
    setLiveOrder(null);
    const before = idsRef.current;
    const changed = next.length !== before.length || next.some((id, i) => id !== before[i]);
    if (!committed || dropOutside.current?.(id, x, y)) {
      orderSV.value = before;
      return;
    }
    if (changed) commitRef.current(next);
  }, [orderSV]);

  // The slot the finger is resting over, and since when (-1: none).
  const pending = useSharedValue(-1);
  const pendingSince = useSharedValue(0);

  /** Move the lifted item into the pending slot once the finger has rested there (or now, with `force`). */
  const settle = useCallback((force: boolean) => {
    "worklet";
    const id = active.value;
    const i = pending.value;
    if (!id || i < 0) return;
    if (!force && Date.now() - pendingSince.value < DWELL_MS) return;
    pending.value = -1;
    const ord = orderSV.value;
    const cur = ord.indexOf(id);
    if (i === cur || i >= ord.length) return;
    const next = ord.slice();
    next.splice(cur, 1);
    next.splice(i, 0, id);
    orderSV.value = next;
    runOnJS(moved)(next);
  }, [active, pending, pendingSince, orderSV, moved]);

  // Which slot the finger is over, by the slots captured at lift.
  const hitTest = useCallback(() => {
    "worklet";
    const id = active.value;
    if (!id) return;
    // Over another page: nothing here moves.
    if (frozen.value) {
      pending.value = -1;
      return;
    }
    const s = slots.value;
    const from = s[startIndex.value];
    if (!from) return;
    const ds = scroll.value - scrollStart.value;
    const px = from.x + from.w / 2 + tx.value + (horizontal ? ds : 0);
    const py = from.y + from.h / 2 + ty.value + (horizontal ? 0 : ds);
    const cur = orderSV.value.indexOf(id);
    let hit = -1;
    for (let i = 0; i < s.length; i += 1) {
      const r = s[i];
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        hit = i;
        break;
      }
    }
    // Between slots (the gaps, the pinned + on the bar) keeps what was there.
    if (hit < 0) return;
    if (hit === cur) {
      pending.value = -1;
      return;
    }
    if (hit !== pending.value) {
      pending.value = hit;
      pendingSince.value = Date.now();
    }
  }, [active, slots, startIndex, scroll, scrollStart, tx, ty, horizontal, orderSV, pending, pendingSince, frozen]);

  // Edge scrolling while lifted. Worked out in the scroller's own content
  // coordinates (the slots' space), against the visible window: no screen
  // measurement involved.
  const autoScroll = useFrameCallback(() => {
    "worklet";
    const id = active.value;
    if (!id) return;
    // A finger resting over a slot sends no move events: check the dwell here.
    if (!frozen.value) settle(false);
    // Resting at the side of the screen turns the page (with `edge`).
    if (edgeWidth > 0) {
      const now = Date.now();
      const ax = absX.value;
      const want = ax < EDGE_ZONE ? -1 : ax > edgeWidth - EDGE_ZONE ? 1 : 0;
      const dir = (want === -1 && (edgeAllowed.value & 1)) || (want === 1 && (edgeAllowed.value & 2)) ? want : 0;
      if (dir !== edgeDir.value) {
        edgeDir.value = dir;
        edgeSince.value = Math.max(now, edgeSince.value);
        if (dir) runOnJS(edgeEnter)();
      }
      if (!dir) {
        if (edgeProgress.value !== 0) edgeProgress.value = withTiming(0, { duration: 160 });
      } else if (now >= edgeSince.value) {
        const p = Math.min(1, (now - edgeSince.value) / EDGE_HOLD_MS);
        edgeProgress.value = dir * p;
        if (p >= 1) {
          // Turn, then wait for the page to land before counting again.
          edgeSince.value = now + EDGE_GUARD_MS;
          edgeProgress.value = 0;
          runOnJS(edgeFlip)(dir);
        }
      }
    }
    const v = viewport.value;
    const s = slots.value;
    const from = s[startIndex.value];
    if (!from || !(horizontal ? v.w : v.h)) return;
    const ds = scroll.value - scrollStart.value;
    const pointer = horizontal
      ? from.x + from.w / 2 + tx.value + ds - scroll.value
      : from.y + from.h / 2 + ty.value + ds - scroll.value;
    const size = horizontal ? v.w : v.h;
    let delta = 0;
    if (pointer < EDGE) delta = -Math.ceil((EDGE - pointer) / 5);
    else if (pointer > size - EDGE) delta = Math.ceil((pointer - (size - EDGE)) / 5);
    if (!delta) return;
    const next = Math.max(0, scroll.value + delta);
    if (next === scroll.value) return;
    if (horizontal) scrollTo(scrollRef, next, 0, false);
    else scrollTo(scrollRef, 0, next, false);
    hitTest();
  }, false);

  /** Give the scroller `onLayout={reorder.onViewportLayout}`: its visible size. */
  const onViewportLayout = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    viewport.value = { x: 0, y: 0, w: width, h: height };
  }, [viewport]);

  useEffect(() => {
    autoScroll.setActive(!!draggingId);
    if (!draggingId) {
      edgeDir.value = 0;
      edgeSince.value = 0;
      edgeProgress.value = 0;
    }
  }, [draggingId, autoScroll, edgeDir, edgeSince, edgeProgress]);

  /**
   * Run `change` (a reset) with every item gliding to its new slot, staggered
   * in the new reading order. The transitions are switched on a frame before
   * the order changes so the layout change is the one they animate.
   */
  const animateChange = useCallback((change: () => void, nextIds?: string[]) => {
    const target = nextIds ?? idsRef.current;
    setResetIndex(new Map(target.map((id, i) => [id, Math.min(i, RESET_SLIDES.length - 1)])));
    requestAnimationFrame(() => change());
    setTimeout(() => setResetIndex(null), SLIDE_MS + RESET_SLIDES.length * STAGGER_MS + 120);
  }, []);

  const ctx: ReorderCtx = useMemo(() => ({
    disabled,
    horizontal,
    packed,
    liftScale,
    followX,
    frozen,
    carryDrop,
    draggingId,
    resetIndex,
    layouts,
    order: orderSV,
    rendered,
    slots,
    active,
    startIndex,
    tx,
    ty,
    absX,
    absY,
    scroll,
    scrollStart,
    viewport,
    dropX,
    dropY,
    dropping,
    scrollRef,
    begin,
    hitTest,
    settle,
    pending,
    end,
  }), [disabled, horizontal, packed, liftScale, followX, frozen, carryDrop, draggingId, resetIndex, layouts, orderSV, rendered, slots, active, startIndex, tx, ty, absX, absY, scroll, scrollStart, viewport, dropX, dropY, dropping, scrollRef, begin, hitTest, settle, pending, end]);

  return { order, draggingId, scrollRef, onViewportLayout, animateChange, ctx };
}

interface ItemProps {
  id: string;
  ctx: ReorderCtx;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * False while this item sits on a page that can't be rearranged right now (a
   * menu page beside the one on show). It keeps the same views either way, so
   * turning the page never rebuilds what is drawn on it.
   */
  live?: boolean;
  /** How it glides when others move it, while it isn't live. */
  restLayout?: React.ComponentProps<typeof Animated.View>["layout"];
}

export function ReorderItem({ id, ctx, children, style, live = true, restLayout }: ItemProps) {
  const {
    disabled, horizontal, packed, liftScale, followX, frozen, carryDrop, draggingId, resetIndex, layouts, order, rendered, slots, active, startIndex, tx, ty, absX, absY,
    scroll, scrollStart, dropX, dropY, dropping, begin, hitTest, settle, pending, end,
  } = ctx;

  // This item's own scale: the press while it holds, the lift, the landing.
  const scale = useSharedValue(1);
  // Let go over another page: it glides into the gap waiting there.
  const carried = useSharedValue(false);

  const gesture = useMemo(() => Gesture.Pan()
    .enabled(live && !disabled)
    .activateAfterLongPress(HOLD_MS)
    // Only the hold lifts an item. Without a distance of its own, iOS let the
    // pan start on the first few points of any drag, so a sideways swipe
    // across the menu tiles picked a tile up instead of turning the page.
    .minDistance(10000)
    .onBegin(() => {
      "worklet";
      if (active.value) return;
      // Show the press; a scroll or a tap lets go of it in onFinalize.
      scale.value = withDelay(PRESS_DELAY, withTiming(PRESS_SCALE, { duration: HOLD_MS - PRESS_DELAY, easing: Easing.out(Easing.quad) }));
    })
    .onStart((e) => {
      "worklet";
      if (active.value) return;
      const ord = order.value;
      const all = layouts.value;
      const s: Rect[] = [];
      for (let i = 0; i < ord.length; i += 1) {
        // A row's far end may not be built yet (the bottom bar): its slots are
        // the same size, so they follow on from the one before.
        const before = horizontal && !packed ? s[i - 1] : undefined;
        s.push(all[ord[i]] ?? (before ? { ...before, x: before.x + before.w } : { x: 0, y: 0, w: 0, h: 0 }));
      }
      slots.value = s;
      startIndex.value = ord.indexOf(id);
      scrollStart.value = scroll.value;
      tx.value = 0;
      ty.value = 0;
      absX.value = e.absoluteX;
      absY.value = e.absoluteY;
      dropping.value = "";
      pending.value = -1;
      carried.value = false;
      active.value = id;
      // The lift grows out of the press: scale eases, position never does.
      scale.value = withTiming(liftScale, { duration: LIFT_MS, easing: EASE });
      runOnJS(begin)(id);
    })
    .onUpdate((e) => {
      "worklet";
      if (active.value !== id) return;
      tx.value = e.translationX;
      // A single row: the item slides along it, never off it.
      ty.value = horizontal ? 0 : e.translationY;
      absX.value = e.absoluteX;
      absY.value = e.absoluteY;
      hitTest();
    })
    .onFinalize((e, success) => {
      "worklet";
      if (active.value !== id) {
        if (scale.value !== 1) scale.value = withTiming(1, { duration: 150, easing: EASE });
        return;
      }
      scale.value = withTiming(1, { duration: DROP_MS, easing: EASE });
      const s = slots.value;
      const from = s[startIndex.value];
      const ds = scroll.value - scrollStart.value;
      const target = carryDrop.value;
      if (frozen.value && from && target) {
        // Over another page: glide into the gap there; the owner moves it in.
        carried.value = true;
        dropX.value = tx.value;
        dropY.value = ty.value + (horizontal ? 0 : ds);
        dropping.value = id;
        dropX.value = withTiming(target.x - from.x, { duration: DROP_MS, easing: EASE });
        dropY.value = withTiming(target.y - from.y, { duration: DROP_MS, easing: EASE });
        active.value = "";
        runOnJS(end)(order.value, success, id, e.absoluteX, e.absoluteY);
        return;
      }
      // Let go over another slot: it goes there, rested on or not.
      settle(true);
      // Glide from where the finger left it into the slot it now owns.
      const ord = order.value;
      const cur = ord.indexOf(id);
      const to = packed ? packedSlot(ord, id, layouts.value, s) : s[cur];
      if (from && to) {
        dropX.value = tx.value + (horizontal ? ds : 0) - (to.x - from.x);
        dropY.value = ty.value + (horizontal ? 0 : ds) - (to.y - from.y);
        dropping.value = id;
        dropX.value = withTiming(0, { duration: DROP_MS, easing: EASE });
        dropY.value = withTiming(0, { duration: DROP_MS, easing: EASE });
      }
      active.value = "";
      runOnJS(end)(ord, success, id, e.absoluteX, e.absoluteY);
    }), [live, disabled, horizontal, packed, liftScale, id, scale, carried, frozen, carryDrop, active, order, layouts, slots, startIndex, scroll, scrollStart, tx, ty, absX, absY, dropX, dropY, dropping, begin, hitTest, settle, pending, end]);

  const lifted = useAnimatedStyle(() => {
    // The same page can sit on two menu pages (a favourite and its own group).
    if (!live) return { zIndex: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    if (active.value !== id) {
      if (dropping.value === id && carried.value) {
        // Gliding into a gap on the page that slid in: its own page is still
        // offset by followX.
        return { zIndex: 50, transform: [{ translateX: dropX.value + followX.value }, { translateY: dropY.value }, { scale: scale.value }] };
      }
      if (dropping.value === id) {
        // dropX/Y are measured from the slot it lands in; until that layout
        // arrives the item still sits in the slot it was last drawn in.
        const s = slots.value;
        const target = packed ? packedSlot(order.value, id, layouts.value, s) : s[order.value.indexOf(id)];
        const laid = (packed ? packedSlot(rendered.value, id, layouts.value, s) : s[rendered.value.indexOf(id)]) ?? target;
        const ox = target && laid ? target.x - laid.x : 0;
        const oy = target && laid ? target.y - laid.y : 0;
        return { zIndex: 50, transform: [{ translateX: dropX.value + ox }, { translateY: dropY.value + oy }, { scale: scale.value }] };
      }
      return { zIndex: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: scale.value }] };
    }
    const s = slots.value;
    const from = s[startIndex.value];
    const ds = scroll.value - scrollStart.value;
    if (!from) return { zIndex: 50, transform: [{ translateX: tx.value + followX.value }, { translateY: ty.value }, { scale: scale.value }] };
    // Follow the finger, measured from the slot the item is laid out in now.
    const to = (packed ? packedSlot(rendered.value, id, layouts.value, s) : s[rendered.value.indexOf(id)]) ?? from;
    return {
      zIndex: 50,
      transform: [
        { translateX: tx.value + followX.value + (horizontal ? ds : 0) - (to.x - from.x) },
        { translateY: ty.value + (horizontal ? 0 : ds) - (to.y - from.y) },
        { scale: scale.value },
      ],
    };
  });

  const rect = useRef<Rect | null>(null);
  const record = useCallback(({ x, y, w, h }: Rect) => {
    // On the UI thread, in place: every item lays out in the same frame, and
    // a JS-side `{ ...layouts.value }` read each other's writes before they
    // landed, so only the last item kept its rect and nothing could be hit.
    layouts.modify(<T extends Record<string, Rect>>(all: T): T => {
      "worklet";
      (all as Record<string, Rect>)[id] = { x, y, w, h };
      return all;
    // A packed row (the menu's tabs) tells its readers, so the tab pill moves
    // when a word changes width or place; a grid stays quiet on purpose.
    }, packed);
  }, [id, layouts, packed]);
  const onLayout = useCallback((e: { nativeEvent: { layout: { x: number; y: number; width: number; height: number } } }) => {
    const { x, y, width, height } = e.nativeEvent.layout;
    rect.current = { x, y, w: width, h: height };
    if (live) record(rect.current);
  }, [live, record]);
  // Its page came on show: nothing is laid out again, so hand its place over.
  const wasLive = useRef(live);
  useLayoutEffect(() => {
    if (live && !wasLive.current && rect.current) record(rect.current);
    wasLive.current = live;
  }, [live, record]);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        onLayout={onLayout}
        layout={
          !live ? restLayout : draggingId && draggingId !== id
            ? SLIDE
            : resetIndex
              ? RESET_SLIDES[resetIndex.get(id) ?? RESET_SLIDES.length - 1]
              : undefined
        }
        style={[style, lifted]}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
