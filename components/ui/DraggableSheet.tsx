import React, { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { ScrollView, type ScrollViewProps } from "react-native";
import { Gesture, GestureDetector, type NativeGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS, useAnimatedRef, useAnimatedStyle, useScrollOffset, useSharedValue,
  withSpring, type SharedValue,
} from "react-native-reanimated";
import { SNAP_SPRING } from "../../theme/motion";
import { OnPane } from "../../libs/jsx/pane";

type SheetList = { native: NativeGesture; y: SharedValue<number> };
const ListContext = createContext<SheetList | null>(null);

// Track the native scroller without replacing a virtualized list's onScroll.
const TrackedScroll = forwardRef<ScrollView, ScrollViewProps & { list: SheetList }>(
  function TrackedScroll({ list, ...props }, ref) {
    const local = useAnimatedRef<Animated.ScrollView>();
    useImperativeHandle(ref, () => local.current as ScrollView, [local]);
    useScrollOffset(local, list.y);
    useEffect(() => () => { list.y.value = 0; }, [list]);
    return (
      <GestureDetector gesture={list.native}>
        <Animated.ScrollView
          {...props}
          showsVerticalScrollIndicator={false}
          ref={local}
          bounces={false}
          overScrollMode="never"
          scrollEventThrottle={16}
        />
      </GestureDetector>
    );
  },
);

export const SheetScrollView = forwardRef<ScrollView, ScrollViewProps>(function SheetScrollView(props, ref) {
  const list = useContext(ListContext);
  if (!list || props.horizontal) return <ScrollView {...props} ref={ref} />;
  return <TrackedScroll {...props} ref={ref} list={list} />;
});

type Props = React.ComponentProps<typeof Animated.View> & {
  onPullClose: () => void;
  offset?: SharedValue<number>;
  enabled?: boolean;
  // Header for panels containing independent scrollers or editor gestures.
  // Handoff is reserved for lists that explicitly continue pulling past zero.
  dragArea?: "panel" | "header" | "handoff";
  headerHeight?: number;
};

export default function DraggableSheet({
  onPullClose, offset, enabled = true, dragArea = "panel", headerHeight = 0,
  style, children, ...props
}: Props) {
  const ownY = useSharedValue(0);
  const y = offset ?? ownY;
  const scrollY = useSharedValue(0);
  const list = useMemo(() => ({ native: Gesture.Native(), y: scrollY }), [scrollY]);
  const origin = useSharedValue(0);
  const base = useSharedValue(0);
  const pulling = useSharedValue(false);
  const fromHeader = useSharedValue(false);
  const closeRef = useRef(onPullClose);
  closeRef.current = onPullClose;
  const close = React.useCallback(() => closeRef.current(), []);

  const pan = useMemo(() => {
    const gesture = Gesture.Pan()
      .enabled(enabled)
      .maxPointers(1)
      .activeOffsetY(4)
      .failOffsetY(-5)
      .failOffsetX([-9, 9])
      .simultaneousWithExternalGesture(list.native)
      .onBegin((event) => {
        origin.value = event.absoluteY;
        fromHeader.value = event.y < headerHeight;
        pulling.value = fromHeader.value || scrollY.value <= 1;
      })
      .onStart(() => {
        // Resume a spring or entrance from its current position.
        base.value = Math.max(0, y.value);
      })
      .onUpdate((event) => {
        if (!pulling.value) {
          if (dragArea !== "handoff" || scrollY.value > 1) return;
          origin.value = event.absoluteY;
          base.value = 0;
          pulling.value = true;
        }
        if (!fromHeader.value && scrollY.value > 1) {
          pulling.value = false;
          y.value = 0;
          return;
        }
        y.value = Math.max(0, base.value + event.absoluteY - origin.value);
      })
      .onEnd((event, success) => {
        if (!pulling.value) return;
        const distance = y.value - base.value;
        if (success && event.velocityY > -500 &&
            (distance >= 76 || (distance >= 18 && event.velocityY >= 550))) {
          runOnJS(close)();
        } else {
          y.value = withSpring(0, SNAP_SPRING);
        }
      });
    // A geometric hit area leaves header buttons tappable without an overlay.
    if (dragArea === "header") gesture.hitSlop({ top: 0, height: 64 });
    return gesture;
  }, [enabled, list, origin, fromHeader, headerHeight, pulling, scrollY, base, y, dragArea, close]);

  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <ListContext.Provider value={list}>
      <GestureDetector gesture={pan}>
        <Animated.View {...props} style={[style, motion]}>
          <OnPane.Provider value>{children as React.ReactNode}</OnPane.Provider>
        </Animated.View>
      </GestureDetector>
    </ListContext.Provider>
  );
}
