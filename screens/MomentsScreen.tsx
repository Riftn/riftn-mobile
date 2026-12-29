import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from '../lib/video';
import { useEventListener } from 'expo';
import { useKeepAwake } from 'expo-keep-awake';
import { Avatar } from '../components/Avatar';
import { Txt } from '../components/Txt';
import { useTVEventHandler } from '../lib/tv';
import { timeAgo } from '../lib/format';
import { markMomentViewed } from '../services/moments.service';
import { colors, spacing, OVERSCAN, s } from '../config/theme';
import type { RootStackParamList } from '../navigation/types';
import { t } from '../lib/i18n';

const PHOTO_MS = 5000;
const TICK_MS = 100;

/**
 * Full-screen Moments, one person after another, like the site and the app.
 *
 * Remote: right and left move through someone's Moments, down and up skip to
 * the next or previous person, play/pause holds the current one, Back leaves.
 * Photos stay up for five seconds; videos play to the end.
 */
export function MomentsScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Moments'>>();
  const { entries } = route.params;
  const { height } = useWindowDimensions();
  useKeepAwake();

  const [person, setPerson] = useState(route.params.index);
  const [item, setItem] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);

  const entry = entries[person];
  const moment = entry?.items[item];
  const isVideo = moment?.type === 'video' && !!moment.mediaUrl;

  const close = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);

  const goPerson = useCallback(
    (delta: number) => {
      const next = person + delta;
      if (next < 0) return;
      if (next >= entries.length) {
        close();
        return;
      }
      setPerson(next);
      setItem(0);
      setProgress(0);
    },
    [person, entries.length, close],
  );

  const goItem = useCallback(
    (delta: number) => {
      if (!entry) return;
      const next = item + delta;
      if (next < 0) {
        goPerson(-1);
        return;
      }
      if (next >= entry.items.length) {
        goPerson(1);
        return;
      }
      setItem(next);
      setProgress(0);
    },
    [entry, item, goPerson],
  );

  useEffect(() => {
    if (moment) markMomentViewed(moment.id);
  }, [moment?.id]);

  // Video Moments.
  const player = useVideoPlayer(isVideo ? moment!.mediaUrl : null, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.2;
    p.play();
  });
  const firstUrl = useRef(isVideo ? moment!.mediaUrl : null);
  useEffect(() => {
    if (!isVideo || !moment?.mediaUrl) {
      player.pause();
      return;
    }
    player.muted = !!moment.muted;
    if (moment.mediaUrl === firstUrl.current) {
      firstUrl.current = null;
      return;
    }
    void player.replaceAsync(moment.mediaUrl).then(() => player.play());
  }, [moment?.id]);
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (!isVideo) return;
    const total = player.duration || (moment?.durationMs ?? 0) / 1000;
    if (total > 0) setProgress(Math.min(1, currentTime / total));
  });
  useEventListener(player, 'playToEnd', () => {
    if (isVideo) goItem(1);
  });
  useEventListener(player, 'statusChange', ({ status }) => {
    if (isVideo && status === 'error') goItem(1);
  });

  // Photo Moments run on a clock.
  useEffect(() => {
    if (!moment || isVideo || paused) return;
    const total = moment.durationMs > 0 ? moment.durationMs : PHOTO_MS;
    const timer = setInterval(() => {
      setProgress((p) => {
        const next = p + TICK_MS / total;
        return next >= 1 ? 1 : next;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [moment?.id, isVideo, paused]);
  useEffect(() => {
    if (!isVideo && progress >= 1) goItem(1);
  }, [progress, isVideo, goItem]);

  useTVEventHandler(
    useCallback(
      (evt: { eventType: string }) => {
        if (evt.eventType === 'right') goItem(1);
        else if (evt.eventType === 'left') goItem(-1);
        else if (evt.eventType === 'down') goPerson(1);
        else if (evt.eventType === 'up') goPerson(-1);
        else if (evt.eventType === 'playPause' || evt.eventType === 'select') {
          setPaused((was) => {
            if (isVideo) {
              if (was) player.play();
              else player.pause();
            }
            return !was;
          });
        }
      },
      [goItem, goPerson, isVideo, player],
    ),
  );

  if (!entry || !moment) return null;

  const stageWidth = Math.round((height * 9) / 16);
  const backdrop = moment.posterUrl || moment.mediaUrl || undefined;
  const name = entry.author.displayName || entry.author.username || 'Riftn';

  return (
    <View style={styles.root}>
      {!!backdrop && <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} />}
      <View style={styles.dim} />

      <View style={[styles.stage, { width: stageWidth, height }]}>
        {isVideo ? (
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            nativeControls={false}
            fullscreenOptions={{ enable: false }}
            allowsPictureInPicture={false}
          />
        ) : (
          <Image source={{ uri: moment.mediaUrl || moment.posterUrl || undefined }} style={StyleSheet.absoluteFill} contentFit="contain" transition={160} />
        )}
        {!!moment.overlayUrl && (
          <Image source={{ uri: moment.overlayUrl }} style={StyleSheet.absoluteFill} contentFit="contain" />
        )}

        {/* Keeps the name and bars readable on a bright photo. */}
        <LinearGradient
          colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)']}
          style={styles.topShade}
          pointerEvents="none"
        />
        <View style={styles.top} pointerEvents="none">
          <View style={styles.bars}>
            {entry.items.map((it, i) => (
              <View key={it.id} style={styles.bar}>
                <View
                  style={[
                    styles.barFill,
                    { width: `${Math.round((i < item ? 1 : i === item ? progress : 0) * 100)}%` },
                  ]}
                />
              </View>
            ))}
          </View>
          <View style={styles.author}>
            <Avatar uri={entry.author.avatarImageUrl} size={s(32)} />
            <Txt variant="card" numberOfLines={1} style={styles.authorName}>{name}</Txt>
            <Txt variant="meta" color={colors.neutrals[300]}>{timeAgo(moment.createdAt)}</Txt>
            {paused && <Txt variant="meta" color={colors.neutrals[300]}>{' '}{t('· Paused')}</Txt>}
          </View>
        </View>

        {!!moment.caption && (
          <View style={styles.captionWrap} pointerEvents="none">
            <Txt variant="body" numberOfLines={3} style={styles.caption}>{moment.caption}</Txt>
          </View>
        )}
      </View>

      <View style={styles.hint} pointerEvents="none">
        <Txt variant="meta" color={colors.neutrals[300]}>{t('Left and right: Moments · Up and down: people · OK: pause')}</Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', alignItems: 'center' },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  stage: { overflow: 'hidden', backgroundColor: '#000' },
  top: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    top: OVERSCAN.y,
    gap: spacing.sm,
  },
  topShade: { position: 'absolute', left: 0, right: 0, top: 0, height: s(120) },
  bars: { flexDirection: 'row', gap: s(4) },
  bar: {
    flex: 1,
    height: s(3),
    borderRadius: s(2),
    backgroundColor: 'rgba(255,255,255,0.3)',
    overflow: 'hidden',
  },
  barFill: { height: '100%', backgroundColor: '#FFFFFF' },
  author: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  authorName: { flexShrink: 1 },
  captionWrap: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    bottom: OVERSCAN.y + spacing.lg,
    alignItems: 'center',
  },
  caption: { textAlign: 'center' },
  hint: { position: 'absolute', bottom: OVERSCAN.y, right: OVERSCAN.x },
});
