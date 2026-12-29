import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ErrorState, Loading } from '../components/States';
import { t } from '../lib/i18n';
import { gameUrl } from '../services/games.service';
import type { RootStackParamList } from '../navigation/types';

/** How long the page around the game may take to answer. */
const WAIT_MS = 30_000;

export function GameScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'Game'>) {
  const { slug, title } = route.params;
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useKeepAwake();
  // Read with the first game, not with the app. A TV app installed before the
  // web view was added gets this code too, and there reading it throws.
  const { GameFrame } = require('../components/GameFrame') as typeof import('../components/GameFrame');

  useEffect(() => {
    if (state !== 'loading') return;
    const timer = setTimeout(() => setState('failed'), WAIT_MS);
    return () => clearTimeout(timer);
  }, [state]);

  if (state === 'failed') {
    return (
      <View style={styles.root}>
        <ErrorState title={t('The game did not open')} onRetry={() => setState('loading')} />
      </View>
    );
  }
  return (
    <View style={styles.root}>
      <GameFrame
        url={gameUrl(slug)}
        onReady={() => setState('ready')}
        onExit={() => {
          if (navigation.isFocused()) navigation.goBack();
        }}
        onFail={() => setState('failed')}
      />
      {state === 'loading' && (
        <View style={styles.cover} pointerEvents="none">
          <Loading label={title} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#010305' },
  cover: { ...StyleSheet.absoluteFillObject, backgroundColor: '#010305' },
});
