import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type RouteProp,
} from '@react-navigation/native';
import { StackActions } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { musicPlayback } from '../lib/musicPlayback';
import { useVideoPlayer, type VideoPlayer } from '../lib/video';
import { useEvent } from 'expo';
import { useKeepAwake } from 'expo-keep-awake';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Txt } from '../components/Txt';
import { AudioPostDeck, useTrackLyrics } from '../components/AudioPost';
import { Badge } from '../components/Badge';
import { Focusable } from '../components/Focusable';
import { ErrorState } from '../components/States';
import { CommentsPanel, COMMENTS_PANEL_WIDTH } from '../components/CommentsPanel';
import { WatchersPanel } from '../components/WatchersPanel';
import { LiveChatOverlay } from '../components/LiveChatOverlay';
import { LiveVideo } from '../components/LiveVideo';
import { LiveCheers } from '../components/LiveCheers';
import { TipSheet } from '../components/TipSheet';
import { PhoneTips } from '../components/PhoneTips';
import { ReportSheet } from '../components/ReportSheet';
import type { ReportTarget } from '../services/report.service';
import { TIPS_ENABLED } from '../lib/storefront';
import { useTVEventHandler } from '../lib/tv';
import { BackHandler } from '../lib/remoteKeys';
import { duration as fmtDuration, formatCount } from '../lib/format';
import { reportBrokenChannel } from '../services/liveTv.service';
import { countStationClick } from '../services/music.service';
import { heartLive, isPostLiked, react, toggleSave } from '../services/engagement.service';
import { useAuth } from '../contexts/AuthContext';
import { useFocusColors } from '../lib/useFocusColors';
import { openCreator, stepQueue, streamParams } from '../lib/open';
import { getAudience, getStreamBuckets } from '../services/live.service';
import { handlePlayerBack, leavePlayer } from '../lib/playerBack';
import { resumePosition, saveResumePoint } from '../lib/resume';
import { behindLive, isBehindLive, liveStep } from '../lib/liveRewind';
import { watchingCount } from '../lib/liveLabels';
import { useTranslatedTitle } from '../lib/translateTitle';
import { queryClient } from '../config/queryClient';
import { colors, radius, spacing, OVERSCAN, s } from '../config/theme';
import type { PlayerParams, RootStackParamList } from '../navigation/types';
import { t } from '../lib/i18n';

const CONTROLS_TIMEOUT_MS = 4_000;
const SEEK_STEP_SECONDS = 10;
/** How often a live asks how many are watching. */
const AUDIENCE_POLL_MS = 15_000;
/** How long to wait for the first picture before trying another source. */
const STALL_MS = 15_000;
/** How long the "offline" message stays up before the next channel plays. */
const SKIP_DEAD_MS = 3_000;
/** Room kept free on the right while the comments column is open. */
const SIDE_INSET = COMMENTS_PANEL_WIDTH + OVERSCAN.x + spacing.md;

/**
 * Fullscreen playback.
 *
 * Three decisions here are TV-specific and none of them survive being copied
 * from a phone player.
 *
 * **Controls are hidden by default and summoned by any key.** A phone player
 * shows chrome because a tap is ambiguous. A remote is not: the user is either
 * watching or operating, and leaving a control bar over the picture is the
 * single most complained-about thing in a TV app.
 *
 * **Nothing depends on a gesture.** There is no scrubbing, no pinch, no swipe.
 * Seeking is ±10s buttons and the D-pad, which is what every remote can do and
 * what every TV viewer already expects.
 *
 * **A source that fails is retried on the next candidate before it is called an
 * error**, and for IPTV the failure is reported upstream. The channel list rots
 * continuously — hosts vanish, tokens expire — and client reports are the only
 * thing keeping the curated table honest.
 */
export function PlayerScreen() {
  const { params } = useRoute<RouteProp<RootStackParamList, 'Player'>>();
  const music = params.audioOnly && (
    params.musicPost || params.stationId != null || (params.kind === 'video' && params.tokenId != null)
  );
  return music ? <MusicPlayer /> : <StandardPlayer />;
}

