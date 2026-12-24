import React, { memo, useEffect, useRef, useState } from "react";
import { Pressable, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import { doubleTapReaction, showTapBurst, type TapBurstReaction } from "../../libs/tap-reaction-layer";
import { reactionMeta } from "../../libs/reactions";
import { TAP_GESTURE_WINDOW_MS, TAP_REACTION_RESOLUTION_MS, castsOnSecondTap } from "../../libs/tap-gesture";

/** A tap anywhere on the media waits a moment for a second one: two taps send your double tap reaction, three love. */
function PostTapSurface({ children, onPress, onHold, onHoldEnd, holdDelayMs = 450, onReaction, style, resetKey, onPressIntent, accessibilityLabel, immediatePress = false }: {
  children: React.ReactNode;
  onPress?: () => void;
  /** A held press (450 ms), e.g. the owner picking a text-post background. */
  onHold?: () => void;
  /** The finger lifted (or the press was cancelled) after a hold. */
  onHoldEnd?: () => void;
  holdDelayMs?: number;
  onPressIntent?: () => void;
  accessibilityLabel?: string;
  /** Navigating captions open on the first tap; media retain multi-tap reactions. */
  immediatePress?: boolean;
  onReaction: (reaction: TapBurstReaction) => void;
  style?: StyleProp<ViewStyle>;
  /** Which post this is, for a list that reuses one card for another. */
  resetKey?: string;
}) {
  const generation = useRef(0);
  const count = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const callbacks = useRef({ onPress, onReaction });
  callbacks.current = { onPress, onReaction };
  const [feedback, setFeedback] = useState<TapBurstReaction | null>(null);
  const reset = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    count.current = 0;
  };
  // A tap still pending when the card is handed another post (or unmounts)
  // is dropped, along with its emoji: the timer would otherwise open or react
  // to whichever post the callbacks point at by then.
  useEffect(() => () => {
    generation.current += 1;
    reset();
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback(null);
  }, [resetKey]);
  const showFeedback = (reaction: TapBurstReaction, at?: { x: number; y: number }) => {
    // The root layer floats it over the card edge and bars; the centred emoji
    // below is only the fallback when that layer is not mounted.
    if (at && showTapBurst(reaction, at.x, at.y)) return;
    setFeedback(reaction);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(null), 1100);
  };
  const checkTravel = (event: GestureResponderEvent) => {
    const start = origin.current;
    if (start && Math.hypot(event.nativeEvent.pageX - start.x, event.nativeEvent.pageY - start.y) > 14) {
      moved.current = true;
      reset();
    }
  };
  return (
    <Pressable
      style={style}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel}
      onTouchStart={(event) => {
        origin.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        moved.current = (event.nativeEvent.touches?.length ?? 1) > 1;
        if (moved.current) reset();
      }}
      onTouchMove={checkTravel}
      onTouchCancel={() => { generation.current += 1; moved.current = true; reset(); onHoldEnd?.(); }}
      onPressOut={onHoldEnd}
      delayLongPress={onHold ? holdDelayMs : undefined}
      onLongPress={() => {
        const held = !moved.current;
        moved.current = true;
        reset();
        if (held) onHold?.();
      }}
      onPress={(event) => {
        event.stopPropagation();
        checkTravel(event);
        if (moved.current) return;
        if (immediatePress && callbacks.current.onPress) {
          reset();
          onPressIntent?.();
          callbacks.current.onPress();
          return;
        }
        const { pageX, pageY } = event.nativeEvent;
        if (timer.current) clearTimeout(timer.current);
        count.current += 1;
        if (count.current === 1) {
          onPressIntent?.();
          timer.current = setTimeout(() => { reset(); callbacks.current.onPress?.(); }, TAP_GESTURE_WINDOW_MS);
        } else if (count.current === 2) {
          const reaction = doubleTapReaction();
          const atOnce = castsOnSecondTap(reaction);
          showFeedback(reaction, { x: pageX, y: pageY });
          if (atOnce) callbacks.current.onReaction(reaction);
          timer.current = setTimeout(() => { reset(); if (!atOnce) callbacks.current.onReaction(reaction); }, TAP_REACTION_RESOLUTION_MS);
        } else {
          reset();
          if (castsOnSecondTap(doubleTapReaction())) return;
          showFeedback("love", { x: pageX, y: pageY });
          callbacks.current.onReaction("love");
        }
      }}
    >
      {children}
      {feedback && (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 54 }}>{reactionMeta(feedback).emoji}</Text>
        </View>
      )}
    </Pressable>
  );
}

// Callbacks are read through a ref, so a memo here is safe: a fresh arrow from
// the parent never needs a re-render to take effect.
export default memo(PostTapSurface);
