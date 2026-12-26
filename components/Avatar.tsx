import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { avatarUrl } from '../lib/media';
import { useTvTheme } from '../contexts/ThemeContext';
import { colors, s } from '../config/theme';

/**
 * One avatar shape everywhere: a rounded square whose corner is a fifth of its
 * side, the same 20% the site (`rounded-avatar`) and the app (`avatarRadius`)
 * use. The placeholder and any ring take their corners from the same rule, so
 * nothing changes shape while a picture loads.
 */
export const AVATAR_CORNER = 0.2;
export function avatarRadius(size: number): number {
  return Math.round(size * AVATAR_CORNER);
}

/** live = on air now; moment = a Moment not seen yet; close = Close Friends Moment; seen = Moment already watched. */
export type AvatarRing = 'live' | 'moment' | 'close' | 'seen' | null;

const RING_COLOURS: Record<Exclude<AvatarRing, null>, { base: string; streak: string[] }> = {
  live: { base: '#e7354a', streak: ['#e7354a', '#ff9aa3', '#ff576a', '#e7354a'] },
  moment: { base: '#ffffff', streak: ['#ffffff', '#8f959e', '#d7dbe1', '#ffffff'] },
  close: { base: '#22c55e', streak: ['#22c55e', '#bbf7d0', '#4ade80', '#22c55e'] },
  seen: { base: 'rgba(255,255,255,0.32)', streak: [] },
};

export interface AvatarProps {
  /** Raw avatar path or URL from the API. */
  uri?: string | null;
  size: number;
  ring?: AvatarRing;
}

/**
 * The ring sits outside the face with a small gap, the way web and the app draw
 * it (gap 4, line 3 at phone size). Live and unseen Moments spin a lighter
 * streak round the ring, slowly, on the native driver: one transform, no
 * per-frame JS, which a TV box can afford.
 */
export function Avatar({ uri, size, ring = null }: AvatarProps) {
  const { theme } = useTvTheme();
  const src = avatarUrl(uri, size);
  const face = (
    <View style={[styles.face, { width: size, height: size, borderRadius: avatarRadius(size) }]}>
      {src ? (
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={120} />
      ) : (
        <Ionicons name="person" size={Math.round(size * 0.46)} color={colors.neutrals[600]} />
      )}
    </View>
  );
  if (!ring) return face;

  const line = Math.max(2, Math.round(size * 0.05));
  const gap = Math.max(2, Math.round(size * 0.06));
  const outer = size + 2 * (gap + line);
  const palette = RING_COLOURS[ring];
  return (
    <View style={{ width: outer, height: outer, borderRadius: avatarRadius(outer), overflow: 'hidden', backgroundColor: palette.base }}>
      {palette.streak.length > 0 && <Streak size={outer} colours={palette.streak} />}
      <View
        style={{
          position: 'absolute',
          left: line,
          top: line,
          width: outer - 2 * line,
          height: outer - 2 * line,
          borderRadius: avatarRadius(outer - 2 * line),
          backgroundColor: theme.page,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {face}
      </View>
    </View>
  );
}

function Streak({ size, colours }: { size: number; colours: string[] }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 3200, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  // A square twice the ring's size, so its corners never show while it turns.
  const big = size * 1.5;
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: 'absolute', left: (size - big) / 2, top: (size - big) / 2, width: big, height: big, transform: [{ rotate }] }}
    >
      <LinearGradient colors={['transparent', 'transparent', ...colours]} locations={[0, 0.5, 0.62, 0.75, 0.88, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  face: {
    overflow: 'hidden',
    backgroundColor: colors.neutrals[800],
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const AVATAR_SIZES = { chat: s(22), card: s(84), header: s(64), account: s(72) } as const;
