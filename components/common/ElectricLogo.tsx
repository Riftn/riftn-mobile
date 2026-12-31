import React from 'react';
import { Image, Pressable, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import ChristmasCross from '../Christmas/ChristmasCross';
import { useChristmasDay } from '../Christmas/useChristmasDay';
import NewYearLogo from '../NewYear/NewYearLogo';
import { useNewYear } from '../NewYear/useNewYear';
import FeedRefreshRing from './FeedRefreshRing';

type Props = { refreshing?: boolean; pullDistance?: SharedValue<number>; source: ImageSourcePropType; width: number; height: number; tint: string; onPress?: () => void; label: string; hint?: string; expanded?: boolean; style?: StyleProp<ViewStyle>; hitSlop?: { top: number; bottom: number; left: number; right: number } };

/** Mobile keeps an intact logo; the refresh ring still reports feed progress. */
export default function ElectricLogo({ refreshing = false, pullDistance, source, width, height, tint, onPress, label, hint, expanded, style, hitSlop }: Props) {
  const christmas = useChristmasDay();
  const newYear = useNewYear();
  const picture = <Image source={source} resizeMode="contain" fadeDuration={0} style={{ width, height, tintColor: tint }} />;
  return <Pressable onPress={onPress} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={expanded === undefined && !refreshing ? undefined : { expanded, busy: refreshing }} style={style}>
    <View pointerEvents="none" style={{ width, height }}>
      {christmas ? (
        <ChristmasCross width={width} height={height} />
      ) : newYear ? (
        <NewYearLogo width={width} height={height} tint={tint}>{picture}</NewYearLogo>
      ) : picture}
      <FeedRefreshRing refreshing={refreshing} distance={pullDistance} color={tint} />
    </View>
  </Pressable>;
}