function StandardPlayer() {
  const { params } = useRoute<RouteProp<RootStackParamList, 'Player'>>();
  const [sourceIndex, setSourceIndex] = useState(0);
  const navigation = useNavigation();
  const player = useVideoPlayer(params.sources[sourceIndex] ?? null, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 1;
  });
  useEffect(() => {
    if (!navigation.isFocused()) return;
    musicPlayback.stop();
    player.play();
  }, [navigation, player]);
  // An error and the startup timeout can arrive in the same frame.
  const retry = useCallback(() => setSourceIndex(sourceIndex + 1), [sourceIndex]);
  return <Playback player={player} sourceIndex={sourceIndex} retry={retry} />;
}

function MusicPlayer() {
  const { params } = useRoute<RouteProp<RootStackParamList, 'Player'>>();
  const [session, setSession] = useState<ReturnType<typeof musicPlayback.open>>();
  useEffect(() => {
    const current = musicPlayback.open(params);
    setSession(current);
    return current.close;
  }, [params]);

  return session ? <Playback {...session} /> : null;
}

function Playback({ player, restored, minimize, sourceIndex = 0, retry }: {
  player: VideoPlayer;
  restored?: boolean;
  minimize?: (params: PlayerParams) => void;
  sourceIndex?: number;
  retry?: () => void;
}) {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Player'>>();
  const {
    kind,
    title,
    subtitle,
    sources,
    poster,
    channelId,
    tokenId,
    creatorAddress,
    creatorName,
    chatRoom,
    streamId,
    replayStartedAt,
  } = route.params;
  const { isSignedIn } = useAuth();
  const audioOnly = !!route.params.audioOnly;
  const song = audioOnly && kind === 'video' && (route.params.musicPost || tokenId != null);
  const lyrics = useTrackLyrics(song ? tokenId : undefined);
  const [showLyrics, setShowLyrics] = useState(false);
  // Posts read in the app language, like the rails that opened them.
  const shownTitle = useTranslatedTitle(title, !!tokenId && !(kind === 'live' && title === creatorName?.trim()));

  // Up and down flip between lives, like swiping on the phone. The list is the
  // one the Live screen already loaded, so a flip costs no extra request.
  const liveList = useQuery({
    queryKey: ['live', 'buckets'],
    queryFn: getStreamBuckets,
    staleTime: 60_000,
    enabled: kind === 'live',
  });
  const lives = useMemo(
    () => (kind === 'live' ? (liveList.data?.live ?? []).filter((s) => !!streamParams(s)) : []),
    [kind, liveList.data],
  );
  const queue = route.params.queue;
  const queueIndex = route.params.queueIndex ?? 0;
  const hasQueue = !!queue && queue.length > 1;
  const skipDeadChannel = kind === 'channel' && hasQueue;
  const stepPlayback = useCallback(
    (delta: -1 | 1) => {
      // Step only through the row that opened the player.
      if (queue) {
        const entry = stepQueue(queue, queueIndex, delta);
        if (!entry) return false;
        player.pause();
        if (entry.stationId) countStationClick(entry.stationId);
        navigation.dispatch(StackActions.replace('Player', entry));
        return true;
      }
      if (lives.length < 2) return false;
      const here = lives.findIndex((s) => s._id === route.params.streamId);
      const next = lives[(Math.max(here, 0) + delta + lives.length) % lives.length];
      const params = next && streamParams(next);
      if (!params || next._id === route.params.streamId) return false;
      player.pause();
      navigation.dispatch(StackActions.replace('Player', params));
      return true;
    },
    [lives, navigation, player, queue, queueIndex, route.params.streamId],
  );

  // Optimistic, and deliberately not reconciled against the server afterwards.
  // The endpoints toggle rather than set, so the local flip is always what the
  // server did; re-reading would cost a round-trip mid-playback to learn
  // something already known. A failure reverts.
  const [liked, setLiked] = useState(!!route.params.isLiked);
  const [saved, setSaved] = useState(!!route.params.isSaved);
  const [likePending, setLikePending] = useState(false);
  const [savePending, setSavePending] = useState(false);
  const [tipOpen, setTipping] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  /** The tip and report sheets both cover the player and own the remote. */
  const tipping = tipOpen || !!reporting;

  // The live list does not say whether this account already liked the post, so
  // it is asked once. Liking is a toggle on the server: guessing would take an
  // existing like off.
  const liveLiked = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    if (kind !== 'live' || tokenId === undefined || !isSignedIn) return;
    let current = true;
    const asked = isPostLiked(tokenId);
    liveLiked.current = asked;
    asked.then((yes) => { if (current && yes) setLiked(true); }).catch(() => {});
    return () => { current = false; };
  }, [kind, tokenId, isSignedIn]);

  const onLike = useCallback(async () => {
    if (tokenId === undefined || likePending) return;
    // On a live every press is applause the streamer sees, as on the phone.
    // The first one also likes the post, and pressing again never takes it off.
    if (kind === 'live') {
      if (streamId) heartLive(streamId).catch(() => {});
      if (liked) return;
      setLikePending(true);
      setLiked(true);
      try {
        const already = await (liveLiked.current ?? isPostLiked(tokenId)).catch(() => isPostLiked(tokenId));
        if (!already) await react(tokenId, 'like');
        liveLiked.current = Promise.resolve(true);
      } catch {
        setLiked(false);
      } finally {
        setLikePending(false);
      }
      return;
    }
    setLikePending(true);
    setLiked((v) => !v);
    try {
      await react(tokenId, 'like');
    } catch {
      setLiked((v) => !v);
    } finally {
      setLikePending(false);
    }
  }, [kind, liked, likePending, streamId, tokenId]);

  const onSave = useCallback(async () => {
    if (tokenId === undefined || savePending) return;
    setSavePending(true);
    setSaved((v) => !v);
    try {
      await toggleSave(tokenId);
      // The Saved rail on Home reads a different query; without this it keeps
      // showing yesterday's shelf until the cache goes stale on its own.
      void queryClient.invalidateQueries({ queryKey: ['feed', 'saved'] });
    } catch {
      setSaved((v) => !v);
    } finally {
      setSavePending(false);
    }
  }, [savePending, tokenId]);

  // ExoPlayer does not by itself stop the panel's screensaver, and a two-hour
  // film interrupted by a dimming TV is a bug report every time.
  useKeepAwake();

  const [exhausted, setExhausted] = useState(false);
  const [songControlsHeight, setSongControlsHeight] = useState(s(57));
  const [controlsVisible, setControlsVisible] = useState(true);
  useEffect(() => navigation.addListener('blur', () => musicPlayback.pauseOnBlur(player)), [navigation, player]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [watchersOpen, setWatchersOpen] = useState(false);
  /** Comments and "who is watching" share the column on the right. */
  const sideOpen = commentsOpen || watchersOpen;
  const audience = useQuery({
    queryKey: ['live', 'audience', streamId],
    queryFn: () => getAudience(streamId!),
    enabled: kind === 'live' && !!streamId,
    refetchInterval: AUDIENCE_POLL_MS,
  });
  const watching = watchingCount(audience.data);
  // Only live chat floats over the video. Replays share the comments disclosure.
  const liveRoom = kind === 'live' && chatRoom;
  const replayRoom = kind === 'video' && Number.isFinite(replayStartedAt) && chatRoom;
  const [chatOn, setChatOn] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isLive = kind === 'live' || kind === 'channel';
  // Subscribe to changes, but read the current player. An event from the
  // previous decoder must never advance the new one past its first frame.
  const { error } = useEvent(player, 'statusChange', {
    status: player.status,
    error: undefined,
  });
  const status = player.status;

  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { currentTime, currentOffsetFromLive } = useEvent(player, 'timeUpdate', {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });

  // A live can be rewound a few minutes, to go back to what a slow connection
  // skipped, and then brought back to live.
  const usualOffset = useRef<number | null>(null);
  if (kind === 'live' && currentOffsetFromLive != null && Number.isFinite(currentOffsetFromLive) && isPlaying) {
    usualOffset.current = Math.min(usualOffset.current ?? currentOffsetFromLive, currentOffsetFromLive);
  }
  const behind = kind === 'live' ? behindLive(currentOffsetFromLive, usualOffset.current) : 0;
  const isBehind = isBehindLive(behind);

  // ── Resume ────────────────────────────────────────────────────────────────
  // Seek once, on the first ready. `readyToPlay` fires again after a buffer
  // stall or a source retry, and seeking on those would drag the viewer back
  // to where they came in every time the network hiccuped.
  const resumeTarget = useRef(isLive ? 0 : resumePosition(tokenId));
  const retryPosition = useRef(0);
  const hasResumed = useRef(!!restored);
  const [resumedFrom, setResumedFrom] = useState<number | null>(null);
  const awaitingSeek = useRef(restored ? 0 : resumeTarget.current);
  const hasPosition = useRef(false);

  useEffect(() => {
    if (isLive || status !== 'readyToPlay') return;
    if (retryPosition.current > 0) {
      awaitingSeek.current = retryPosition.current;
      player.currentTime = retryPosition.current;
      retryPosition.current = 0;
      hasResumed.current = true;
      return;
    }
    if (hasResumed.current || resumeTarget.current <= 0) return;
    hasResumed.current = true;
    player.currentTime = resumeTarget.current;
    setResumedFrom(resumeTarget.current);
  }, [status, isLive, player]);

  useEffect(() => {
    if (resumedFrom == null) return;
    const timer = setTimeout(() => setResumedFrom(null), 5_000);
    return () => clearTimeout(timer);
  }, [resumedFrom]);

  // The native player can be released before effect cleanup runs. Keep a
  // snapshot from the last playback tick so Back never reads a disposed player.
  const total = player.duration || route.params.durationSeconds || 0;
  const lastPosition = useRef({ position: currentTime, duration: total });
  const lastSaved = useRef(0);
  useEffect(() => {
    if (isLive || tokenId === undefined || !Number.isFinite(currentTime) || status !== 'readyToPlay' || retryPosition.current > 0) return;
    // The first ready notification can still carry zero from before the seek.
    if (awaitingSeek.current > 0 && currentTime < awaitingSeek.current - 2) return;
    if (currentTime <= 0 && (!hasPosition.current || player.currentTime > 0)) return;
    awaitingSeek.current = 0;
    hasPosition.current = true;
    lastPosition.current = { position: currentTime, duration: total };
    // Save every five seconds and after a backwards seek.
    if (currentTime - lastSaved.current < 5 && currentTime >= lastSaved.current) return;
    lastSaved.current = currentTime;
    saveResumePoint({ id: tokenId, params: route.params, ...lastPosition.current });
  }, [currentTime, total, isLive, tokenId, route.params, sourceIndex, player, status]);

  useEffect(() => {
    return () => {
      if (isLive || tokenId === undefined || !hasPosition.current) return;
      saveResumePoint({ id: tokenId, params: route.params, ...lastPosition.current });
    };
  }, [isLive, tokenId, route.params]);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (!song && !sideOpen && !tipping) hideTimer.current = setTimeout(() => setControlsVisible(false), CONTROLS_TIMEOUT_MS);
  }, [song, sideOpen, tipping]);

  useEffect(() => {
    showControls();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [showControls]);

  // Advance through the candidate list before declaring failure. `error` fires
  // for a dead host as readily as for a genuinely broken stream, and the two
  // are indistinguishable from here.
  //
  // A stalled playlist may never error. Only time the first load of each
  // source. Give the last video or live as much time as the viewer wants.
  const started = useRef<VideoPlayer | null>(null);
  const failed = useRef<VideoPlayer | null>(null);
  useEffect(() => {
    if (status === 'readyToPlay') {
      started.current = player;
      return;
    }
    const hasNext = sourceIndex + 1 < sources.length && !!retry;
    const advance = () => {
      if (failed.current === player) return;
      failed.current = player;
      if (hasNext && retry) {
        if (!isLive && started.current === player) {
          const at = awaitingSeek.current || player.currentTime || lastPosition.current.position;
          if (Number.isFinite(at) && at > 0) retryPosition.current = at;
        }
        retry();
      } else {
        setExhausted(true);
        if (channelId) void reportBrokenChannel(channelId);
      }
    };
    if (status === 'error') return advance();
    if (status !== 'loading' || started.current === player || (!hasNext && kind !== 'channel')) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const arm = () => {
      if (!navigation.isFocused() || AppState.currentState === 'background' || AppState.currentState === 'inactive') {
        stop();
        return;
      }
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        if (navigation.isFocused() && player.status === 'loading') advance();
      }, STALL_MS);
    };
    arm();
    const state = AppState.addEventListener('change', arm);
    const focus = navigation.addListener('focus', arm);
    const blur = navigation.addListener('blur', stop);
    return () => { stop(); state.remove(); focus(); blur(); };
  }, [status, player, kind, isLive, navigation, sourceIndex, sources.length, channelId, retry]);

  // In a row of channels or stations, a dead one moves on to the next by
  // itself after the message has been read, like flicking past static.
  useEffect(() => {
    if (!exhausted || !skipDeadChannel) return;
    const timer = setTimeout(() => { if (navigation.isFocused()) stepPlayback(1); }, SKIP_DEAD_MS);
    return () => clearTimeout(timer);
  }, [navigation, exhausted, skipDeadChannel, stepPlayback]);

  const togglePlay = useCallback(() => {
    if (player.playing) player.pause();
    else player.play();
    showControls();
  }, [player, showControls]);

  const seekBy = useCallback(
    (delta: number) => {
      if (kind === 'channel') return;
      const step = kind === 'live' ? liveStep(delta, player.currentTime, behind) : delta;
      if (step) {
        player.seekBy(step);
        awaitingSeek.current = 0;
      }
      showControls();
    },
    [behind, kind, player, showControls],
  );

  const goLive = useCallback(() => {
    if (behind > 0) player.seekBy(behind);
    player.play();
    showControls();
  }, [behind, player, showControls]);

  /**
   * Remote keys that are not focus movement. Focus movement is deliberately
   * left to the focus engine — a hand-rolled D-pad handler fights it and loses,
   * and the symptom is a focus ring that skips buttons.
   */
  useTVEventHandler(
    useCallback(
      (evt: { eventType: string }) => {
        if (!navigation.isFocused() || exhausted || tipping || sideOpen) return;
        switch (evt.eventType) {
          case 'playPause':
            togglePlay();
            break;
          case 'play':
          case 'pause':
            if (player.playing !== (evt.eventType === 'play')) togglePlay();
            break;
          case 'rewind':
          case 'fastForward':
            seekBy(evt.eventType === 'rewind' ? -SEEK_STEP_SECONDS : SEEK_STEP_SECONDS);
            break;
          case 'up':
          case 'down':
            // With the chrome away, up/down steps through the queue; with it showing,
            // they move between the buttons as usual.
            if (!controlsVisible && stepPlayback(evt.eventType === 'down' ? 1 : -1)) break;
            showControls();
            break;
          case 'left':
          case 'right':
          case 'select':
            // Any input wakes the chrome. This is the whole reason the bar can
            // be hidden by default and still feel reachable.
            showControls();
            break;
          default:
            break;
        }
      },
      [navigation, exhausted, tipping, sideOpen, controlsVisible, stepPlayback, showControls, togglePlay, seekBy, player],
    ),
  );

  // The remote's Back button arrives as Android hardware back.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () =>
      handlePlayerBack(navigation, { exhausted, commentsOpen: sideOpen && !tipping, tipping }, () => {
        setCommentsOpen(false);
        setWatchersOpen(false);
        showControls();
      }),
    );
    return () => sub.remove();
  }, [exhausted, sideOpen, tipping, navigation, showControls]);

  const progress = useMemo(() => {
    if (isLive || !total) return 0;
    return Math.min(1, Math.max(0, currentTime / total));
  }, [currentTime, isLive, total]);

  if (exhausted) {
    return (
      <View style={styles.errorWrapper}>
        <ErrorState
          title={t('This stream would not play')}
          detail={
            skipDeadChannel
              ? t('{title} is offline right now. Moving to the next one…', { title })
              : channelId
              ? t('{title} is offline or has moved. It has been reported so the channel list can be updated.', { title })
              : `${t('{title} could not be loaded.', { title })} ${error?.message ?? ''}`.trim()
          }
          onRetry={() => leavePlayer(navigation)}
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {!song && (
        <LiveVideo
          player={player}
          streamId={kind === 'live' ? streamId : undefined}
          right={sideOpen ? SIDE_INSET : 0}
        />
      )}

      {song && (
        <AudioPostDeck
          title={title}
          subtitle={subtitle}
          cover={poster}
          seed={String(tokenId ?? title)}
          time={currentTime}
          progress={progress}
          seconds={total}
          right={commentsOpen ? SIDE_INSET : OVERSCAN.x}
          controlsHeight={songControlsHeight}
          lyrics={showLyrics ? lyrics : undefined}
          resume={controlsVisible && resumedFrom !== null
            ? t('Resumed from {time}', { time: fmtDuration(resumedFrom) }) : undefined}
        />
      )}
      {audioOnly && !song && (
        <View style={styles.audioArt} pointerEvents="none">
          {poster ? (
            <Image source={{ uri: poster }} style={styles.audioCover} contentFit="cover" />
          ) : (
            <View style={[styles.audioCover, styles.audioCoverEmpty]}>
              <Ionicons name="mic" size={s(72)} color={colors.neutrals[300]} />
            </View>
          )}
        </View>
      )}

      {status === 'loading' && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <Txt variant="body" color={colors.neutrals[300]}>{t('Loading')}{' '}{title}…
          </Txt>
        </View>
      )}

      {/* Over the picture, not instead of it: the film keeps playing while the
          comments are read, which is the point of a side channel. */}
      {tokenId !== undefined && (
        <CommentsPanel
          tokenId={tokenId}
          visible={commentsOpen && !tipping}
          onReport={(id) => setReporting({ kind: 'comment', id })}
        >
          {replayRoom && (
            <LiveChatOverlay
              room={replayRoom}
              visible={commentsOpen}
              replayStartedAt={replayStartedAt}
              positionSeconds={currentTime}
            />
          )}
        </CommentsPanel>
      )}

      {watchersOpen && !tipping && <WatchersPanel audience={audience.data} failed={audience.isError} />}

      {kind === 'live' && !!streamId && !tipping && (
        <LiveCheers streamId={streamId} hearts={!sideOpen} raised={controlsVisible} />
      )}

      {liveRoom && (
        <LiveChatOverlay
          room={liveRoom}
          streamId={streamId}
          visible={chatOn && !sideOpen && !tipping}
          raised={controlsVisible}
        />
      )}

      {/* With the chrome hidden nothing on screen can hold focus, and some
          remotes then deliver OK nowhere. This invisible full-screen target
          holds focus instead, so OK (or a tap) always brings the bar back. */}
      {!controlsVisible && !sideOpen && !tipping && (
        <Focusable
          onPress={showControls}
          autoFocus
          ring={false}
          scaleOnFocus={false}
          borderRadius={0}
          style={StyleSheet.absoluteFill}
        >
          <View style={styles.wake} />
        </Focusable>
      )}

      {controlsVisible && !tipping && (
        <>
          {!song && <LinearGradient
            colors={['rgba(1,3,5,0.85)', 'transparent']}
            style={[styles.topScrim, sideOpen && { right: SIDE_INSET }]}
            pointerEvents="none"
          />}
          {!song && <LinearGradient
            colors={['transparent', 'rgba(1,3,5,0.92)']}
            style={[styles.bottomScrim, sideOpen && { right: SIDE_INSET }]}
            pointerEvents="none"
          />}

          {!song && <View style={[styles.topBar, sideOpen && { right: SIDE_INSET }]} pointerEvents="none">
            {(isLive || hasQueue) && (
              <View style={styles.badgeRow}>
                {isLive && <Badge label={kind === 'channel' ? t('Live TV') : t('Live')} tone="live" />}
                {!!watching && (
                  <Txt variant="meta" color={colors.neutrals[300]}>{t('{n} watching', { n: formatCount(watching) })}</Txt>
                )}
                {isBehind && (
                  <Txt variant="meta" color={colors.neutrals[300]}>{t('{time} behind live', { time: fmtDuration(behind) })}</Txt>
                )}
                {lives.length > 1 && (
                  <Txt variant="meta" color={colors.neutrals[300]}>{t('Up / Down for the next live · {n} on now', { n: formatCount(lives.length) })}</Txt>
                )}
                {hasQueue && (
                  <Txt variant="meta" color={colors.neutrals[300]}>{t('{i} of {n} · Up / Down to change', { i: formatCount(queueIndex + 1), n: formatCount(queue!.length) })}</Txt>
                )}
              </View>
            )}
            <Txt variant="title" numberOfLines={1}>
              {shownTitle}
            </Txt>
            {!!subtitle && (
              <Txt variant="body" color={colors.neutrals[300]} numberOfLines={1}>
                {subtitle}
              </Txt>
            )}
            {/* Said out loud, because a video that starts twenty minutes in
                with no explanation reads as the app having lost its place. */}
            {resumedFrom !== null && (
              <Txt variant="meta" color={colors.neutrals[300]}>{t('Resumed from {time}', { time: fmtDuration(resumedFrom) })}
              </Txt>
            )}
          </View>}

          <View
            style={[styles.bottomBar, song && { bottom: OVERSCAN.y }, sideOpen && { right: SIDE_INSET }]}
            onLayout={song ? e => setSongControlsHeight(e.nativeEvent.layout.height) : undefined}
          >
            {!isLive && !song && (
              <View style={styles.progressRow}>
                <Txt variant="meta" color={colors.neutrals[300]}>
                  {fmtDuration(currentTime)}
                </Txt>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${progress * 100}%` }]} />
                </View>
                <Txt variant="meta" color={colors.neutrals[300]}>
                  {fmtDuration(total)}
                </Txt>
              </View>
            )}

            <View style={[styles.buttons, song && styles.songButtons]}>
              {kind !== 'channel' && (
                <ControlButton
                  icon="play-back"
                  label={t('Rewind {n} seconds', { n: SEEK_STEP_SECONDS })}
                  onPress={() => seekBy(-SEEK_STEP_SECONDS)}
                />
              )}
              {hasQueue && (
                <ControlButton
                  icon="play-skip-back"
                  label={kind === 'video' ? t('Previous') : audioOnly ? t('Previous station') : t('Previous channel')}
                  onPress={() => stepPlayback(-1)}
                />
              )}
              <ControlButton
                icon={isPlaying ? 'pause' : 'play'}
                label={isPlaying ? t('Pause') : t('Play')}
                onPress={togglePlay}
                autoFocus
              />
              {hasQueue && (
                <ControlButton
                  icon="play-skip-forward"
                  label={kind === 'video' ? t('Next') : audioOnly ? t('Next station') : t('Next channel')}
                  onPress={() => stepPlayback(1)}
                />
              )}
              {kind !== 'channel' && (
                <ControlButton
                  icon="play-forward"
                  label={t('Fast forward {n} seconds', { n: SEEK_STEP_SECONDS })}
                  onPress={() => seekBy(SEEK_STEP_SECONDS)}
                />
              )}
              {kind === 'live' && (
                <ControlButton icon="radio-outline" label={t('Go to live')} onPress={goLive} />
              )}
              {song && !!lyrics?.length && (
                <ControlButton
                  icon={showLyrics ? 'mic' : 'mic-outline'}
                  label={showLyrics ? t('Hide lyrics') : t('Lyrics')}
                  onPress={() => { setShowLyrics(value => !value); showControls(); }}
                />
              )}
              {minimize && (
                <ControlButton
                  icon="contract-outline"
                  label={t('Minimize')}
                  onPress={() => {
                    minimize({ ...route.params, isLiked: liked, isSaved: saved });
                    leavePlayer(navigation);
                  }}
                />
              )}
              {/* Engagement is offered only when there is something to engage
                  with (a tokenId — IPTV has none) and someone to attribute it
                  to. Showing a Like button to a signed-out viewer is an
                  invitation to a sign-in wall, which on a remote is a punishment. */}
              {isSignedIn && tokenId !== undefined && (
                <>
                  <ControlButton
                    icon={liked ? 'heart' : 'heart-outline'}
                    label={liked ? t('Liked') : t('Like')}
                    onPress={onLike}
                    busy={likePending}
                  />
                  <ControlButton
                    icon={saved ? 'bookmark' : 'bookmark-outline'}
                    label={saved ? t('Saved') : t('Save')}
                    onPress={onSave}
                    busy={savePending}
                  />
                  {/* Only when there is somebody to pay. A Tip button that
                      opens a sheet and then discovers it has no recipient is
                      worse than no button. */}
                  {TIPS_ENABLED && !!creatorAddress && (
                    <ControlButton
                      icon="diamond-outline"
                      label={t('Tip')}
                      onPress={() => {
                        // Pin the chrome open — the sheet is what the user is
                        // looking at now, and having it vanish under the
                        // four-second auto-hide would be baffling.
                        if (hideTimer.current) clearTimeout(hideTimer.current);
                        setTipping(true);
                      }}
                    />
                  )}
                </>
              )}

              {liveRoom && (
                <ControlButton
                  icon={chatOn ? 'chatbox-ellipses' : 'chatbox-ellipses-outline'}
                  label={chatOn ? t('Hide chat') : t('Show chat')}
                  onPress={() => {
                    setChatOn((v) => !v);
                    showControls();
                  }}
                />
              )}

              {kind === 'live' && !!streamId && (
                <ControlButton
                  icon={watchersOpen ? 'people' : 'people-outline'}
                  label={t('Who is watching')}
                  onPress={() => {
                    setWatchersOpen((v) => !v);
                    setCommentsOpen(false);
                    showControls();
                  }}
                />
              )}

              {/* Reading the room. Offered signed out too — the comments are
                  public, and a television is mostly a signed-out device. */}
              {tokenId !== undefined && (
                <ControlButton
                  icon={commentsOpen ? 'chatbubble' : 'chatbubble-outline'}
                  label={t('Comments')}
                  onPress={() => {
                    setCommentsOpen((v) => !v);
                    setWatchersOpen(false);
                    showControls();
                  }}
                />
              )}

              {!!creatorAddress && (
                <ControlButton
                  icon="person-outline"
                  label={creatorName ? t('More from {name}', { name: creatorName }) : t('Creator')}
                  onPress={() =>
                    openCreator(navigation, {
                      address: creatorAddress,
                      name: creatorName,
                    })
                  }
                />
              )}

              {/* Offered signed out too: the sheet says how to report from there. */}
              {tokenId !== undefined && (
                <ControlButton
                  icon="flag-outline"
                  label={t('Report')}
                  onPress={() => {
                    if (hideTimer.current) clearTimeout(hideTimer.current);
                    setReporting({ kind: 'content', id: tokenId });
                  }}
                />
              )}

              <ControlButton icon="arrow-back-outline" label={t('Back')} onPress={() => leavePlayer(navigation)} />
            </View>
          </View>
        </>
      )}

      {isSignedIn && tokenId !== undefined && !!creatorAddress && <PhoneTips tokenId={tokenId} />}

      {!!reporting && (
        <ReportSheet
          target={reporting}
          isSignedIn={isSignedIn}
          onClose={() => {
            setReporting(null);
            showControls();
          }}
        />
      )}

      {tipOpen && tokenId !== undefined && !!creatorAddress && (
        <TipSheet
          tokenId={tokenId}
          recipient={creatorAddress}
          recipientName={creatorName}
          postTitle={title}
          onClose={() => {
            setTipping(false);
            showControls();
          }}
        />
      )}
    </View>
  );
}

function ControlButton({
  icon,
  label,
  onPress,
  autoFocus,
  busy,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  autoFocus?: boolean;
  /** In flight. Dimmed but still focusable — a control that loses focus
   *  mid-press throws the ring somewhere else and the user loses their place. */
  busy?: boolean;
}) {
  const focus = useFocusColors();
  return (
    <Focusable
      accessibilityLabel={label}
      onPress={onPress}
      autoFocus={autoFocus}
      scaleOnFocus={false}
      ring={false}
      borderRadius={radius.button}
    >
      {(focused) => (
        <View
          style={[
            styles.control,
            focused && { backgroundColor: focus.fill, borderColor: focus.fill },
            busy && styles.controlBusy,
          ]}
        >
          <Ionicons name={icon} size={s(21)} color={focused ? focus.onFill : colors.foreground} />
        </View>
      )}
    </Focusable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  errorWrapper: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: s(170),
  },
  bottomScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: s(230),
  },
  topBar: {
    position: 'absolute',
    top: OVERSCAN.y + spacing.md,
    left: OVERSCAN.x,
    right: OVERSCAN.x,
    gap: spacing.xs,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  audioArt: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000',
  },
  audioCover: {
    width: s(300),
    height: s(300),
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  audioCoverEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.neutrals[800],
  },
  bottomBar: {
    position: 'absolute',
    bottom: OVERSCAN.y + spacing.md,
    left: OVERSCAN.x,
    right: OVERSCAN.x,
    gap: spacing.lg,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  track: {
    flex: 1,
    height: s(5),
    borderRadius: s(3),
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: colors.foreground,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  songButtons: {
    justifyContent: 'center',
    columnGap: spacing.md,
  },
  wake: {
    flex: 1,
  },
  control: {
    width: s(52),
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.control,
    borderWidth: s(2),
    borderColor: colors.border,
  },
  controlBusy: {
    opacity: 0.55,
  },
});
