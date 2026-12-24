import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from './Avatar';
import { Txt } from './Txt';
import { getLiveCheers, cheersReader, type LiveTip } from '../services/live.service';
import { badgeArt } from '../lib/badges';
import { tokenAmount } from '../lib/format';
import { colors, radius, spacing, OVERSCAN, s } from '../config/theme';
import { t } from '../lib/i18n';

const POLL_MS = 3_000;
const TIP_MS = 6_000;
/** Hearts one check may let go. A storm of taps reads as busy, not as a wall. */
const MAX_HEARTS = 14;
/** Hearts in the air at once, so a slow box never animates a crowd. */
const MAX_FLYING = 24;
const HEART_COLORS = ['#FF3B5C', '#FF5C8A', '#FF7A59', '#F7418F'];

interface Flying { id: number; left: number; size: number; color: string; drift: number }

/**
 * What everybody else sends into a live, shown over the picture: their hearts
 * float up and each tip says who sent it. Takes no focus and catches no keys.
 */
export function LiveCheers({ streamId, hearts, raised }: {
  streamId: string;
  /** Off while a side column covers the place hearts fly. Tips still show. */
  hearts: boolean;
  /** The control bar is up; stay above it. */
  raised: boolean;
}) {
  const [flying, setFlying] = useState<Flying[]>([]);
  const [tips, setTips] = useState<LiveTip[]>([]);
  const showHearts = useRef(hearts);
  showHearts.current = hearts;

  useEffect(() => {
    let gone = false;
    let busy = false;
    let nextId = 0;
    const waiting = new Set<ReturnType<typeof setTimeout>>();
    const read = cheersReader();
    const check = async () => {
      if (busy || AppState.currentState === 'background') return;
      busy = true;
      try {
        const found = read(await getLiveCheers(streamId));
        if (gone) return;
        if (found.tips.length) setTips((old) => [...old, ...found.tips]);
        const count = showHearts.current ? Math.min(MAX_HEARTS, found.hearts) : 0;
        // Spread over the wait for the next check, so they rise one by one.
        for (let i = 0; i < count; i++) {
          const timer = setTimeout(() => {
            waiting.delete(timer);
            const id = nextId++;
            setFlying((old) => old.length >= MAX_FLYING ? old : [...old, {
              id,
              left: Math.random() * 70,
              size: 24 + Math.random() * 16,
              color: HEART_COLORS[id % HEART_COLORS.length],
              drift: (Math.random() - 0.5) * 50,
            }]);
          }, (i * POLL_MS * 0.85) / count);
          waiting.add(timer);
        }
      } catch {
        // The next check tries again.
      } finally {
        busy = false;
      }
    };
    void check();
    const timer = setInterval(() => void check(), POLL_MS);
    return () => {
      gone = true;
      clearInterval(timer);
      waiting.forEach(clearTimeout);
      setFlying([]);
      setTips([]);
    };
  }, [streamId]);

  const landed = useCallback((id: number) => setFlying((old) => old.filter((h) => h.id !== id)), []);

  // One tip at a time, each long enough to read from the sofa.
  const tip = tips[0];
  useEffect(() => {
    if (!tip) return;
    const timer = setTimeout(() => setTips((old) => old.slice(1)), TIP_MS);
    return () => clearTimeout(timer);
  }, [tip]);

  return (
    <>
      {hearts && (
        <View style={[styles.hearts, raised && styles.heartsRaised]} pointerEvents="none">
          {flying.map((heart) => <FlyingHeart key={heart.id} heart={heart} onDone={landed} />)}
        </View>
      )}
      {!!tip && (
        <View style={[styles.tip, raised && styles.tipRaised]} pointerEvents="none" accessibilityLiveRegion="polite">
          <Avatar uri={tip.avatar} size={s(44)} />
          <View style={styles.tipBody}>
            <View style={styles.nameRow}>
              <Txt variant="card" numberOfLines={1} style={styles.name}>{tip.name}</Txt>
              {!!badgeArt(tip.tier) && <Image source={badgeArt(tip.tier)} style={styles.badge} contentFit="contain" />}
            </View>
            <Txt variant="meta" color={colors.neutrals[300]}>
              {tip.tokens ? t('sent {amount} Tokens', { amount: tokenAmount(tip.tokens) }) : t('sent a tip')}
            </Txt>
          </View>
        </View>
      )}
    </>
  );
}

function FlyingHeart({ heart, onDone }: { heart: Flying; onDone: (id: number) => void }) {
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const flight = Animated.timing(rise, { toValue: 1, duration: 2_800, easing: Easing.out(Easing.quad), useNativeDriver: true });
    flight.start(({ finished }) => { if (finished) onDone(heart.id); });
    return () => flight.stop();
  }, [rise, heart.id, onDone]);
  return (
    <Animated.View
      testID="live-heart"
      style={[styles.heart, {
        left: s(heart.left),
        opacity: rise.interpolate({ inputRange: [0, 0.08, 0.65, 1], outputRange: [0, 1, 0.9, 0] }),
        transform: [
          { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, -s(270)] }) },
          { translateX: rise.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, s(heart.drift), 0] }) },
          { scale: rise.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0.4, 1, 0.9] }) },
        ],
      }]}
    >
      <Ionicons name="heart" size={s(heart.size)} color={heart.color} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Just left of the chat column, so a heart never covers what people say.
  hearts: {
    position: 'absolute',
    right: OVERSCAN.x + s(340),
    bottom: OVERSCAN.y,
    width: s(110),
    height: s(310),
  },
  heartsRaised: {
    bottom: OVERSCAN.y + s(150),
  },
  heart: {
    position: 'absolute',
    bottom: 0,
  },
  tip: {
    position: 'absolute',
    left: OVERSCAN.x,
    bottom: OVERSCAN.y,
    maxWidth: s(420),
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(1,3,5,0.82)',
  },
  tipRaised: {
    bottom: OVERSCAN.y + s(190),
  },
  tipBody: { flexShrink: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: s(6) },
  name: { flexShrink: 1 },
  badge: { width: s(20), height: s(20) },
});
