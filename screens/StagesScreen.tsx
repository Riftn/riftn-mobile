import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Rail } from '../components/Rail';
import { PosterCard } from '../components/PosterCard';
import { StageArt } from '../components/StageArt';
import { Txt } from '../components/Txt';
import { Badge } from '../components/Badge';
import { Focusable } from '../components/Focusable';
import { Loading, ErrorState, EmptyState } from '../components/States';
import { TVFocusGuideView } from '../lib/tv';
import { BackHandler } from '../lib/remoteKeys';
import { cdnPath } from '../lib/media';
import { openStageReplay } from '../lib/open';
import { formatCount, scheduleLabel, timeAgo } from '../lib/format';
import { positiveCount } from '../lib/liveLabels';
import {
  getStageBuckets,
  getDebateCards,
  stageLink,
  type Stage,
  type DebateCard,
} from '../services/stages.service';
import env from '../config/env';
import { colors, radius, spacing, cardSize, OVERSCAN, STAGE_INSET, s } from '../config/theme';
import type { RootStackParamList } from '../navigation/types';
import { t } from '../lib/i18n';

const W = cardSize.wide.width;
const H = cardSize.wide.height;

/**
 * Stages and Debates.
 *
 * A live Stage is real-time voice on Agora, which has no TV build, so live and
 * upcoming Stages say where to join on a phone; finished ones play their
 * recording right here. Debates show both sides, who is debating, the
 * audience vote and their Stage.
 */
