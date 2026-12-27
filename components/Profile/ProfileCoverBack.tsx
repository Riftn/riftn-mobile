import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import ScreenHeader from '../ScreenHeader';
import { useAppTheme } from '../../context/ThemeContext';
import { PROFILE_COVER_HEIGHT } from './useProfileCollapse';

/** Where the chip is as the cover's lower edge reaches it, and once the cover has left it. */
const LEAVES = [PROFILE_COVER_HEIGHT - 50, PROFILE_COVER_HEIGHT - 12];

/**
 * Back over a profile's cover, on a squared dark chip so it reads on white
 * banners too. Past the cover the bio's words slide under it: there the chip
 * closes, or the words ran through the arrow. A profile still opening has
 * nothing to scroll and passes no `scrollY`.
 */
export default function ProfileCoverBack({ scrollY, canGoBack = true, onBackPress }: { scrollY?: SharedValue<number>; canGoBack?: boolean; onBackPress?: () => void }) {
  const { skin, theme, isLight } = useAppTheme();
  const scroller = theme === 'scroller';
  const closed = useAnimatedStyle(() => ({ opacity: interpolate(scrollY?.value ?? 0, LEAVES, [0, 1], Extrapolation.CLAMP) }));
  return (
    <View className="dark-surface" pointerEvents="box-none" style={styles.inset}>
      {canGoBack && (
        <View pointerEvents="none" style={[
          styles.scrim,
          skin?.square && { borderRadius: 0 },
          scroller && { borderWidth: 0, borderRadius: 18 },
          scroller && !isLight && { backgroundColor: 'rgba(0,0,0,0.22)' },
        ]}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: skin?.page ?? '#0A0A0C' }, closed]} />
        </View>
      )}
      <ScreenHeader overlay plainBack title="" canGoBack={canGoBack} onBackPress={onBackPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  inset: { position: 'absolute', top: 2, left: 2, right: 0, height: 56 },
  scrim: { position: 'absolute', top: 10, left: 10, width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(10,10,12,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
});
