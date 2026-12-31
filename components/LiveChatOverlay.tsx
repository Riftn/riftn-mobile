import { avatarRadius } from './Avatar';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Txt } from './Txt';
import { getChat, getChatHistory, replayLinesAt, withCheers, type ChatLine } from '../services/liveChat.service';
import { getLiveCheers } from '../services/live.service';
import { formatCount, tokenAmount } from '../lib/format';
import { NameBadge } from './NameBadge';
import { colors, spacing, OVERSCAN, s } from '../config/theme';
import { t } from '../lib/i18n';

/** Lines on screen. More than this and the column climbs over the picture. */
const VISIBLE_LINES = 5;
// Leave space for the composer and scrollable comments below the replay.
const REPLAY_LINES = 2;
/** Rows of text a replay message may take before it is shortened. */
const REPLAY_TEXT_LINES = 6;
/** Rows a live message may take, so one long message never fills the column. */
const LIVE_TEXT_LINES = 2;
const POLL_MS = 3_000;

/**
 * The stream's chat, small in the bottom right corner of the picture: name and
 * message in one run of text, with the hearts and tips people send between them.
 *
 * Passive on purpose: nothing in it takes focus, so it never steals the
 * remote from the player controls, and it is toggled from the control bar.
 * Live, it polls the room every few seconds. On a replay it loads the whole
 * chat once and plays it back in step with the recording: a line shows when
 * the video reaches the moment it was sent, so the room reacts on cue.
 */
export function LiveChatOverlay({
  room,
  streamId,
  visible,
  replayStartedAt,
  positionSeconds,
  raised,
}: {
  room: string;
  /** Set on a live: its hearts and tips show between the messages. */
  streamId?: string;
  visible: boolean;
  /** Set for a replay: when the live started (ms), to line chat up with playback. */
  replayStartedAt?: number;
  positionSeconds?: number;
  /** The control bar is up; sit above it. */
  raised?: boolean;
}) {
  const isReplay = typeof replayStartedAt === 'number';

  const live = useQuery({
    queryKey: ['livechat', room],
    queryFn: () => getChat(room),
    enabled: visible && !isReplay,
    refetchInterval: visible && !isReplay ? POLL_MS : false,
    staleTime: 0,
  });

  const cheers = useQuery({
    queryKey: ['livechat', 'cheers', streamId],
    queryFn: () => getLiveCheers(streamId!),
    enabled: visible && !isReplay && !!streamId,
    refetchInterval: visible && !isReplay ? POLL_MS : false,
    staleTime: 0,
  });

  const history = useQuery({
    queryKey: ['livechat', 'history', room],
    queryFn: () => getChatHistory(room),
    enabled: visible && isReplay,
    staleTime: 10 * 60 * 1000,
  });

  const lines = useMemo<ChatLine[]>(() => {
    if (!isReplay) return withCheers(live.data ?? [], cheers.data ?? []).slice(-VISIBLE_LINES);
    return replayLinesAt(history.data ?? [], replayStartedAt, positionSeconds ?? 0).slice(-REPLAY_LINES);
  }, [isReplay, live.data, cheers.data, history.data, replayStartedAt, positionSeconds]);

  if (!visible) return null;

  if (!isReplay) {
    // Nothing said yet needs no words over somebody's picture.
    if (!lines.length) return null;
    return (
      <View style={[styles.column, raised && styles.columnRaised]} pointerEvents="none">
        {lines.map((line) => (
          <View key={line.id} style={styles.liveLine}>
            {line.avatar ? (
              <Image source={{ uri: line.avatar }} style={liveAvatarStyle} contentFit="cover" cachePolicy="memory-disk" />
            ) : (
              <View style={liveAvatarStyle} />
            )}
            <View style={styles.lineBody}>
              <View style={styles.nameRow}>
                <Txt variant="meta" numberOfLines={1} style={[styles.name, styles.liveName]} color={line.moderator ? '#4FE3E0' : colors.neutrals[300]}>
                  {line.name}
                </Txt>
                <NameBadge address={line.address} tier={line.tier} variant="meta" />
                {!!line.hearts && (
                  <>
                    <Ionicons name="heart" size={s(14)} color="#FF3B5C" />
                    {line.hearts > 1 && <Txt variant="meta">{formatCount(line.hearts)}</Txt>}
                  </>
                )}
              </View>
              {line.tip !== undefined ? (
                <Txt variant="meta" style={styles.liveName} color={TIP_COLOR}>
                  {line.tip ? t('sent {amount} Tokens', { amount: tokenAmount(line.tip) }) : t('sent a tip')}
                </Txt>
              ) : !!line.text && (
                <Txt variant="meta" numberOfLines={LIVE_TEXT_LINES}>{line.text}</Txt>
              )}
            </View>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.replay} pointerEvents="none">
      <Txt variant="meta" color={colors.neutrals[300]} style={styles.heading}>{t('Chat replay')}</Txt>
      {lines.length === 0 ? (
        <Txt variant="meta" color={colors.neutrals[400]}>
          {history.isLoading ? t('Loading chat…') : t('No chat yet at this point.')}
        </Txt>
      ) : (
        <View style={styles.lines}>
        {lines.map((line) => (
          <View key={line.id} style={styles.line}>
            {line.avatar ? (
              <Image source={{ uri: line.avatar }} style={avatarStyle} contentFit="cover" cachePolicy="memory-disk" />
            ) : (
              <View style={avatarStyle} />
            )}
            <View style={styles.lineBody}>
              <View style={styles.nameRow}>
                <Txt variant="meta" numberOfLines={1} style={styles.name} color={line.moderator ? '#4FE3E0' : colors.neutrals[300]}>
                  {line.name}
                </Txt>
                {/* The badge picture, as on the site and the phone, never its
                    tier name as text. */}
                <NameBadge address={line.address} tier={line.tier} variant="meta" />
              </View>
              <Txt variant="card" numberOfLines={REPLAY_TEXT_LINES}>{line.text}</Txt>
            </View>
          </View>
        ))}
        </View>
      )}
    </View>
  );
}

const TIP_COLOR = '#FFD36B';

const liveAvatarStyle = {
  width: s(22),
  height: s(22),
  borderRadius: avatarRadius(s(22)),
  backgroundColor: colors.neutrals[800],
  marginTop: s(1),
} as const;

const avatarStyle = {
  width: s(30),
  height: s(30),
  borderRadius: avatarRadius(s(30)),
  backgroundColor: colors.neutrals[800],
} as const;

const styles = StyleSheet.create({
  replay: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  column: {
    position: 'absolute',
    right: OVERSCAN.x,
    bottom: OVERSCAN.y,
    width: s(250),
    maxHeight: '60%',
    overflow: 'hidden',
    justifyContent: 'flex-end',
    gap: s(8),
    padding: s(12),
    borderRadius: s(14),
    // One quiet pane: words straight on a busy screen share can't be read.
    backgroundColor: 'rgba(1,3,5,0.8)',
  },
  columnRaised: {
    // Clear of the control bar (buttons plus the progress row).
    bottom: OVERSCAN.y + s(150),
  },
  liveLine: {
    flexDirection: 'row',
    gap: s(8),
    alignItems: 'flex-start',
  },
  liveName: { fontFamily: 'Manrope_600SemiBold' },
  lines: {
    flexShrink: 1,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  heading: {
    marginBottom: s(2),
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
  },
  name: {
    flexShrink: 1,
  },
  line: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  lineBody: {
    flex: 1,
    gap: s(1),
  },
});