export function StagesScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const [joining, setJoining] = useState<{ title: string; link: string; when?: string } | null>(null);

  const stages = useQuery({ queryKey: ['stages'], queryFn: getStageBuckets, staleTime: 60_000 });
  const debates = useQuery({ queryKey: ['debates'], queryFn: getDebateCards, staleTime: 60_000 });

  useEffect(() => {
    if (!joining) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setJoining(null);
      return true;
    });
    return () => sub.remove();
  }, [joining]);

  if (stages.isLoading && debates.isLoading) return <Loading label={t('Loading Stages')} />;
  if (stages.isError && debates.isError) {
    return <ErrorState detail={(stages.error as Error)?.message} onRetry={() => void stages.refetch()} />;
  }

  const live = stages.data?.live ?? [];
  const upcoming = stages.data?.upcoming ?? [];
  const replays = stages.data?.replays ?? [];
  const debateCards = debates.data ?? [];
  const empty = !live.length && !upcoming.length && !replays.length && !debateCards.length;

  const openStage = (stage: Stage) => {
    if (stage.status === 'ended' && stage.recording_url) {
      openStageReplay(navigation, stage);
      return;
    }
    setJoining({
      title: stage.title || t('Stage'),
      link: stageLink(env.APP_ORIGIN, stage),
      when: stage.status === 'scheduled' ? scheduleLabel(stage.scheduled_at) : undefined,
    });
  };

  const openDebate = (card: DebateCard) => {
    if (card.stage) {
      openStage(card.stage);
      return;
    }
    setJoining({
      title: card.debate.title,
      link: `${env.APP_ORIGIN.replace(/\/+$/, '')}/debates`,
      when: t('Pick a side on your phone to get matched'),
    });
  };

  const stageCard = (stage: Stage, index: number, api: { focusIndex: (i: number) => void; autoFocus?: boolean }, kind: 'live' | 'upcoming' | 'replay') => (
    <PosterCard
      title={stage.title || t('Stage')}
      imageUrl={stage.cover_image_url ? cdnPath(stage.cover_image_url) : undefined}
      fallback={<StageArt title={stage.title || t('Stage')} status={kind} />}
      live={kind === 'live'}
      tag={kind === 'upcoming' ? t('Coming up') : undefined}
      subtitle={[
        stage.host_username ? `@${stage.host_username}` : null,
        kind === 'live'
          ? positiveCount(stage.listener_count) && t('{n} listening', { n: formatCount(stage.listener_count) })
          : kind === 'upcoming'
            ? scheduleLabel(stage.scheduled_at)
            : timeAgo(stage.ended_at || stage.started_at),
      ]
        .filter(Boolean)
        .join('  ·  ')}
      width={W}
      onPress={() => openStage(stage)}
      onFocus={() => api.focusIndex(index)}
      autoFocus={api.autoFocus}
    />
  );

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Txt variant="title">{t('Stages')}</Txt>
            {live.length > 0 && <Badge label={t('{n} live now', { n: live.length })} tone="live" />}
          </View>
          <Txt variant="body" color={colors.mutedForeground}>{t('Live talks and debates. Replays play here; join live ones from your phone.')}</Txt>
        </View>

        {empty && (
          <EmptyState icon="mic-outline" title={t('No Stages yet')} detail={t('When someone opens a Stage on Riftn it shows up here.')} />
        )}

        <Rail
          title={t('Live now')}
          data={live}
          itemWidth={W}
          itemHeight={H}
          autoFocusFirst
          keyExtractor={(st) => st.id}
          renderItem={(st, i, api) => stageCard(st, i, api, 'live')}
        />

        <Rail
          title={t('Debates')}
          subtitle={debateCards.length ? t('{n} open', { n: debateCards.length }) : undefined}
          data={debateCards}
          itemWidth={W}
          itemHeight={H}
          autoFocusFirst={!live.length}
          keyExtractor={(d) => d.debate.id}
          renderItem={(card, index, api) => {
            const st = card.stage;
            const status = st?.status === 'live' ? 'live' : st?.status === 'ended' ? 'replay' : 'debate';
            const who = card.aName && card.bName
              ? `@${card.aName} vs @${card.bName}`
              : positiveCount(card.volunteers) && t('{n} picked a side', { n: formatCount(card.volunteers) });
            const votes = card.debate.audience_votes && card.votesA + card.votesB > 0
              ? t('{a} - {b} votes', { a: formatCount(card.votesA), b: formatCount(card.votesB) })
              : null;
            return (
              <PosterCard
                title={`${card.debate.side_a} vs ${card.debate.side_b}`}
                fallback={<StageArt title={card.debate.title} status={status === 'replay' ? 'replay' : status === 'live' ? 'live' : 'debate'} />}
                live={status === 'live'}
                tag={status === 'debate' ? t('Debate') : status === 'replay' ? t('Replay') : undefined}
                subtitle={[who, votes].filter(Boolean).join('  ·  ')}
                width={W}
                onPress={() => openDebate(card)}
                onFocus={() => api.focusIndex(index)}
                autoFocus={api.autoFocus}
              />
            );
          }}
        />

        <Rail
          title={t('Coming up')}
          data={upcoming}
          itemWidth={W}
          itemHeight={H}
          autoFocusFirst={!live.length && !debateCards.length && !replays.length}
          keyExtractor={(st) => st.id}
          renderItem={(st, i, api) => stageCard(st, i, api, 'upcoming')}
        />

        <Rail
          title={t('Stage replays')}
          data={replays}
          itemWidth={W}
          itemHeight={H}
          autoFocusFirst={!live.length && !debateCards.length}
          keyExtractor={(st) => st.id}
          renderItem={(st, i, api) => stageCard(st, i, api, 'replay')}
        />
      </ScrollView>

      {joining && (
        <View style={styles.scrim}>
          <TVFocusGuideView autoFocus style={styles.sheet}>
            <Txt variant="title" numberOfLines={2}>
              {joining.title}
            </Txt>
            {!!joining.when && (
              <Txt variant="body" color={colors.neutrals[300]}>
                {joining.when}
              </Txt>
            )}
            <Txt variant="body" color={colors.neutrals[300]}>{t('Join on your phone or laptop at')}</Txt>
            <Txt variant="hero">{joining.link.replace(/^https?:\/\//, '')}</Txt>
            <Focusable
              style={styles.closeWrapper}
              alignContent
              accessibilityLabel={t('Close')}
              onPress={() => setJoining(null)}
              autoFocus
              scaleOnFocus={false}
              borderRadius={radius.button}
            >
              {(focused) => (
                <View style={[styles.close, focused && styles.closeFocused]}>
                  <Ionicons name="close" size={s(22)} color={focused ? colors.controlFocusedForeground : colors.foreground} />
                </View>
              )}
            </Focusable>
          </TVFocusGuideView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  content: { paddingBottom: OVERSCAN.y + spacing.xxl },
  header: {
    paddingTop: OVERSCAN.y,
    paddingLeft: STAGE_INSET,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    width: s(560),
    padding: spacing.xxl,
    gap: spacing.md,
    borderRadius: radius.xl,
    backgroundColor: colors.cardSolid,
    alignItems: 'flex-start',
  },
  closeWrapper: {
    marginTop: spacing.md,
  },
  close: {
    width: s(44),
    height: s(44),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.control,
  },
  closeFocused: { backgroundColor: colors.controlFocused },
});
