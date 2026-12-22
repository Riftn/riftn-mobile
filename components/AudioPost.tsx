import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../services/supabase';
import { colors, radius, spacing, s, type as typography, OVERSCAN } from '../config/theme';
import { duration } from '../lib/format';
import { useFocusColors } from '../lib/useFocusColors';
import { useSurface } from '../lib/useSurface';
import { Txt } from './Txt';
import { Focusable } from './Focusable';
import { bars, isLine, lyricPair, trackHeading, type Line } from '../lib/track';

// Measure the wrapped text at its actual TV width. Only overflow moves,
// and only while the listener is reading that card or playing the song.
const TrackTitle = memo(function TrackTitle({ name, active, variant }: {
  name: string; active: boolean; variant: 'card' | 'title' | 'hero';
}) {
  const offset = useRef(new Animated.Value(0)).current;
  const [height, setHeight] = useState(0);
  const line = typography[variant].lineHeight;
  const overflow = height - 2 * line;
  useEffect(() => {
    offset.setValue(0);
    if (!active || overflow < line / 2) return;
    const scroll = Animated.loop(Animated.sequence([
      Animated.delay(2600),
      Animated.timing(offset, {
        toValue: -overflow, duration: Math.round(1900 * overflow / line),
        easing: Easing.linear, useNativeDriver: true,
      }),
      Animated.delay(2600),
    ]));
    scroll.start();
    return () => scroll.stop();
  }, [active, line, name, offset, overflow]);

  return (
    <View style={{ maxHeight: 2 * line, overflow: 'hidden' }}>
      <Animated.View onLayout={e => setHeight(e.nativeEvent.layout.height)}
        style={{ flexShrink: 0, transform: [{ translateY: offset }] }}>
        <Txt variant={variant} style={{ includeFontPadding: false }}>{name}</Txt>
      </Animated.View>
    </View>
  );
});

const Waveform = memo(function Waveform({ seed, progress, large = false, compact }: {
  seed: string; progress: number; large?: boolean; compact?: boolean;
}) {
  const focus = useFocusColors();
  const values = useMemo(() => bars(seed, large ? 68 : 32), [seed, large]);
  const height = large ? (compact ? 52 : 92) : 36;
  return (
    <View style={[styles.row, { flex: 1, height: s(height), gap: s(2) }]}>
      {values.map((v, i) => (
        <View key={i} style={{
          flex: 1, height: s(Math.max(3, Math.round(v * height))), borderRadius: s(3),
          backgroundColor: i < progress * values.length ? focus.fill : large ? '#ffffff52' : '#ffffffa6',
        }} />
      ))}
    </View>
  );
});

function Cover({ uri, size }: { uri?: string; size: number }) {
  const surface = useSurface();
  return (
    <View style={[styles.cover, { width: size, height: size, borderRadius: surface.corner(radius.md) }]}>
      <Ionicons name="musical-notes" size={size * 0.44} color={colors.neutrals[300]} />
      {!!uri && <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />}
    </View>
  );
}

interface Track {
  title: string;
  seed: string;
  cover?: string;
  seconds?: number;
}

export function AudioPostCard({ title, seed, cover, seconds, artist, listens, rank, width, height, onPress, onFocus, autoFocus }: Track & {
  artist: string; listens: string; rank?: number; width: number; height: number;
  onPress: () => void; onFocus: () => void; autoFocus?: boolean;
}) {
  const surface = useSurface();
  const focus = useFocusColors();
  const corner = surface.corner(s(24));
  const { name, byline } = trackHeading(title, artist);
  return (
    <Focusable alignContent ring={false} scaleOnFocus={false} onPress={onPress} onFocus={onFocus} autoFocus={autoFocus}>
      {focused => (
        <LinearGradient colors={['#16191c', '#08090b', '#08090b']} locations={[0, 0.6, 1]}
          style={[styles.card, { width, height, borderRadius: corner }]}>
          <View style={styles.row}>
            <Cover uri={cover} size={s(52)} />
            <View style={styles.text}>
              <TrackTitle name={name} active={focused} variant="card" />
              <Txt variant="meta" numberOfLines={1} color={colors.neutrals[300]}>{byline}</Txt>
            </View>
          </View>
          <View style={[styles.row, styles.window, { borderRadius: surface.corner(radius.lg) }]}>
            {!!cover && <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} blurRadius={14} contentFit="cover" />}
            <LinearGradient colors={['#08090b70', '#08090bdb']} style={StyleSheet.absoluteFill} />
            <View style={[styles.disc, { backgroundColor: focused ? focus.fill : '#ffffff24' }]}>
              <Ionicons name="play" color={focused ? focus.onFill : '#fff'} size={s(18)} />
            </View>
            <Waveform seed={seed} progress={0} />
          </View>
          <View style={styles.row}>
            {!!rank && <Txt variant="meta" color={colors.neutrals[300]}>#{rank}</Txt>}
            <Ionicons name="headset-outline" color={colors.neutrals[300]} size={s(16)} />
            <Txt variant="meta" style={{ flex: 1 }} numberOfLines={1} color={colors.neutrals[300]}>{listens}</Txt>
            <Txt variant="meta">{duration(seconds)}</Txt>
          </View>
          <View style={[StyleSheet.absoluteFill, { borderRadius: corner, borderColor: focused ? focus.ring : '#ffffff26', borderWidth: s(focused ? 3 : 1) }]} />
        </LinearGradient>
      )}
    </Focusable>
  );
}

