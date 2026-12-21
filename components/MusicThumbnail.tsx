import React, { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { colors, OVERSCAN, radius, s } from '../config/theme';
import { musicPlayback } from '../lib/musicPlayback';
import { t } from '../lib/i18n';
import type { RootStackParamList } from '../navigation/types';
import { Focusable } from './Focusable';
import { Txt } from './Txt';

export function MusicThumbnail() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const session = useSyncExternalStore(musicPlayback.subscribe, musicPlayback.snapshot);
  if (!session) return null;
  const { params } = session;
  return (
    <Focusable style={styles.dock} onPress={() => navigation.navigate('Player', params)}>
      <View style={styles.row}>
        <View style={styles.cover}>
          <Ionicons name="musical-notes" color={colors.foreground} size={s(28)} />
          {params.poster && (
            <Image source={{ uri: params.poster }} style={StyleSheet.absoluteFill} contentFit="cover" />
          )}
        </View>
        <View style={styles.text}>
          <Txt variant="card" numberOfLines={1} color={colors.foreground}>{params.title}</Txt>
          <Txt variant="meta" color={colors.neutrals[300]}>{t('Expand')}</Txt>
        </View>
        <Ionicons name="expand-outline" color={colors.foreground} size={s(21)} />
      </View>
    </Focusable>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', right: OVERSCAN.x, bottom: OVERSCAN.y },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: s(12), padding: s(10),
    backgroundColor: colors.cardSolid, borderRadius: radius.md,
  },
  cover: { width: s(60), height: s(60), alignItems: 'center', justifyContent: 'center' },
  text: { width: s(184) },
});
