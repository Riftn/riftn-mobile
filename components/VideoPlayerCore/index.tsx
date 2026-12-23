import { usePlaybackWait } from '../../hooks/usePlaybackWait';
import { usePersistentVideoPlayer } from '../../hooks/usePersistentVideoPlayer';
import { usePlaybackRecovery } from '../../hooks/usePlaybackRecovery';
import { PersistentVideoView } from '../common/PersistentVideoView';
import { isPictureInPicturePlayer, canStartVideo } from '../../libs/pictureInPicture';
import React, {
  useRef,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import {
  View,
  ActivityIndicator,
  Pressable,
  Text,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  Platform,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  withDelay,
  runOnJS,
  Easing,
} from 'react-native-reanimated';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import { VideoView, useVideoPlayer, VideoPlayer } from 'expo-video';
import { FULLSCREEN_BUFFER_OPTIONS, LIVE_BUFFER_OPTIONS } from "../../libs/videoBuffering";
import { useSharedLivePlayer } from '../../libs/sharedLivePlayer';
import { liveFirstPicture } from '../../libs/liveStartClock';
import { liveMiniOwnsPlayer } from '../../libs/live-mini';
import type { LiveControl } from '../../libs/liveTimeshift';
import { useCallInProgress, visualActivity } from '../../libs/visualActivity';
import { getPlaybackRateFor, nextPlaybackRate, setPlaybackRate as persistPlaybackRate } from '../../libs/video-preferences';
import { useAppPrefs } from '../../hooks/useAppPrefs';
import { useVideoSegments, segmentAt } from '../../hooks/useVideoSegments';
import { registerVideoClock } from '../../libs/video-clock';
import { useTranslation } from 'react-i18next';
import { toastInfo } from '../../libs';
import Ionicons from '@expo/vector-icons/Ionicons';
import TopControls from './TopControls';
import PictureInPictureButton from '../common/PictureInPictureButton';
import CenterControls from './CenterControls';
import { ButtonLoader } from '../DeHubLoader';
import LiveBufferRing from '../LiveViewer/LiveBufferRing';
import FirstFramePoster from './FirstFramePoster';
import ProgressBar from './ProgressBar';
import SeekOverlay from './SeekOverlay';
import CaptionOverlay from './CaptionOverlay';
import DubVolumeSheet from './DubVolumeSheet';
import WhenOpened from '../ui/WhenOpened';
import { applyVideoVolume } from '../../libs/dub-mix';
import { getVolume, setVolume, useMediaVolume, getIsLooping, setIsLooping as persistLooping, useMediaLooping } from '../../libs/video-preferences';
import {
  PLAYER_CONSTANTS,
  SeekDirection,
} from './utils';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { requestAudioFocus, releaseAudioFocus } from '../../libs/audioFocus';
import { requestFeedVideoFocus, releaseFeedVideoFocus } from '../../libs/feedVideoFocus';
import { stopActivePreview } from '../../libs/previewRegistry';
import { createLogger } from '../../libs/logger';
import { getCachedMuted, setMutedState } from '../../libs/videoMutedState';
import { useVolumeUpUnmute } from '../../libs/volumeKeyUnmute';
import { trackPlayerWatchTime } from '../../libs/watch-time';
import { cdnMediaUrl, isMediaCdnUrl, probeMediaCdn, useMediaCdnReachable } from '../../libs/cdnImage';

/** The speed button's steps; 3x and 4x follow where the device can play them. */
const SPEED_LADDER = [1, 1.5, 2] as const;

const logger = createLogger('VideoPlayerCore');

interface VideoPlayerCoreProps {
  sourceUrl: string | null;
  autoplay?: boolean;
  loop?: boolean;
  initialMuted?: boolean;
  /**
   * Controlled mute. When set, the surface around the player owns the sound
   * and its button, and the player neither reads nor writes the feed's
   * shared mute cache. Without it the player starts from that cache — which
   * is what made a deliberately opened live stream come up silent after the
   * user had muted a feed card, with no button on the page to undo it.
   */
  muted?: boolean;
  liveMode?: boolean;
  suppressLoadingFeedback?: boolean;
  /** Shown over the empty player until the video's first frame. */
  poster?: string | null;
  hideControls?: boolean;
  externalControlsVisible?: boolean;
  togglePlayRef?: React.Ref<() => void>;
  /** Suppress the built-in top controls row when an external header already provides close/mute. */
  hideTopControls?: boolean;
  /** Use the full parent surface for live viewing, including portrait video. */
  fillContainer?: boolean;
  pictureFit?: "cover" | "contain";
  /**
   * Fires once the source reports its picture size. The live viewer uses it
   * to decide whether "fullscreen" should also turn the phone sideways.
   */
  onVideoSize?: (size: { width: number; height: number }) => void;
  /** Numeric post id. Drives the subtitle overlay; without it there are none. */
  tokenId?: number | string | null;
  title?: string;
  /** Creator address — a rate pinned to this channel starts the video there. */
  creator?: string | null;
  onReady?: (durationMs: number) => void;
  onPlayStateChange?: (playing: boolean) => void;
  onProgress?: (positionMs: number, durationMs: number) => void;
  /**
   * Handed the player's seek function once a duration is known, and null
   * when there is nothing seekable. Lets a surface that draws its own
   * timeline — the live viewer's scrub line — move playback without
   * reaching for the expo-video player itself.
   */
  seekRef?: React.MutableRefObject<((ratio: number) => void) | null>;
  /**
   * A live's pause, play and move-back, for the live viewer's own LIVE tag
   * and timeline. Null while nothing is loaded.
   */
  liveControlRef?: React.MutableRefObject<LiveControl | null>;
  /**
   * Where a live should open: paused, and how far behind the edge (seconds
   * at `at`, plus the wait since when paused). Read once, when it loads.
   */
  liveStart?: { paused: boolean; behind: number; at: number } | null;
  /** The source failed to load and is being retried (or gave up). */
  onPlaybackTrouble?: () => void;
  onClose?: () => void;
  onError?: (error: Error) => void;
}

const VideoPlayerCore: React.FC<VideoPlayerCoreProps> = ({
  sourceUrl: requestedSourceUrl,
  autoplay = true,
  loop,
  initialMuted = false,
  muted,
  liveMode = false,
  suppressLoadingFeedback = false,
  poster,
  hideControls = false,
  externalControlsVisible,
  togglePlayRef,
  hideTopControls = false,
  fillContainer = false,
  pictureFit = "contain",
  onVideoSize,
  tokenId,
  title,
  creator,
  onReady,
  onPlayStateChange,
  onProgress,
  seekRef,
  liveControlRef,
  liveStart,
  onPlaybackTrouble,
  onClose,
  onError,
}) => {
  // While the Spaces CDN host is out of reach, files play from the bucket's
  // direct address (see cdnMediaUrl); the player follows when that changes.
  useMediaCdnReachable();
  const sourceUrl = cdnMediaUrl(requestedSourceUrl) ?? null;
  const liveStartRef = useRef(liveMode ? liveStart ?? null : null);
  /** Opened from a pause or a rewind: stand that far back from live, once. */
  const applyLiveStartRef = useRef<() => void>(() => {});
  const applyLiveStart = useCallback(() => applyLiveStartRef.current(), []);
  const { t } = useTranslation();
  // Refs
  const viewRef = useRef<VideoView | null>(null);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | null }>({
    time: 0,
    side: null,
  });
  const isMountedRef = useRef(true);
  const isInPiPRef = useRef(false);

  // State
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(autoplay);
  const [playRequested, setPlayRequested] = useState(autoplay);
  const liveWasPaused = useRef(false);
  const [isMuted, setIsMuted] = useState(() => muted ?? getCachedMuted());
  const [showControls, setShowControls] = useState(!autoplay);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [bufferedPosition, setBufferedPosition] = useState(0);
  const [isBuffering, setIsBuffering] = useState(false);
  const [firstFrameSource, setFirstFrameSource] = useState<string | null>(null);
  const [soundOnlySource, setSoundOnlySource] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  // The picture's shape, so subtitles sit on a letterboxed picture's lower
  // part rather than wherever the box ends.
  const [videoRatio, setVideoRatio] = useState<number | null>(null);
  const [progressBarWidth, setProgressBarWidth] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const savedLooping = useMediaLooping();
  const isLooping = !liveMode && (loop ?? savedLooping);
  const [playbackRate, setPlaybackRate] = useState(() => (liveMode ? 1 : getPlaybackRateFor(creator)));
  const [isInPiP, setIsInPiP] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);

  const volume = useMediaVolume();
  const [dubAvailable, setDubAvailable] = useState(false);
  const [dubVolumeOpen, setDubVolumeOpen] = useState(false);

  // Seek feedback animation
  const [seekFeedback, setSeekFeedback] = useState<{
    label: string;
    direction: SeekDirection;
  } | null>(null);
  const seekOpacity = useSharedValue(0);

  // Callback to clear seek feedback (called from worklet)
  const clearSeekFeedback = useCallback(() => {
    if (isMountedRef.current) {
      setSeekFeedback(null);
    }
  }, []);

  // Show seek feedback overlay with animation
  const showSeekFeedback = useCallback(
    (label: string, direction: SeekDirection) => {
      if (!isMountedRef.current) return;

      setSeekFeedback({ label, direction });
      
      seekOpacity.value = withSequence(
        withTiming(1, {
          duration: PLAYER_CONSTANTS.SEEK_FADE_IN_DURATION,
          easing: Easing.out(Easing.ease),
        }),
        withDelay(
          PLAYER_CONSTANTS.SEEK_VISIBLE_DURATION,
          withTiming(0, {
            duration: PLAYER_CONSTANTS.SEEK_FADE_OUT_DURATION,
            easing: Easing.in(Easing.ease),
          })
        )
      );

      // Clear feedback after animation completes
      setTimeout(() => {
        clearSeekFeedback();
      }, PLAYER_CONSTANTS.SEEK_FADE_IN_DURATION + PLAYER_CONSTANTS.SEEK_VISIBLE_DURATION + PLAYER_CONSTANTS.SEEK_FADE_OUT_DURATION);
    },
    [seekOpacity, clearSeekFeedback]
  );

  // Timer management for hiding controls
  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) {
        setShowControls(false);
      }
    }, PLAYER_CONSTANTS.HIDE_CONTROLS_DELAY);
  }, [clearHideTimer]);

  const showAndScheduleHide = useCallback(() => {
    setShowControls(true);
    scheduleHide();
  }, [scheduleHide]);

  // Create VideoPlayer instance
  // A live stream shares its player with the feed card that was showing it
  // (libs/sharedLivePlayer): the viewer takes over the running picture
  // instead of reconnecting from a spinner. The own player then idles with no
  // source, which allocates nothing worth mentioning.
  const sharedLivePlayer = useSharedLivePlayer(liveMode ? sourceUrl : null, undefined, liveMode && suppressLoadingFeedback);
  const ownPlayer: VideoPlayer = usePersistentVideoPlayer(sharedLivePlayer ? null : sourceUrl ?? null, (p) => {
    p.loop = !liveMode && (loop ?? getIsLooping());
    if (!liveMode) applyVideoVolume(p, getVolume());
    p.muted = muted ?? getCachedMuted();
    p.timeUpdateEventInterval = PLAYER_CONSTANTS.TIME_UPDATE_INTERVAL;
    // A rate pinned to this creator applies from the first frame. Live has no
    // meaningful rate, so liveMode never carries one through.
    if (!liveMode) p.playbackRate = getPlaybackRateFor(creator);
    // This player only ever mounts on a surface the user navigated to on
    // purpose — the live-stream viewer — never on a feed card. Backgrounding
    // it should move the sound to the lock screen, not end it.
    p.staysActiveInBackground = true;
    // No Now Playing flag here: the lock-screen controls come from
    // libs/backgroundVideoAudio once this plays with sound. On iPhone a muted
    // player carrying the flag keeps the whole session from mixing, which
    // stopped other apps' music.
    p.bufferOptions = liveMode ? LIVE_BUFFER_OPTIONS : FULLSCREEN_BUFFER_OPTIONS;
  });
  const player = sharedLivePlayer ?? ownPlayer;
  applyLiveStartRef.current = () => {
    const start = liveStartRef.current;
    if (!start) return;
    liveStartRef.current = null;
    try {
      const behind = start.behind + (start.paused ? (Date.now() - start.at) / 1000 : 0);
      const now = player.currentOffsetFromLive;
      const back = behind - (typeof now === 'number' && Number.isFinite(now) ? now : 0);
      if (back > 1) player.seekBy(-back);
    } catch {}
  };
  const playerForClockRef = useRef(player);
  playerForClockRef.current = player;
  useEffect(
    () => (liveMode ? () => {} : registerVideoClock(tokenId, () => playerForClockRef.current?.currentTime ?? 0)),
    [tokenId, liveMode],
  );
  useEffect(() => { player.loop = isLooping; }, [player, isLooping]);
  // Watch time for the creator's stats.
  useEffect(() => trackPlayerWatchTime(player, liveMode ? null : tokenId), [player, liveMode, tokenId]);
  const { recovery, phase: playbackPhase } = usePlaybackRecovery(player, sourceUrl, {
    component: 'VideoPlayerCore', postId: tokenId,
    live: liveMode,
    livePaused: liveMode && suppressLoadingFeedback,
    allowed: () => (navigation.isFocused() || isPictureInPicturePlayer(player)) && !visualActivity.isCallBusy() && canStartVideo(player),
  });
  // A live reloading after a dropout keeps its last frame with a spinner on it.
  const showBuffering = isBuffering || playbackPhase === 'retrying' ||
    (!liveMode && playbackPhase === 'loading');
  // An audio-only HLS channel never produces a first video frame. Give
  // adaptive streams time to select a rendition before labelling the audio.
  const checkLiveAudio = liveMode && !!sourceUrl && isPlaying && playRequested &&
    !suppressLoadingFeedback && !showBuffering && playbackPhase !== 'failed' && firstFrameSource !== sourceUrl;
  const soundOnly = checkLiveAudio && soundOnlySource === sourceUrl;
  useEffect(() => {
    if (!checkLiveAudio) return;
    const timer = setTimeout(() => {
      try {
        if (player.playing && !player.videoTrack && player.availableVideoTracks.length === 0 &&
            (player.audioTrack || player.availableAudioTracks.length > 0)) {
          setSoundOnlySource(sourceUrl);
        }
      } catch {
        // The shared player can be released during a swipe.
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [checkLiveAudio, isReady, player, sourceUrl]);
  const waitingForPlayback = usePlaybackWait(
    !suppressLoadingFeedback && playRequested && playbackPhase !== 'failed' &&
      ((liveMode && !soundOnly && firstFrameSource !== sourceUrl) || showBuffering),
    sourceUrl, firstFrameSource === sourceUrl ? player : undefined,
  );
  const hasError = playbackPhase === 'failed';
  // A failing CDN file asks whether the CDN host answers at all; if not, every
  // player moves to the direct address (sourceUrl above) instead of failing.
  useEffect(() => {
    if ((playbackPhase === 'retrying' || playbackPhase === 'failed') && isMediaCdnUrl(sourceUrl)) void probeMediaCdn();
  }, [playbackPhase, sourceUrl]);
  useEffect(() => {
    if (hasError) { setIsBuffering(false); onError?.(new Error('Playback unavailable')); }
  }, [hasError, onError]);
  // Belt and braces: should a live ever land on failed, start it again.
  useEffect(() => {
    if (!hasError || !liveMode) return;
    const timer = setTimeout(() => { setPlayRequested(true); recovery.start(); }, 3000);
    return () => clearTimeout(timer);
  }, [hasError, liveMode, recovery]);
  const troubleRef = useRef(onPlaybackTrouble);
  troubleRef.current = onPlaybackTrouble;
  useEffect(() => {
    if (playbackPhase === 'retrying' || playbackPhase === 'failed') troubleRef.current?.();
  }, [playbackPhase]);
  useEffect(() => {
    if (!liveMode) { try { applyVideoVolume(player, volume); } catch {} }
  }, [player, volume, liveMode]);

  // The shared player was set up as a silent feed preview; give it this
  // screen's sound and background behaviour. A picture already on screen
  // needs no loader over it.
  useEffect(() => {
    if (!sharedLivePlayer) return;
    try {
      sharedLivePlayer.muted = muted ?? getCachedMuted();
      sharedLivePlayer.timeUpdateEventInterval = PLAYER_CONSTANTS.TIME_UPDATE_INTERVAL;
      sharedLivePlayer.staysActiveInBackground = true;
      if (sharedLivePlayer.playing && sharedLivePlayer.videoTrack && sourceUrl) setFirstFrameSource(sourceUrl);
    } catch {}
    // `muted` changes are applied by the mute handlers below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedLivePlayer]);

  // Start live HLS after the player has been configured and attached, as the
  // feed preview does. Live timelines must not enter the file-repeat path.
  // A live opened from a pause (autoplay off) on a player that is already
  // loaded gets no readyToPlay: stand it at its spot now.
  useEffect(() => {
    if (liveStartRef.current && player.status === 'readyToPlay') applyLiveStart();
  }, [player, applyLiveStart]);
  useEffect(() => {
    if (autoplay && sourceUrl && !visualActivity.isCallBusy() && canStartVideo(player)) {
      recovery.start();
    }
  }, [player, autoplay, sourceUrl, recovery]);

  // Room pauses suspend recovery without changing the viewer's choice.
  useEffect(() => {
    const paused = liveMode && suppressLoadingFeedback;
    const resumed = liveWasPaused.current && !paused;
    liveWasPaused.current = paused;
    if (paused) recovery.stop();
    else if (liveMode && resumed && playRequested && sourceUrl) recovery.start();
  }, [liveMode, suppressLoadingFeedback, playRequested, sourceUrl, recovery]);

  const stopPlayback = useCallback(() => {
    if (isPictureInPicturePlayer(player) && !visualActivity.isCallBusy()) return;
    setPlayRequested(false);
    recovery.stop();
    if (!liveMode || !liveMiniOwnsPlayer(sourceUrl) || visualActivity.isCallBusy()) {
      try { player.pause(); } catch {}
    }
    releaseAudioFocus(stopPlayback);
    releaseFeedVideoFocus(stopPlayback);
  }, [player, recovery, liveMode, sourceUrl]);

  useEffect(() => () => stopPlayback(), [stopPlayback]);
  const callInProgress = useCallInProgress();
  useEffect(() => { if (callInProgress) stopPlayback(); }, [callInProgress, stopPlayback]);

  useEffect(() => {
    return () => {
      // Stop expo-video's native time-update clock before the instance is
      // released; on Android release() never zeroes it (see FeedVideoPlayer).
      try {
        player.timeUpdateEventInterval = 0;
      } catch {}
    };
  }, [player]);

  // Crowdsourced sponsor reads and intros. Never on a live stream — there is
  // nothing to skip past in something that has not happened yet.
  const { skipSegments: skipSegmentsPref } = useAppPrefs();
  const skipSegmentsOn = skipSegmentsPref && !liveMode;
  const { segments: skipSegments } = useVideoSegments(
    tokenId ?? undefined,
    skipSegmentsOn && !!sourceUrl,
  );
  // Segments already jumped this session. Without it, scrubbing back into one
  // by hand would be undone by the next progress tick.
  const skippedRef = useRef<Set<string>>(new Set());
  const skipSegmentsRef = useRef(skipSegments);
  useEffect(() => {
    skipSegmentsRef.current = skipSegments;
  }, [skipSegments]);
  const skipOnRef = useRef(skipSegmentsOn);
  useEffect(() => {
    skipOnRef.current = skipSegmentsOn;
  }, [skipSegmentsOn]);

  /**
   * Read from refs: the timeUpdate listener is subscribed per player and would
   * otherwise close over the first render's empty list.
   */
  const maybeSkipSegment = useCallback(
    (seconds: number) => {
      if (!skipOnRef.current) return;
      const segment = segmentAt(skipSegmentsRef.current, seconds);
      if (!segment || skippedRef.current.has(segment.id)) return;
      skippedRef.current.add(segment.id);
      // Where they were when the jump fired, so Undo lands back at the start
      // of the sponsor read rather than at zero.
      const resumeAt = seconds;
      player.currentTime = segment.end_seconds;
      toastInfo(t(`player.segmentSkipped.${segment.category}`), {
        actionLabel: t('player.undo'),
        onActionPress: () => {
          player.currentTime = resumeAt;
        },
        duration: 4000,
      });
    },
    [player, t],
  );

  // Subscribe to player events
  useEffect(() => {
    const subscriptions = [
      player.addListener('playToEnd', () => {
        if (liveMode || player.loop) return;
        setPlayRequested(false);
        setIsBuffering(false);
        setIsPlaying(false);
        onPlayStateChange?.(false);
      }),
      player.addListener('playingChange', ({ isPlaying: playing }) => {
        if (!isMountedRef.current || (liveMode && liveMiniOwnsPlayer(sourceUrl))) return;
        if (playing && (visualActivity.isCallBusy() || !canStartVideo(player))) { stopPlayback(); return; }
        setIsPlaying(playing);
        onPlayStateChange?.(playing);
        if (playing) {
          stopActivePreview();
          requestFeedVideoFocus(stopPlayback);
          requestAudioFocus(stopPlayback);
        } else {
          releaseAudioFocus(stopPlayback);
          releaseFeedVideoFocus(stopPlayback);
        }
      }),

      player.addListener('statusChange', ({ status, error }) => {
        if (!isMountedRef.current) return;

        setIsBuffering(status === 'loading');

        if (status === 'readyToPlay') {
          setIsReady(true);
          applyLiveStart();
          if (recovery.wanted) recovery.start();
        }
      }),

      // An HLS ladder may list no tracks at load and only report a size once
      // a rendition is actually selected, so both events feed onVideoSize.
      player.addListener('videoTrackChange', ({ videoTrack }) => {
        if (!isMountedRef.current) return;
        if (liveMode && videoTrack) setSoundOnlySource(null);
        const size = videoTrack?.size;
        if (size && size.width > 0 && size.height > 0) {
          setVideoRatio(size.width / size.height);
          onVideoSize?.({ width: size.width, height: size.height });
        }
      }),

      player.addListener('sourceLoad', ({ duration: durSec, availableVideoTracks }) => {
        if (!isMountedRef.current) return;
        const size = availableVideoTracks?.[0]?.size;
        if (size && size.width > 0 && size.height > 0) {
          setVideoRatio(size.width / size.height);
          onVideoSize?.({ width: size.width, height: size.height });
        }
        const durMs = Math.max(0, Math.floor((durSec ?? 0) * 1000));
        if (durMs && durMs !== duration) {
          setDuration(durMs);
          onReady?.(durMs);
        }
      }),

      player.addListener(
        'timeUpdate',
        ({ currentTime, bufferedPosition: buf }) => {
          if (!isMountedRef.current) return;
          const curMs = Math.max(0, Math.floor((currentTime ?? 0) * 1000));
          onProgress?.(curMs, duration);
          // A live shows no time, no scrubber and no captions, so keeping the
          // playhead in state only re-rendered the whole player four times a
          // second while someone watched.
          if (liveMode) return;
          setPosition((prev) => (prev !== curMs ? curMs : prev));
          maybeSkipSegment(currentTime ?? 0);

          if (typeof buf === 'number' && buf >= 0) {
            setBufferedPosition(Math.floor(buf * 1000));
          }
        }
      ),
    ];

    return () => {
      subscriptions.forEach((sub) => sub.remove());
    };
  }, [player, onPlayStateChange, onReady, onProgress, onVideoSize, isReady, duration, onError, maybeSkipSegment, stopPlayback, recovery, liveMode, sourceUrl]);

  // Handle navigation events to stop playback when leaving screen
  // Guard with isInPiPRef — returning from PiP also triggers beforeRemove
  // which would close the screen and crash the app
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (isInPiPRef.current) {
        // The persistent view protects automatic PiP; manual PiP is hosted at the root.
        return;
      }
      recovery.stop();
      if (liveMode && liveMiniOwnsPlayer(sourceUrl)) return;
      try {
        player.pause();
        player.muted = true;
      } catch {}
    });

    return unsubscribe;
  }, [navigation, player, recovery, liveMode, sourceUrl]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('blur', () => {
      if (!isInPiPRef.current) stopPlayback();
    });
    return unsubscribe;
  }, [navigation, stopPlayback]);

  // Playback controls
  const togglePlay = useCallback(() => {
    if (visualActivity.isCallBusy()) return;
    if (player.playing) {
      setPlayRequested(false);
      recovery.stop();
      player.pause();
      clearHideTimer();
    } else {
      setPlayRequested(true);
      if (liveMode && player.status !== 'readyToPlay') setIsBuffering(true);
      recovery.start();
      scheduleHide();
    }
  }, [player, liveMode, clearHideTimer, scheduleHide, recovery]);

  React.useImperativeHandle(togglePlayRef, () => togglePlay, [togglePlay]);

  const toggleLoop = useCallback(() => {
    const nextLoop = !isLooping;
    player.loop = nextLoop;
    persistLooping(nextLoop);
  }, [isLooping, player]);

  const toggleSpeed = useCallback(() => {
    const currentSpeed = getPlaybackRateFor(creator);
    const nextSpeed = nextPlaybackRate(SPEED_LADDER, currentSpeed);
    player.playbackRate = nextSpeed;
    setPlaybackRate(nextSpeed);
    // Remembered against the creator: this channel opens at this rate next
    // time, everyone else is unaffected.
    if (!liveMode) persistPlaybackRate(nextSpeed, creator);
  }, [player, liveMode, creator]);

  const handlePiPStart = useCallback(() => {
    isInPiPRef.current = true;
    setIsInPiP(true);
  }, []);

  const handlePiPStop = useCallback(() => {
    isInPiPRef.current = false;
    setIsInPiP(false);
  }, []);

  const handlePiP = useCallback(async () => {
    try {
      if (!viewRef.current || !(viewRef.current as any).startPictureInPicture) return;
      // Exit fullscreen/landscape before entering PiP — orientation lock conflicts with PiP
      if (isLandscape) {
        setIsLandscape(false);
        await ScreenOrientation.lockAsync(
          ScreenOrientation.OrientationLock.PORTRAIT_UP
        ).catch(() => {});
      }
      if (fullscreen) {
        setFullscreen(false);
        StatusBar.setHidden(false);
      }
      await (viewRef.current as any).startPictureInPicture();
    } catch (error) {
      logger.warn('[VideoPlayerCore] PiP error:', error);
    }
  }, [fullscreen, isLandscape]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    player.muted = nextMuted;
    setIsMuted(nextMuted);
    // A controlled surface owns the feed cache decision; only the built-in
    // button writes the shared state.
    if (muted === undefined) setMutedState(nextMuted);
  }, [isMuted, player, muted]);

  // The phone's volume-up key unmutes this player if it is playing. A
  // controlled surface decides for itself (it follows the shared state).
  useVolumeUpUnmute(() => {
    if (muted !== undefined) return;
    try {
      if (!player.playing || !player.muted) return;
      player.muted = false;
      setIsMuted(false);
    } catch {}
  });

  // Controlled mute: follow the surface's state whenever it changes.
  useEffect(() => {
    if (muted === undefined) return;
    try {
      player.muted = muted;
    } catch {}
    setIsMuted(muted);
  }, [muted, player]);

  // Landscape state tracks whether the video is rotated sideways

  // Fullscreen: toggle portrait fullscreen (immersive, no status bar)
  const toggleFullscreen = useCallback(async () => {
    try {
      if (fullscreen) {
        setFullscreen(false);
        StatusBar.setHidden(false);
        // If we were landscape, also reset to portrait orientation
        if (isLandscape) {
          setIsLandscape(false);
          await ScreenOrientation.lockAsync(
            ScreenOrientation.OrientationLock.PORTRAIT_UP
          ).catch(() => {});
        }
      } else {
        setFullscreen(true);
        StatusBar.setHidden(true);
        // Stay in current orientation (portrait fullscreen)
      }
    } catch (error) {
      logger.warn('[VideoPlayerCore] Fullscreen toggle error:', error);
    }
  }, [fullscreen, isLandscape]);

  // Rotate: toggle between landscape and portrait orientation
  const handleRotateToPortrait = useCallback(async () => {
    try {
      if (isLandscape) {
        // Currently landscape → rotate back to portrait
        setIsLandscape(false);
        if (!fullscreen) {
          StatusBar.setHidden(false);
        }
        await ScreenOrientation.lockAsync(
          ScreenOrientation.OrientationLock.PORTRAIT_UP
        ).catch(() => {});
      } else {
        // Currently portrait → rotate to landscape
        setIsLandscape(true);
        setFullscreen(true);
        StatusBar.setHidden(true);
        await ScreenOrientation.lockAsync(
          ScreenOrientation.OrientationLock.LANDSCAPE
        ).catch(() => {});
      }
    } catch (error) {
      logger.warn('[VideoPlayerCore] Rotate orientation error:', error);
    }
  }, [isLandscape, fullscreen]);

  // Close handler - ensure portrait orientation and stop playback
  const handleClosePress = useCallback(() => {
    // Stop playback immediately to prevent lingering audio
    try {
      player.pause();
      player.muted = true;
    } catch {}

    // Reset all states and orientation
    setFullscreen(false);
    setIsLandscape(false);
    StatusBar.setHidden(false);
    ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP
    ).catch(() => {});

    if (onClose) {
      onClose();
    } else if (navigation.canGoBack()) {
      navigation.goBack();
    }
  }, [onClose, navigation, player]);

  // Seek functionality
  const seekToPosition = useCallback(
    (positionMs: number) => {
      if (liveMode || !duration) return;
      const clampedPosition = Math.min(Math.max(positionMs, 0), duration);
      try {
        player.currentTime = clampedPosition / 1000;
        setPosition(clampedPosition);
        onProgress?.(clampedPosition, duration);
      } catch (error) {
        logger.warn('[VideoPlayerCore] Seek error:', error);
      }
    },
    [liveMode, duration, player, onProgress]
  );

  const seekToRatio = useCallback(
    (ratio: number) => {
      if (liveMode || !duration) return;
      const clampedRatio = Math.min(Math.max(ratio, 0), 1);
      seekToPosition(clampedRatio * duration);
    },
    [liveMode, duration, seekToPosition]
  );

  // Publish the seek to whoever drew their own timeline. Null while the
  // source has no duration, which is what a genuinely live stream reports —
  // the bar then draws but refuses the drag rather than seeking to nowhere.
  useEffect(() => {
    if (!seekRef) return;
    seekRef.current = liveMode || !duration ? null : seekToRatio;
    return () => {
      seekRef.current = null;
    };
  }, [seekRef, seekToRatio, liveMode, duration]);

  // A live's own controls, for the viewer's LIVE tag and timeline.
  useEffect(() => {
    if (!liveControlRef || !liveMode) return;
    liveControlRef.current = {
      offset: () => {
        try {
          const o = player.currentOffsetFromLive;
          return typeof o === 'number' && Number.isFinite(o) ? o : null;
        } catch { return null; }
      },
      paused: () => {
        try { return !player.playing; } catch { return true; }
      },
      pause: () => {
        setPlayRequested(false);
        recovery.stop();
        try { player.pause(); } catch {}
      },
      play: () => {
        if (visualActivity.isCallBusy()) return;
        setPlayRequested(true);
        recovery.start();
      },
      seekBy: (seconds: number) => {
        try { player.seekBy(seconds); } catch {}
      },
    };
    return () => {
      liveControlRef.current = null;
    };
  }, [liveControlRef, liveMode, player, recovery]);

  const handleSeek = useCallback(
    (direction: SeekDirection) => {
      if (liveMode) return;

      const delta =
        direction === 'forward'
          ? PLAYER_CONSTANTS.SEEK_FORWARD_SECONDS
          : -PLAYER_CONSTANTS.SEEK_BACKWARD_SECONDS;

      try {
        player.seekBy(delta);
        const label =
          direction === 'forward'
            ? `+${PLAYER_CONSTANTS.SEEK_FORWARD_SECONDS}`
            : `-${PLAYER_CONSTANTS.SEEK_BACKWARD_SECONDS}`;
        showSeekFeedback(label, direction);
      } catch (error) {
        logger.warn('[VideoPlayerCore] Seek error:', error);
      }
    },
    [liveMode, player, showSeekFeedback]
  );

  // Double-tap detection for seeking
  const handleSurfaceTouch = useCallback(
    (side: 'left' | 'right') => {
      const now = Date.now();
      const { time: lastTime, side: lastSide } = lastTapRef.current;
      const isDoubleTap =
        lastSide === side &&
        now - lastTime < PLAYER_CONSTANTS.DOUBLE_TAP_DELAY;

      lastTapRef.current = { time: now, side };

      if (isDoubleTap && !liveMode) {
        handleSeek(side === 'right' ? 'forward' : 'backward');
      }

      showAndScheduleHide();
    },
    [liveMode, handleSeek, showAndScheduleHide]
  );

  // Initialize audio mode and controls visibility
  useEffect(() => {
    isMountedRef.current = true;
    if (!autoplay) {
      showAndScheduleHide();
    }

    return () => {
      isMountedRef.current = false;
      clearHideTimer();

      // The root PiP host can outlive this viewer.
      if (!isPictureInPicturePlayer(player) && !(liveMode && liveMiniOwnsPlayer(sourceUrl))) {
        try {
          player.pause();
          player.muted = true;
        } catch {}
      }

      // Reset orientation on unmount
      ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.PORTRAIT_UP
      ).catch(() => {});

      StatusBar.setHidden(false);
    };
  }, [showAndScheduleHide, clearHideTimer, player, liveMode, sourceUrl]);

  // The sound session is taken by libs/backgroundVideoAudio the moment this
  // plays with sound, and handed back once it stops. Taking it on mount, even
  // while muted, stopped the viewer's own music on iPhone.

  // Progress bar press handler
  const handleProgressBarPress = useCallback(
    (locationX: number) => {
      if (liveMode || !progressBarWidth) return;
      const ratio = locationX / progressBarWidth;
      seekToRatio(ratio);
      showAndScheduleHide();
    },
    [liveMode, progressBarWidth, seekToRatio, showAndScheduleHide]
  );

  // Seeking state for gesture handler
  const startSeeking = useCallback(() => {
    setIsSeeking(true);
    showAndScheduleHide();
  }, [showAndScheduleHide]);

  const stopSeeking = useCallback(() => {
    setIsSeeking(false);
    scheduleHide();
  }, [scheduleHide]);

  const handleSeekGesture = useCallback(
    (x: number) => {
      if (liveMode || !progressBarWidth) return;
      const clampedX = Math.min(Math.max(x, 0), progressBarWidth);
      const ratio = clampedX / progressBarWidth;
      seekToRatio(ratio);
    },
    [liveMode, progressBarWidth, seekToRatio]
  );

  // Pan gesture for progress bar scrubbing using reanimated
  const progressBarPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!liveMode)
        .onStart((event) => {
          runOnJS(startSeeking)();
          runOnJS(handleSeekGesture)(event.x);
        })
        .onUpdate((event) => {
          runOnJS(handleSeekGesture)(event.x);
        })
        .onEnd(() => {
          runOnJS(stopSeeking)();
        })
        .onFinalize(() => {
          runOnJS(stopSeeking)();
        }),
    [liveMode, startSeeking, stopSeeking, handleSeekGesture]
  );

  // useWindowDimensions automatically updates when orientation changes,
  // unlike Dimensions.get('window') which is a one-time snapshot.
  const { width: screenW, height: screenH } = useWindowDimensions();

  const fullscreenStyle = fullscreen
    ? ({
        position: 'absolute' as const,
        top: 0,
        left: 0,
        width: screenW,
        height: screenH,
        zIndex: 9999,
        elevation: 9999, // Android
        backgroundColor: '#000',
      })
    : undefined;

  return (
    <View
      className={fullscreen ? '' : fillContainer ? 'flex-1 dark-surface bg-black overflow-hidden' : 'w-full aspect-video dark-surface bg-black overflow-hidden'}
      style={fullscreenStyle}
    >
      {/* Video View — always mounted, never moves between trees */}
      {sourceUrl && (
        <PersistentVideoView
          ref={(r) => {
            viewRef.current = r as VideoView | null;
          }}
          player={player}
          onFirstFrameRender={() => { setFirstFrameSource(sourceUrl); recovery.progress(); if (liveMode) liveFirstPicture('hls'); }}
          focusable={false}
          style={styles.video}
          contentFit={pictureFit}
          nativeControls={false}
          // Was gated on `fullscreen` for the same non-reason as the audio
          // session above: wanting the video to follow you out of the app has
          // nothing to do with how large it currently is on screen.
          allowsPictureInPicture={true}
          startsPictureInPictureAutomatically={isPlaying}
          onPictureInPictureStart={handlePiPStart}
          onPictureInPictureStop={handlePiPStop}
        />
      )}

      {poster ? (
        <FirstFramePoster key={sourceUrl ?? ''} uri={poster} player={player} fit={pictureFit}
          shown={firstFrameSource !== sourceUrl || !sourceUrl} />
      ) : null}

      {/* Keep buffering visible when live or replay controls are hidden. */}
      {soundOnly && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ alignItems: 'center', gap: 12, padding: 20, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.65)' }}>
            <Ionicons name="headset-outline" color="#fff" size={40} />
            <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>{t('liveViewer.soundOnly', { defaultValue: 'Sound only' })}</Text>
          </View>
        </View>
      )}
      {!soundOnly && waitingForPlayback && (liveMode || hideControls || !showControls) && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            {liveMode ? <LiveBufferRing /> : <ButtonLoader size={28} />}
          </View>
        )}

      {/* Loading state when no source */}
      {!sourceUrl && (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}

      {/* Error state. A live never shows one: it keeps its ring and retries. */}
      {hasError && !liveMode && (
        <View style={{ zIndex: 30 }} className="absolute inset-0 items-center justify-center dark-surface bg-black/80">
          <Pressable accessibilityRole="button" accessibilityLabel={t('player.retry')}
            className="items-center p-4" onPress={() => { setPlayRequested(true); recovery.start(); }}>
            <Ionicons name="alert-circle" size={46} color="#8B8D90" />
            <Text style={{ color: '#fff', marginTop: 12 }}>{t('player.retry')}</Text>
          </Pressable>
        </View>
      )}

      {/* Tap interaction layers */}
      {!hideControls && <View
        className="absolute inset-0"
        pointerEvents={showControls ? 'none' : 'auto'}
      >
        {/* Center tap area */}
        <Pressable
          style={styles.centerTapArea}
          onPress={showAndScheduleHide}
          accessibilityLabel={t('player.tapShowControls')}
        />

        {/* Left double-tap zone for seeking backward */}
        <Pressable
          style={styles.leftTapZone}
          onPress={() => handleSurfaceTouch('left')}
          accessibilityLabel={t('player.doubleTapRewind')}
        />

        {/* Right double-tap zone for seeking forward */}
        <Pressable
          style={styles.rightTapZone}
          onPress={() => handleSurfaceTouch('right')}
          accessibilityLabel={t('player.doubleTapForward')}
        />
      </View>}

      {/* Controls Overlay */}
      {showControls && !hideControls && (
        <View
          className="absolute inset-0 justify-between"
          style={{
            paddingTop: fullscreen ? insets.top + 8 : 12,
            paddingBottom: fullscreen ? insets.bottom + 36 : 12,
            paddingLeft: fullscreen
              ? Math.max(insets.left, insets.right, 16)
              : 12,
            paddingRight: fullscreen
              ? Math.max(insets.left, insets.right, 16)
              : 12,
          }}
        >
          {/* Top Controls — suppressed when an external header already provides them */}
          {hideTopControls ? null : (
            <TopControls
              onClose={handleClosePress}
              onMute={toggleMute}
              onVolumeHold={dubAvailable ? () => setDubVolumeOpen(true) : undefined}
              onFullscreen={toggleFullscreen}
              onRotateToPortrait={handleRotateToPortrait}
              onPiP={handlePiP}
              onToggleLoop={toggleLoop}
              onToggleSpeed={toggleSpeed}
              isMuted={isMuted}
              fullscreen={fullscreen}
              isLooping={isLooping}
              playbackRate={playbackRate}
              title={title}
              showTitle={fullscreen}
            />
          )}

          {/* Center Controls */}
          <CenterControls
            isPlaying={isPlaying}
            isBuffering={waitingForPlayback}
            onTogglePlay={togglePlay}
            onSeekBack={() => handleSeek('backward')}
            onSeekForward={() => handleSeek('forward')}
            hideSeekButtons={liveMode}
          />

          {/* Progress Bar */}
          <ProgressBar
            position={position}
            duration={duration}
            bufferedPosition={bufferedPosition}
            onLayoutWidth={setProgressBarWidth}
            onPressBar={handleProgressBarPress}
            panGesture={progressBarPanGesture}
            liveMode={liveMode}
            isSeeking={isSeeking}
          />
        </View>
      )}

      {/* Subtitles. Outside the controls block on purpose: hiding the chrome
          must not take the captions with it. */}
      <CaptionOverlay
        onDubAvailableChange={setDubAvailable}
        tokenId={tokenId}
        positionMs={position}
        controlsVisible={externalControlsVisible ?? showControls}
        bottomOffset={((externalControlsVisible ?? showControls) ? 68 : 24) + (fullscreen ? insets.bottom + ((externalControlsVisible ?? showControls) ? 24 : 0) : 0)}
        videoAspect={pictureFit === 'contain' ? videoRatio : null}
        player={player}
        isPlaying={isPlaying}
      />

      <WhenOpened open={dubVolumeOpen && dubAvailable}>
        {() => (
          <DubVolumeSheet visible={dubVolumeOpen && dubAvailable} onClose={() => setDubVolumeOpen(false)}
            muted={isMuted || volume === 0} onToggleMute={() => {
              if (volume === 0) { setVolume(0.8); if (isMuted) toggleMute(); }
              else toggleMute();
            }}
            onUnmute={() => {
              if (volume === 0) setVolume(0.8);
              if (isMuted) toggleMute();
            }} />
        )}
      </WhenOpened>

      {/* Seek Feedback Overlay */}
      {seekFeedback && (
        <SeekOverlay
          label={seekFeedback.label}
          opacity={seekOpacity}
          direction={seekFeedback.direction}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  video: {
    width: '100%',
    height: '100%',
  },
  centerTapArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  leftTapZone: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 80,
  },
  rightTapZone: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 80,
  },
});

export default VideoPlayerCore;
