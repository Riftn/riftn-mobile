import { LiveDot } from "../common/LiveDot";
import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useMemo } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { formatTime, getProgressRatio } from './utils';

interface ProgressBarProps {
  position: number;
  duration: number;
  bufferedPosition: number;
  onLayoutWidth: (width: number) => void;
  onPressBar: (x: number) => void;
  panGesture: ReturnType<typeof Gesture.Pan>;
  liveMode?: boolean;
  isSeeking?: boolean;
}

const ProgressBar: React.FC<ProgressBarProps> = ({
  position,
  duration,
  bufferedPosition,
  onLayoutWidth,
  onPressBar,
  panGesture,
  liveMode = false,
  isSeeking = false,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const progressRatio = useMemo(
    () => getProgressRatio(position, duration),
    [position, duration]
  );

  const bufferedRatio = useMemo(
    () => getProgressRatio(bufferedPosition, duration),
    [bufferedPosition, duration]
  );

  const formattedPosition = useMemo(() => formatTime(position), [position]);
  const formattedDuration = useMemo(() => formatTime(duration), [duration]);
  const remainingTime = useMemo(
    () => formatTime(Math.max(0, duration - position)),
    [duration, position]
  );

  // Animated style for scrubber thumb scale
  const scrubberAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(isSeeking ? 1.3 : 1, { damping: 15 }) }],
  }));

  const progressBarContent = (
    <View
      className={`w-full rounded-full overflow-hidden ${
        liveMode ? 'h-1.5 bg-white/30' : 'h-[3px] bg-white/20'
      }`}
    >
      {!liveMode && (
        <>
          {/* Buffered Progress */}
          <View
            style={{ width: `${bufferedRatio * 100}%` }}
            className="h-full bg-white/30 rounded-full absolute left-0 top-0"
          />

          {/* Playback Progress */}
          <View
            style={{ width: `${progressRatio * 100}%` }}
            className="h-full bg-theme-accent rounded-full"
          />
        </>
      )}

      {/* Live Indicator */}
      {liveMode && (
        <View className="h-full w-full bg-white rounded-full" />
      )}
    </View>
  );

  return (
    <View className="px-1">
      {/* Time Labels */}
      <View className="flex-row justify-between items-center mb-2">
        {liveMode ? (
          <View className="flex-row items-center gap-1.5">
            <LiveDot />
            <Text className="text-white text-xs font-semibold">{_copy("copy.35e0d0360a0a", { defaultValue: "LIVE" })}</Text>
          </View>
        ) : (
          <Text
            className="text-white text-xs font-medium"
            accessibilityLabel={_copy("copy.3f817964c0a8", { defaultValue: "Current position: {{value1}}", value1: formattedPosition })}
          >
            {formattedPosition}
          </Text>
        )}
        <Text
          className="text-white/70 text-xs font-medium"
          accessibilityLabel={t('player.durationLabel', { time: formattedDuration })}
        >
          {liveMode ? '' : `-${remainingTime}`}
        </Text>
      </View>

      {/* Progress Bar Track. The pan sits on the full 32dp strip, not the
          3dp bar, so a drag starting anywhere near the bar scrubs. The pan is
          disabled in live mode, so taps still fall through to the Pressable. */}
      <GestureDetector gesture={panGesture}>
      <Animated.View>
      <Pressable
        onLayout={(e) => onLayoutWidth(e.nativeEvent.layout.width)}
        onPress={(e) => !liveMode && onPressBar(e.nativeEvent.locationX)}
        className="h-8 justify-center"
        accessibilityRole="adjustable"
        accessibilityLabel={t('player.progressPercent', { percent: Math.round(progressRatio * 100) })}
        accessibilityHint={t('player.seekHint')}
      >
        {progressBarContent}

        {/* Scrubber Thumb (only in non-live mode) */}
        {!liveMode && (
          <Animated.View
            style={[
              {
                left: `${progressRatio * 100}%`,
                marginLeft: -8,
                position: 'absolute',
                width: 16,
                height: 16,
                borderRadius: 8,
                backgroundColor: '#F4F4F5',
              },
              scrubberAnimatedStyle,
            ]}
            pointerEvents="none"
          />
        )}
      </Pressable>
      </Animated.View>
      </GestureDetector>
    </View>
  );
};

export default memo(ProgressBar);
