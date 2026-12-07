import React from 'react';
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { PROFILE_BAR_HEIGHT } from './useProfileCollapse';

const android = Platform.OS === 'android';

/** Keep scrolled content below the floating bar without moving the list. */
export default function ProfileScrollViewport({ tabsPinned, children }: {
  scrollY?: SharedValue<number>;
  actionsBottom?: SharedValue<number>;
  tabsPinned?: SharedValue<boolean>;
  children: React.ReactNode;
}) {
  // Clip the stationary viewport on the UI thread. The old 4pt top cut left
  // the bar's side gutters exposed to posts during a fling.
  const inset = useDerivedValue(() => tabsPinned?.value ? PROFILE_BAR_HEIGHT - 4 : 0);
  // On Android translate the clip and counter-translate the content so
  // crossing the pin threshold doesn't trigger layout of the entire pane.
  const viewport = useAnimatedStyle<ViewStyle>(() => android
    ? { transform: [{ translateY: inset.value }] }
    : { marginTop: inset.value, marginBottom: -inset.value });
  const content = useAnimatedStyle<ViewStyle>(() => android
    ? { transform: [{ translateY: -inset.value }] }
    : { marginTop: -inset.value, marginBottom: inset.value });
  return (
    <Animated.View style={[styles.viewport, viewport]}>
      <Animated.View style={[styles.content, content]}>{children}</Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, overflow: 'hidden' },
  content: { flex: 1 },
});
