import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { formatNotificationCount } from '../../libs/notification-count-setting';
import { FLASH_MS, FLASH_OPACITY, FLASH_TIMES, shouldFlash } from '../../libs/unread-dot';

interface Props {
  unread: number;
  size: number;
  showCount: boolean;
  countColor: string;
  message?: boolean;
  active?: boolean;
}

export default function NavUnreadIndicator({ unread, size, showCount, countColor, message, active = true }: Props) {
  const previous = useRef(unread);
  const reduced = useReducedMotion();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const elapsed = useSharedValue(FLASH_MS);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => listener.remove();
  }, []);

  useEffect(() => {
    // Update the baseline even in the background so focus and settings changes
    // cannot replay a burst for an already visible unread count.
    const arrival = shouldFlash(previous.current, unread, active && foreground && !reduced && !showCount);
    previous.current = unread;
    if (arrival) {
      elapsed.value = 0;
      elapsed.value = withTiming(FLASH_MS, {
        duration: FLASH_MS, easing: Easing.linear, reduceMotion: ReduceMotion.System,
      });
    } else {
      elapsed.value = FLASH_MS;
    }
    return () => cancelAnimation(elapsed);
  }, [active, foreground, reduced, showCount, unread, elapsed]);

  const pulse = useAnimatedStyle(() => ({
    opacity: interpolate(elapsed.value, FLASH_TIMES, FLASH_OPACITY),
  }));

  if (!(unread > 0)) return null;
  if (showCount) {
    return (
      <View style={[styles.count, {
        backgroundColor: countColor, top: -size * 0.22, right: -size * (message ? 0.38 : 0.05),
      }]}>
        <Text allowFontScaling={false} style={styles.number}>{formatNotificationCount(unread)}</Text>
      </View>
    );
  }
  return <Animated.View testID={message ? 'messages-nav-dot' : 'notification-bell-dot'}
    style={[styles.dot, message ? styles.envelope : styles.bell, pulse]} />;
}

const styles = StyleSheet.create({
  dot: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: '#ff515b' },
  envelope: { top: -1, right: -1 },
  bell: { top: 2, right: 0 },
  count: {
    position: 'absolute', minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  number: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', lineHeight: 14, fontVariant: ['tabular-nums'] },
});
