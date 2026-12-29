/**
 * The StreamWich live meter: a small chip on your own live stream that ticks
 * up while you stream and shows each minute's payout landing. Only the
 * streamer sees it. Same as riftn-web StreamWichMeterChip.
 *
 * The server pays the coins (riftn-backend src/streamwich); this chip only
 * reads the meter every 20 seconds and counts the current minute in between.
 * In Live Studio it does not navigate (leaving would interrupt the
 * broadcast); elsewhere a tap opens the game.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { formatCount } from '../../libs/format-count';
import { streamWichMeter } from '../../services/games.service';
import { SandwichArt, skinOf } from './streamwichSkins';

const WHITE = 'hsla(0, 0%, 100%, 1)';
const WHITE_DIM = 'hsla(0, 0%, 100%, 0.8)';
const GLASS = 'hsla(0, 0%, 0%, 0.55)';

export default function StreamWichMeterChip({ onPress, style }: { onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ['streamwich', 'meter'],
    queryFn: streamWichMeter,
    refetchInterval: 20_000,
    staleTime: 10_000,
  });
  const [now, setNow] = useState(() => Date.now());
  const [pop, setPop] = useState<number | null>(null);
  const lastPaid = useRef<string | null>(null);
  const popAnim = useSharedValue(0);
  const earning = !!data?.live?.earning;

  useEffect(() => {
    if (!earning) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [earning]);

  useEffect(() => {
    const at = data?.lastPaidAt ?? null;
    if (lastPaid.current && at && at !== lastPaid.current && (data?.lastPaidCoins ?? 0) > 0) {
      setPop(data!.lastPaidCoins);
      popAnim.value = withSequence(withTiming(1, { duration: 220 }), withDelay(1600, withTiming(0, { duration: 380 })));
    }
    lastPaid.current = at;
  }, [data, popAnim]);

  const popStyle = useAnimatedStyle(() => ({
    opacity: popAnim.value,
    transform: [{ translateY: -8 * popAnim.value }],
  }));

  if (!data?.live) return null;
  const skin = skinOf(data.skin);
  const next = Date.parse(data.live.nextPayAt);
  const into = Math.max(0, Math.min(60, 60 - (next - now) / 1000));
  const soFar = earning ? Math.floor(into * data.perSecond) : 0;
  const line = earning
    ? t('games.streamwich.chipEarning', { n: formatCount(soFar) })
    : data.live.reason === 'paused'
      ? t('games.streamwich.chipPaused')
      : t('games.streamwich.chipWaiting');
  const label = t('games.streamwich.chipLabel', { coins: formatCount(data.balance), line });

  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={label} style={style}>
      <View style={[styles.chip, { borderColor: skin.id === 'paper' ? 'hsla(0, 0%, 100%, 0.25)' : skin.edge }]}>
        <View style={[styles.art, { backgroundColor: skin.id === 'paper' ? 'hsla(40, 50%, 96%, 1)' : 'hsla(0, 0%, 100%, 0.06)' }]}>
          <SandwichArt skin={skin} size={24} live={earning} />
        </View>
        <View style={{ minWidth: 0 }}>
          <Text style={styles.balance}>{formatCount(data.balance)}</Text>
          <Text style={styles.line} numberOfLines={1}>{line}</Text>
        </View>
      </View>
      {pop != null ? (
        <Animated.View pointerEvents="none" style={[styles.pop, { backgroundColor: skin.buttonBg }, popStyle]}>
          <Text style={[styles.popText, { color: skin.buttonInk }]}>+{formatCount(pop)}</Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingVertical: 4, paddingLeft: 4, paddingRight: 10, backgroundColor: GLASS, borderWidth: 1 },
  art: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  balance: { color: WHITE, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  line: { color: WHITE_DIM, fontSize: 11, fontVariant: ['tabular-nums'] },
  pop: { position: 'absolute', top: -12, right: 4, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  popText: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