// Read existing public lyrics only. Opening a track never starts transcription.
export function useTrackLyrics(id?: number | string) {
  return useQuery({
    queryKey: ['track-lyrics', id],
    enabled: id != null,
    staleTime: 300_000,
    retry: false,
    queryFn: async (): Promise<Line[]> => {
      const { data, error } = await supabase.from('transcripts').select('segments')
        .eq('source_kind', 'audio').eq('source_ref', String(id)).eq('visibility', 'public')
        .eq('status', 'ready').maybeSingle();
      if (error || !Array.isArray(data?.segments)) return [];
      return (data.segments as unknown[]).filter(isLine);
    },
  }).data;
}

export function AudioPostDeck({ cover, title, seed, seconds, subtitle, time, progress, lyrics, right, controlsHeight, resume }: Track & {
  subtitle?: string; time: number; progress: number; lyrics?: Line[]; right: number;
  controlsHeight: number; resume?: string;
}) {
  const { current, next } = lyricPair(lyrics, time);
  const narrow = right > OVERSCAN.x;
  const wrapped = controlsHeight > s(90);
  const compact = narrow || !!lyrics || wrapped;
  const artSize = narrow ? 164 : wrapped ? 264 : 344;
  const surface = useSurface();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#08090b' }]}>
      {!!cover && <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} blurRadius={36} contentFit="cover" />}
      <LinearGradient colors={['#08090ba8', '#08090bdb', '#08090b']} style={StyleSheet.absoluteFill} />
      <View style={[styles.deck, { right, bottom: OVERSCAN.y + controlsHeight + spacing.md }]}>
        <Cover uri={cover} size={s(artSize)} />
        <View style={styles.text}>
          <TrackTitle name={title} active variant={compact ? 'title' : 'hero'} />
          {!!subtitle && <Txt variant={compact ? 'body' : 'rail'} color={colors.neutrals[300]} numberOfLines={1}>{subtitle}</Txt>}
          {!!resume && <Txt variant="meta" color={colors.neutrals[300]}>{resume}</Txt>}
          {lyrics && (
            <View style={styles.lyrics}>
              <Txt variant="rail" numberOfLines={2}>{current?.text ?? '♪'}</Txt>
              {!!next && !wrapped && <Txt variant="meta" color={colors.neutrals[300]} numberOfLines={1}>{next.text}</Txt>}
            </View>
          )}
          <LinearGradient colors={['#16191ca6', '#08090be6']}
            style={[styles.timeline, compact && { padding: spacing.sm }, { borderRadius: surface.corner(s(24)) }]}>
            <View style={styles.row}>
              <Waveform seed={seed} progress={progress} large compact={compact} />
            </View>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <Txt variant="meta">{duration(time) || '0:00'}</Txt>
              <Txt variant="meta">{duration(seconds) || '–:––'}</Txt>
            </View>
          </LinearGradient>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', padding: s(12), justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cover: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#24282d', overflow: 'hidden' },
  text: { flex: 1, minWidth: 0, gap: s(2) },
  window: { paddingHorizontal: spacing.sm, height: s(56), overflow: 'hidden', backgroundColor: '#272d34' },
  disc: { width: s(34), height: s(34), borderRadius: s(17), alignItems: 'center', justifyContent: 'center' },
  deck: { position: 'absolute', top: OVERSCAN.y, left: OVERSCAN.x, flexDirection: 'row', alignItems: 'center', gap: s(30) },
  timeline: { borderColor: '#ffffff24', borderWidth: s(1), marginTop: spacing.md, padding: spacing.md, gap: spacing.sm },
  lyrics: { marginTop: spacing.sm, backgroundColor: '#08090bcf', padding: spacing.sm, gap: spacing.xs },
});
