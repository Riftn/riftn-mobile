import React, { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { RANKS, rankOf, SUITS, suitOf } from '../../../libs/poker/cards';

const SUIT_PATHS = {
  h: 'M12 21C5 15 2 11.500 2 7.800 2 4.800 4.300 3 6.700 3 9 3 11 4.300 12 6.300 13 4.300 15 3 17.300 3 19.700 3 22 4.800 22 7.800 22 11.500 19 15 12 21z',
  d: 'M12 2l8 10-8 10L4 12z',
  s: 'M12 2c4 5 9 7.500 9 11.800 0 2.700-2 4.400-4.200 4.400-1.500 0-2.800-.7-3.600-1.900.2 2.200.9 4 2.300 5.700h-7c1.400-1.700 2.100-3.500 2.300-5.700-.8 1.200-2.100 1.900-3.600 1.900C5 18.200 3 16.500 3 13.800 3 9.500 8 7 12 2z',
  c: 'M12 2a4.700 4.700 0 0 1 4.200 6.800A4.700 4.700 0 1 1 13.300 16c.2 2.200.9 4.300 2.200 6h-7c1.300-1.700 2-3.800 2.200-6A4.700 4.700 0 1 1 7.800 8.800 4.700 4.700 0 0 1 12 2z',
} as const;
const SUIT_NAMES = ['♠', '♥', '♦', '♣'];
const RED = 'hsla(2, 63%, 48%, 1)', INK = 'hsla(240, 11%, 9%, 1)';

/** One card, `width` points wide. It drops onto the table when it first shows. */
export default function PlayingCard({ card, width, delay = 0, style }: { card: number; width: number; delay?: number; style?: StyleProp<ViewStyle> }) {
  const down = useSharedValue(0);
  useEffect(() => { down.value = withDelay(delay, withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) })); }, [delay, down]);
  const drop = useAnimatedStyle(() => ({ opacity: down.value, transform: [{ translateY: (down.value - 1) * 14 }] }));
  const suit = SUITS[suitOf(card)], rank = RANKS[rankOf(card)], colour = suit === 'h' || suit === 'd' ? RED : INK;
  const art = width * 0.56;
  return (
    <Animated.View accessible accessibilityRole="image" accessibilityLabel={`${rank} ${SUIT_NAMES[suitOf(card)]}`} style={[style, drop]}>
      <View style={[styles.card, { width, height: Math.round(width * 1.4), borderRadius: Math.max(4, Math.round(width * 0.12)) }]}>
        <Text allowFontScaling={false} style={[styles.rank, { left: width * 0.09, top: width * 0.05, fontSize: width * 0.42, lineHeight: width * 0.48, color: colour }]}>{rank}</Text>
        <Svg viewBox="0 0 24 24" width={art} height={art} style={{ position: 'absolute', right: width * 0.08, bottom: width * 0.1 }}><Path d={SUIT_PATHS[suit]} fill={colour} /></Svg>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: 'hsla(60, 27%, 98%, 1)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'hsla(0, 0%, 0%, 0.35)', overflow: 'hidden' },
  rank: { position: 'absolute', fontWeight: '800', letterSpacing: -0.6 },
});
