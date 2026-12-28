import React, { useCallback, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, radius, FOCUS_SCALE, s } from '../config/theme';
import { preferredFocus } from '../lib/remoteKeys';
import { useSurface } from '../lib/useSurface';
import { useFocusColors } from '../lib/useFocusColors';

export interface FocusableProps {
  children: React.ReactNode | ((focused: boolean) => React.ReactNode);
  onPress?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Give this element focus when its screen mounts. Exactly one per screen. */
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Grow on focus. Off for full-width rows, where scaling shifts the text. */
  scaleOnFocus?: boolean;
  /** Keep the ring inside the content bounds without scaling or changing layout. */
  alignContent?: boolean;
  scale?: number;
  /** Draw the white focus edge. Off when the child paints its own. */
  ring?: boolean;
  borderRadius?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Every focusable thing in the app.
 *
 * A TV has one pointer and it is the focus ring, so the ring is not decoration
 * — it is the cursor. Three things follow from that, and all three are the
 * reason this is a component rather than a prop on each call site:
 *
 * 1. **The focused element must be unmistakable across a room.** Tiles draw
 *    their ring inside the content edge. Free-standing controls can also grow
 *    when there is room around them.
 * 2. **The size change must be cheap.** It runs on every D-pad press, so it is
 *    a native-driven transform rather than a layout change — animating width
 *    would re-flow the whole rail sixty times a second.
 * 3. **Focus and press are different events.** On a TV, moving onto an element
 *    is not selecting it, and code that treats `onFocus` as intent (starting
 *    playback, marking as seen) fires on every pass-through.
 */
export function Focusable({
  children,
  onPress,
  onFocus,
  onBlur,
  autoFocus,
  style,
  scaleOnFocus = true,
  alignContent = false,
  scale = FOCUS_SCALE,
  ring = true,
  borderRadius = radius.md,
  disabled,
  accessibilityLabel,
  testID,
}: FocusableProps) {
  const [focused, setFocused] = useState(false);
  const focusColors = useFocusColors();
  const surface = useSurface();
  const corner = surface.corner(borderRadius);
  const canScale = scaleOnFocus && !alignContent;
  const anim = useRef(new Animated.Value(0)).current;

  const animateTo = useCallback(
    (to: number) => {
      Animated.timing(anim, {
        toValue: to,
        duration: 140,
        useNativeDriver: true,
      }).start();
    },
    [anim],
  );

  const handleFocus = useCallback(() => {
    setFocused(true);
    if (canScale) animateTo(1);
    onFocus?.();
  }, [animateTo, canScale, onFocus]);

  const handleBlur = useCallback(() => {
    setFocused(false);
    if (canScale) animateTo(0);
    onBlur?.();
  }, [animateTo, canScale, onBlur]);

  const scaleStyle = canScale
    ? { transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) }] }
    : undefined;

  return (
    <Pressable
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'button' : undefined}
      focusable={!disabled}
      disabled={disabled}
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      {...preferredFocus(autoFocus)}
      style={style}
    >
      <Animated.View
        style={[
          styles.inner,
          { borderRadius: corner },
          scaleStyle,
          !alignContent && (ring && focused
            ? [styles.ring, { borderRadius: corner ? corner + s(2) : 0, borderColor: focusColors.ring }]
            : styles.ringIdle),
        ]}
      >
        {typeof children === 'function' ? children(focused) : children}
        {alignContent && ring && focused && (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.insetRing, { borderRadius: corner, borderColor: focusColors.ring }]}
          />
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  insetRing: {
    borderWidth: s(2),
  },
  inner: {
    overflow: 'visible',
  },
  ring: {
    borderWidth: s(2),
    borderColor: colors.borderFocused,
    // A focused tile has to lift off the rail, not just outline. On Android
    // this is the only shadow property that does anything.
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: s(14),
    shadowOffset: { width: 0, height: s(6) },
  },
  ringIdle: {
    borderWidth: s(2),
    // Transparent rather than absent: a border that only appears on focus
    // changes the element's size by twice its width and nudges every tile in
    // the row sideways.
    borderColor: 'transparent',
  },
});
