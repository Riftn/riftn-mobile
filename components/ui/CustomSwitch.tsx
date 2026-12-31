import React, { useContext, useEffect, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  interpolateColor,
} from "react-native-reanimated";
import { LineTap } from "./SwitchLine";
import { useAppTheme } from "../../context/ThemeContext";
import { KeepDarkScope } from "../../libs/jsx/tone";

type CustomSwitchProps = {
  value: boolean;
  onValueChange: (val: boolean) => void;
  disabled?: boolean;
  busy?: boolean;
  /** What the switch controls. Without it a screen reader says only "switch, on". */
  accessibilityLabel?: string;
};

const TRACK_W = 46;
const TRACK_H = 28;
const THUMB_SIZE = 22;
const THUMB_MARGIN = 3;
const TRAVEL = TRACK_W - THUMB_SIZE - THUMB_MARGIN * 2;

const CustomSwitch: React.FC<CustomSwitchProps> = ({
  value,
  onValueChange,
  disabled = false,
  busy,
  accessibilityLabel,
}) => {
  const line = useContext(LineTap);
  useEffect(() => {
    if (!line) return;
    line.current = disabled ? null : () => onValueChange(!value);
    return () => { line.current = null; };
  }, [line, disabled, onValueChange, value]);
  // Animated styles bypass the JSX colour pass, so use the resolved palette.
  const { theme, pageColors, isLight } = useAppTheme();
  const isSystem = theme === 'system';
  const offTrack = pageColors.neutrals[isLight ? 400 : isSystem ? 600 : 700];
  const onTrack = pageColors.accent;
  const onThumb = pageColors.accentForeground;
  // Light themes take a white knob on the grey track. Immersive Light and
  // Minimal Light share System Light's palette, where accentSecondary is the
  // same grey as the off track, so the knob vanished into it.
  const offThumb = isLight ? '#FFFFFF' : theme === 'scroller' ? '#BABAC2' : isSystem ? onThumb : pageColors.accentSecondary;
  // Locked while it saves is not switched off: it fades only when that takes
  // longer than a moment, so a tap never makes the switches blink.
  const [faded, setFaded] = useState(disabled);
  useEffect(() => {
    if (!disabled) { setFaded(false); return; }
    const timer = setTimeout(() => setFaded(true), 700);
    return () => clearTimeout(timer);
  }, [disabled]);
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(value ? 1 : 0, { duration: 200 });
  }, [value, progress]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [offTrack, onTrack],
    ),
  }), [offTrack, onTrack]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * TRAVEL }],
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [offThumb, onThumb],
    ),
  }), [offThumb, onThumb]);

  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled, busy }}
      style={disabled && faded ? { opacity: isSystem ? 0.65 : 0.5 } : undefined}
    >
      {/* The resting colours and position are drawn plainly too. On iPhone an
          animated style can miss its first frame on a switch mounted below the
          fold (Settings > Notifications), and the switch was then drawn with
          no colour at all: an invisible track and thumb. KeepDarkScope keeps
          System Light's colour pass off these exact colours. */}
      <KeepDarkScope>
        <Animated.View style={[styles.track, { backgroundColor: value ? onTrack : offTrack }, trackStyle]}>
          <Animated.View
            style={[
              styles.thumb,
              { backgroundColor: value ? onThumb : offThumb, transform: [{ translateX: value ? TRAVEL : 0 }] },
              thumbStyle,
            ]}
          />
        </Animated.View>
      </KeepDarkScope>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    justifyContent: "center",
    paddingHorizontal: THUMB_MARGIN,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
  },
});

export default React.memo(CustomSwitch);
