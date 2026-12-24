import { avatarRadius } from './Avatar';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery } from '@tanstack/react-query';
import { Txt } from './Txt';
import { getChat, getChatHistory, replayLinesAt, type ChatLine } from '../services/liveChat.service';
import { badgeArt } from '../lib/badges';
import { colors, spacing, OVERSCAN, s } from '../config/theme';
import { t } from '../lib/i18n';

/** Lines on screen. More than this and the column climbs over the picture. */
const VISIBLE_LINES = 7;
// Leave space for the composer and scrollable comments below the replay.
const REPLAY_LINES = 2;
/** Rows of text a replay message may take before it is shortened. */
const REPLAY_TEXT_LINES = 6;
const POLL_MS = 3_000;

/**
 * The stream's chat, down the right edge of the picture.
 *
 * Passive on purpose: nothing in it takes focus, so it never steals the
 * remote from the player controls, and it is toggled from the control bar.
 * Live, it polls the room every few seconds. On a replay it loads the whole
 * chat once and plays it back in step with the recording: a line shows when
 * the video reaches the moment it was sent, so the room reacts on cue.
 */
export function LiveChatOverlay({
  room,
  visible,
  replayStartedAt,
  positionSeconds,
  raised,
}: {
  room: string;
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

  const history = useQuery({
    queryKey: ['livechat', 'history', room],
    queryFn: () => getChatHistory(room),
    enabled: visible && isReplay,
    staleTime: 10 * 60 * 1000,
  });

  const lines = useMemo<ChatLine[]>(() => {
    if (!isReplay) return (live.data ?? []).slice(-VISIBLE_LINES);
    return replayLinesAt(history.data ?? [], replayStartedAt, positionSeconds ?? 0).slice(-REPLAY_LINES);
  }, [isReplay, live.data, history.data, replayStartedAt, positionSeconds]);

  if (!visible) return null;
  const empty = lines.length === 0;
  const loading = isReplay ? history.isLoading : live.isLoading;

  return (
    <View style={isReplay ? styles.replay : [styles.column, raised && styles.columnRaised]} pointerEvents="none">
      {!isReplay && (
        <LinearGradient
          colors={['rgba(1,3,5,0)', 'rgba(1,3,5,0.72)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 0.35 }}
          style={styles.scrim}
        />
      )}
      <Txt variant="meta" color={colors.neutrals[300]} style={styles.heading}>
        {isReplay ? t('Chat replay') : t('Live chat')}
      </Txt>
      {empty ? (
        <Txt variant="meta" color={colors.neutrals[400]}>
          {loading ? t('Loading chat…') : isReplay ? t('No chat yet at this point.') : t('Nobody has said anything yet.')}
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
                {!!badgeArt(line.tier) && (
                  <Image source={badgeArt(line.tier)} style={styles.badge} contentFit="contain" accessibilityLabel={line.tier ?? undefined} />
                )}
              </View>
              {/* The whole message, however long: when the column is full the
                  oldest lines slide out at the top instead. */}
              <Txt variant="card" numberOfLines={isReplay ? REPLAY_TEXT_LINES : undefined}>
                {line.text}
              </Txt>
            </View>
          </View>
        ))}
        </View>
      )}
    </View>
  );
}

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
    width: s(330),
    maxHeight: '78%',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
    justifyContent: 'flex-end',
  },
  columnRaised: {
    // Clear of the control bar (buttons plus the progress row).
    bottom: OVERSCAN.y + s(150),
    maxHeight: '55%',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: s(14),
  },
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
  badge: {
    width: s(20),
    height: s(20),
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
