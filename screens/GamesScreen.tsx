import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Grid } from '../components/Grid';
import { PosterCard } from '../components/PosterCard';
import { ErrorState, Loading } from '../components/States';
import { Txt } from '../components/Txt';
import { useGrid } from '../lib/useGrid';
import { t } from '../lib/i18n';
import { getGames } from '../services/games.service';
import { colors, spacing, OVERSCAN } from '../config/theme';
import type { RootStackParamList } from '../navigation/types';

const COLUMNS = 4;

/** The Riftn Arcade. Each game runs in the page riftn.com serves for TVs. */
export function GamesScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { cellWidth, cellHeight } = useGrid(COLUMNS, 16 / 9);
  const games = useQuery({ queryKey: ['games'], queryFn: getGames, staleTime: 30 * 60_000 });

  if (games.isLoading) return <Loading label={t('Loading games')} />;
  if (games.isError) return <ErrorState onRetry={() => void games.refetch()} />;

  return (
    <View style={styles.root}>
      <Grid
        data={games.data ?? []}
        columns={COLUMNS}
        itemWidth={cellWidth}
        itemHeight={cellHeight}
        keyExtractor={(game) => game.slug}
        emptyLabel={t('No games yet')}
        header={
          <View style={styles.header}>
            <Txt variant="title">{t('Games')}</Txt>
            <Txt variant="body" color={colors.mutedForeground}>{t('Play with your remote, a gamepad or your phone.')}</Txt>
          </View>
        }
        renderItem={(game, _index, autoFocus) => (
          <PosterCard
            title={game.title}
            subtitle={game.line}
            imageUrl={game.art}
            width={cellWidth}
            height={cellHeight}
            autoFocus={autoFocus}
            onPress={() => navigation.navigate('Game', { slug: game.slug, title: game.title })}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: OVERSCAN.y },
  header: { gap: spacing.xs, marginBottom: spacing.lg },
});
