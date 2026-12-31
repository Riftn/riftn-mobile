import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Txt } from './Txt';
import { colors, spacing, s } from '../config/theme';

/**
 * Poster for a Stage with no uploaded cover, in the house "Chrome Mic" look the
 * site and app draw: smoky monochrome, the title, //STATUS above it and a mic.
 * The only colour is the red dot on a live Stage.
 */
export function StageArt({ title, status }: { title: string; status: 'live' | 'upcoming' | 'replay' | 'debate' }) {
  const label = { live: '//LIVE', upcoming: '//SOON', replay: '//REPLAY', debate: '//DEBATE' }[status];
  return (
    <View style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={['#1c1d21', '#0b0b0d', '#25262b']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.inner}>
        <View style={styles.text}>
          <View style={styles.statusRow}>
            {status === 'live' && <View style={styles.dot} />}
            <Txt variant="meta" color={colors.neutrals[400]}>
              {label}
            </Txt>
          </View>
          <Txt variant="card" numberOfLines={2} color={colors.neutrals[200]}>
            {title}
          </Txt>
        </View>
        <Ionicons name={status === 'debate' ? 'chatbubbles' : 'mic'} size={s(40)} color={colors.neutrals[300]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    gap: spacing.sm,
  },
  text: { flex: 1, gap: s(2) },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: s(6) },
  dot: { width: s(7), height: s(7), borderRadius: s(4), backgroundColor: colors.live },
});
