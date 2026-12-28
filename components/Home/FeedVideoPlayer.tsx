import { GateWatermarks } from './FeedGatePreview';
import { useUprightWindow } from "../../hooks/useUprightWindow";
import { PpvPreviewButton, PpvPreviewSheet } from "./PpvFreePreview";
import { afterCoin, ppvTokenLabel, tokensWord } from '../../libs/token-label';
import { storage } from "../../libs/storage";
import { usePerfProbe } from "../../libs/perfTrace";
import { PersistentVideoView } from '../common/PersistentVideoView';
import { isPictureInPicturePlayer, canStartVideo } from '../../libs/pictureInPicture';
import { applyVideoVolume } from '../../libs/dub-mix';
import DubVolumeSheet from '../VideoPlayerCore/DubVolumeSheet';
import VolumeLevelTrack from '../VideoPlayerCore/VolumeLevelTrack';
import WhenOpened from '../ui/WhenOpened';
import { useMediaVolume, getIsLooping, setIsLooping as persistLooping, useMediaLooping } from '../../libs/video-preferences';
import { useFeedPlaybackAllowed, useFeedSurfaceActive, useCallInProgress, visualActivity } from "../../libs/visualActivity";
import { MediaControlIcon as BareIcon, MediaControlLabel, MediaControlText } from "../common/MediaControlGlyph";
import { usePostVideoPlayer } from "../../hooks/usePostVideoPlayer";
import { useVideoSoundtrack } from "../../hooks/useVideoSoundtrack";
import { SoundtrackChip } from "../Post/SoundtrackBadge";
import { markVideoProcessing, useVideoProcessingProgress, useVideoProcessingStatus } from "../../hooks/useVideoProcessingStatus";
import { useQueryClient } from "@tanstack/react-query";
import { peekFeedVideoPlace, rememberFeedVideoPlace, usedFeedVideoPlace } from "../../libs/feedVideoResume";
import { hasPostVideoSession, postMediaIsTransferring, preparePostMediaNavigation, takeReleasedPlaying } from "../../libs/post-media-session";
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import PostTapSurface from "./PostTapSurface";
import HoldSpeedPill, { useHoldToSpeed, HOLD_SPEED_DELAY_MS } from "../common/HoldSpeedPill";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  GestureResponderEvent,
  PanResponder,
  Animated,
  Easing,
  Platform,
  I18nManager,
} from "react-native";
import { VideoView, VideoPlayer, isPictureInPictureSupported } from "expo-video";
import PictureInPictureButton from "../common/PictureInPictureButton";
import { configureForBackgroundPlayback, releaseBackgroundPlayback } from "../../libs/audioSession";
import { useFeedVolumeResponder } from "../../libs/feed-volume-responder";
import { GestureDetector } from "react-native-gesture-handler";
import { useScrubGesture } from "../../hooks/useScrubGesture";
import { VideoScrubZone, VideoScrubButton, VIDEO_CONTROL_STRIP_HEIGHT } from "./VideoScrubZone";
import StoryboardPreview from "../VideoPlayerCore/StoryboardPreview";
import { releaseOpeningVideo, useOpeningFrame, useVideoIsOpening, type CardPicture } from "../../libs/videoOpening";
import { feedVideoBox, feedVideoFit, feedVideoHeights } from "../../libs/feed-video-fit";
import { toStoryboard } from "../../libs/storyboard";
import { ACTIVE_FEED_BUFFER_OPTIONS } from "../../libs/videoBuffering";
import { flushVideoPlayIntent } from "../../libs/video-start";
import { usePlaybackRecovery } from "../../hooks/usePlaybackRecovery";
import { markHlsFailed } from "../../libs/hls-fallback";
import { createLogger } from "../../libs/logger";
import {
  getPlaybackRateFor,
  nextPlaybackRate,
  setPlaybackRate as persistPlaybackRate,
  getVolume,
  setVolume as persistVolume,
} from "../../libs/video-preferences";
import SmartImage from "../common/SmartImage";
import { Image as ExpoImage } from "expo-image";
import { useAppTheme } from "../../context/ThemeContext";
import { patchPostStage } from "../../libs/postStage";
import { tagVideoTime } from "../../libs/videoTimeTag";
import { useFeedBleed } from "./feedBleed";
import type { CaptionControls } from "../VideoPlayerCore/CaptionOverlay";
import { usePlaybackWait } from "../../hooks/usePlaybackWait";
import Spinner from "../common/Spinner";
import { useNavigation } from "@react-navigation/native";
import Icon from "../ui/Icon";
import { formatCompactNumber } from "../../libs/numbers.util";
import {
  requestAudioFocus,
  releaseAudioFocus,
} from "../../libs/audioFocus";
import { stopActivePreview } from "../../libs/previewRegistry";
import {
  requestFeedVideoFocus,
  releaseFeedVideoFocus,
} from "../../libs/feedVideoFocus";
import { createViewRecorder } from "../../services/view.service";
import { ScreenNames } from "../../navigation/ScreenNames";
import { getCachedMuted, getFeedSound, setFeedSound, setMutedState, useFeedSound } from "../../libs/videoMutedState";
import { useVolumeUpUnmute } from "../../libs/volumeKeyUnmute";
import { useDataSaver } from "../../hooks/useDataSaver";
import { getAppPrefs, useAppPrefs } from "../../hooks/useAppPrefs";
import { getAudioPostPlaybackState } from "../../libs/audio-post-playback";
import { useAutoplayPausePrompt } from "../../hooks/useAutoplayPausePrompt";
import { registerVideoClock } from "../../libs/video-clock";
import { useVideoSegments, segmentAt } from "../../hooks/useVideoSegments";
import { useMediaAspect, getMeasuredMediaAspect, knownVideoAspect, rememberVideoAspect, clampAspect, THIN_MIN_RATIO } from "../../hooks/useMediaAspect";
import { useFeedFrameAspect } from "../../hooks/useFeedFrameAspect";
import { videoQuarterTurn } from '../../libs/video-display-aspect';
import { useSettledAutoplay } from "../../hooks/useSettledAutoplay";
import { useCellState } from "../../hooks/useCellState";
import { useKeepWhileCovering } from "../../hooks/useKeepWhileCovering";
import { useVideoViewTurn } from '../../hooks/useVideoViewTurn';
import { useLeaveOnFrame } from "../../hooks/useLeaveOnFrame";
import { copyVideoFrame } from "../../libs/videoFrame";
import { useKeepWhileScrolling } from "../../hooks/useKeepWhileScrolling";
import { toastInfo } from "../../libs/toast";
import { toastError, toastSuccess } from "../../libs/toast";
import { retryTranscode } from "../../services/nft.service";
import CaptionOverlay from "../VideoPlayerCore/CaptionOverlay";
import { PLAYER_CONSTANTS } from "../VideoPlayerCore/utils";
import { getSubtitlesEnabled } from "../../libs/subtitlePrefs";
import { movedBeyondMediaTapSlop } from "../../libs/media-gesture";
import { takePostStartTime } from "../../libs/post-start-time";
import {
  continuesTapGesture,
  TAP_GESTURE_WINDOW_MS,
  TAP_LIKE_ANIMATION_MS,
  TAP_LOVE_ANIMATION_MS,
  TAP_REACTION_RESOLUTION_MS,
  castsOnSecondTap,
} from "../../libs/tap-gesture";
import { doubleTapReaction, showTapBurst, type TapBurstReaction } from "../../libs/tap-reaction-layer";
import { reactionMeta } from "../../libs/reactions";
import { trackPlayerWatchTime } from "../../libs/watch-time";
import { clipEndCover } from "../../libs/clipEndCover";
import { listenStart, listenStop } from "../../libs/now-playing";
import { FEED_LINE_SIDE_GAIN, useFeedLineMode } from "../../libs/feedSeparator";

/** The speed button's steps; 3x and 4x follow where the device can play them. */
const SPEED_LADDER = [1, 1.5, 2] as const;

/** Card content width — mirrors FeedCard, which lays this player out. */
const cardWidthFor = (screenWidth: number) => screenWidth - 40;
const playbackLog = createLogger("FeedVideoPlayer");

/** Inline videos and their transport strip occupy at most 55% of the screen.
 * Tall footage crops inside a full-width frame; fullscreen keeps the whole clip. */
const INLINE_MAX_SCREEN = 0.55;
const controlStripHeight = (width: number) => VIDEO_CONTROL_STRIP_HEIGHT + (width < 320 ? 32 : 0);
const postPageMaxHeightFor = (screenHeight: number) =>
  screenHeight * INLINE_MAX_SCREEN;

/**
 * Width of the media box. Takes the live window size (useWindowDimensions) so
 * split-screen and unfolding resize the player instead of keeping the size
 * the app started with.
 */
const mediaBoxWidth = (
  win: { width: number; height: number },
  isMinimal: boolean,
  _mediaAspect: number,
  postPage = false,
  _strip = false,
  lineGain = 0,
) => {
  // Full post players run edge to edge. Inline cards supply their measured width.
  // A post in Thin line mode (libs/feedSeparator) has no bento inset to sit inside.
  const fullWidth = isMinimal || postPage ? win.width : cardWidthFor(win.width) + lineGain;
  return fullWidth;
};

/** Whether this device can pop a video out. Not every platform build of
 *  expo-video carries the check, so a missing one reads as "no". */
const pipSupported = () => {
  try {
    return typeof isPictureInPictureSupported === "function" && isPictureInPictureSupported();
  } catch {
    return false;
  }
};

interface FeedVideoPlayerProps {
  thumbnail: string;
  /** Kept up to date with the picture on screen, so the viewer can grow out of it. */
  pictureRef?: React.MutableRefObject<CardPicture>;
  /** A music video: shown as "Listening on Riftn" on the viewer's profile while it plays with sound. */
  listen?: { title: string; artist: string; artwork?: string };
  /** Music chart "Song" mode: the picture hides behind the poster while the sound plays on. */
  songMode?: boolean;
  /** The poster and player share the measured width of their column. */
  inlineWidth?: number;
  /** Post page uses the available width while keeping the inline height cap. */
  postPage?: boolean;
  /** Phone detail cards keep post controls but fill the preview like Home. */
  inlinePostCard?: boolean;
  /** Post-page Back uses the same glyph and tap area as Volume. */
  onBack?: () => void;
  videoUrl: string | undefined;
  /** The post's MP4. videoUrl is the HLS ladder when the post has one, and a
   *  manifest has no moov box to read rotation from and is not a file to
   *  download. Falls back to videoUrl when absent. */
  mp4Url?: string;
  /** Absent (older posts) or 'done' renders normally. 'pending'/'on' shows a
   *  processing spinner instead of attempting playback; 'failed' shows an
   *  error state — in both cases videoUrl points at a file that was never
   *  actually uploaded, so mounting the player would just hang or error. */
  transcodingStatus?: "pending" | "on" | "done" | "failed";
  /** Only the post's owner can reach Edit → Replace video file, so the
   *  failed-state hint pointing there only makes sense for them. */
  isOwner?: boolean;
  duration?: string;
  tokenId: string | number | undefined;
  /** Width/height the backend probed at upload; frames the card before anything is measured. */
  storedAspect?: number;
  /** The upload size includes rotation, even if a native track reports coded dimensions. */
  storedAspectShown?: boolean;
  /**
   * Playback failed for good. A gated post's signed URL may have lapsed; the
   * card fetches a fresh one and the player resumes where it stopped.
   */
  onPlaybackFailed?: () => void;
  isContentGated: boolean;
  isPPVLocked: boolean;
  ppvPreviewReady?: boolean;
  onPpvPreviewPress?: () => void;
  isHoldingsLocked: boolean;
  isBountyLocked: boolean;
  /** Subscribers-only post: the viewer has no plan with this creator. */
  isSubLocked?: boolean;
  /** Under "Subscribers only": the plan's price, or who to subscribe to. */
  subLine?: string;
  onSubscribePress?: () => void;
  isComboLocked: boolean;
  isBounty: boolean;
  ppvAmount: number;
  ppvCurrency: string;
  lockAmount: number;
  lockCurrency: string;
  bountyAmount: number;
  bountyCurrency: string;
  isVisible: boolean;
  /** True only on the card the feed has handed autoplay to while scrolling.
   *  Every other visible card keeps its tappable poster and
   *  still starts on a tap — it just does not start on its own. Defaults to
   *  true for callers with no notion of an active row. */
  isAutoplayActive?: boolean;
  isSignedIn: boolean;
  onPress: () => void;
  onOpenViewer?: () => void;
  /** Double tap casts Like; triple tap upgrades it to Love. */
  onTapReaction?: (reaction: TapBurstReaction) => void;
  onPPVPress?: () => void;
  onLockPress?: () => void;
  onBountyPress?: () => void;
  /** Hide play button, controls, progress bar, and duration badge (used for shorts). */
  /** Creator address — a rate pinned to this channel starts the video there. */
  creator?: string | null;
  creatorUsername?: string;
  downloadTitle?: string;
  /** The post's seek-preview sheet as the API sends it; the fullscreen player shows it while scrubbing. */
  storyboard?: unknown;
  /** The song picked for this video; it plays with the picture. */
  soundtrackUrl?: string;
  /** Its chip in the corner of the video, as on web; tapping it starts a post with the song. */
  soundtrackTitle?: string;
  soundtrackCreator?: string;
  onSoundtrackPress?: () => void;
  hideControls?: boolean;
  /** Mounted by a tap on the poster that stood in for this card: start at once. */
  startOnMount?: boolean;
  /** The poster already waited before allocating this native player. */
  autoplaySettled?: boolean;
  /** The person tapped play here, so the wrapper must keep this card mounted. */
  onUserStarted?: () => void;
  onPictureInPictureChange?: (active: boolean) => void;
  /** The feed keeps its poster mounted underneath this temporary player. */
  sharedPoster?: boolean;
  /** Its card has left the screen mid-scroll: paused, and taken down once the feed rests. */
  leaving?: boolean;
}

// Grace period before a scrolled-to video gets a media source at all, so a
// fast flick past a row doesn't spin up a player it is about to discard.
// Playback starts on readyToPlay after this fires. Was 1200ms — well past the
// point where a settled card reads as broken rather than loading. The shorts
// grid has always used 250ms for the same job.
const AUTOPLAY_DELAY = 400;
/** A playing feed clip pauses once less than this share of its picture is on screen... */
const OFFSCREEN_PAUSE_SHARE = 0.2;
/** ...and one it paused that way carries on once this much is back. */
const OFFSCREEN_RESUME_SHARE = 0.6;
const OFFSCREEN_CHECK_MS = 400;

const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

/**
 * A media press lives inside the feed's vertical FlatList. Keep a local travel
 * guard even though Pressable normally cancels under a scroll: Android can
 * still deliver `onPress` when the native list intercepts a short, fast flick.
 */
const useTapOnlyPress = (
  onPress: (event: GestureResponderEvent) => void,
  hold?: { start: () => boolean; end: () => void },
) => {
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const movedRef = useRef(false);

  const onTouchStart = useCallback((event: GestureResponderEvent) => {
    const { pageX, pageY } = event.nativeEvent;
    originRef.current = { x: pageX, y: pageY };
    movedRef.current = false;
  }, []);

  const onTouchMove = useCallback((event: GestureResponderEvent) => {
    const origin = originRef.current;
    if (!origin || movedRef.current) return;
    const { pageX, pageY } = event.nativeEvent;
    if (movedBeyondMediaTapSlop(origin, { x: pageX, y: pageY })) {
      movedRef.current = true;
    }
  }, []);

  const handlePress = useCallback((event: GestureResponderEvent) => {
    if (movedRef.current) return;
    onPress(event);
  }, [onPress]);

  const onTouchCancel = useCallback(() => {
    movedRef.current = true;
    originRef.current = null;
    hold?.end();
  }, [hold]);

  // Press and hold a playing video: 2x until the finger lifts. A held press
  // never also counts as a tap (Pressable skips onPress after onLongPress).
  const onLongPress = useCallback(() => {
    if (movedRef.current) return;
    hold?.start();
  }, [hold]);
  const onPressOut = useCallback(() => { hold?.end(); }, [hold]);

  return hold
    ? { onPress: handlePress, onTouchStart, onTouchMove, onTouchCancel, onLongPress, onPressOut, delayLongPress: HOLD_SPEED_DELAY_MS }
    : { onPress: handlePress, onTouchStart, onTouchMove, onTouchCancel };
};

const LOVE_BLOOM = [
  { x: -14, y: -54, size: 14 },
  { x: -44, y: -30, size: 10 },
  { x: 38, y: -34, size: 11 },
  { x: -50, y: 2, size: 8 },
  { x: 46, y: 4, size: 9 },
] as const;

const FeedVideoPlayerComponent: React.FC<FeedVideoPlayerProps> = ({
  thumbnail,
  pictureRef,
  listen,
  songMode = false,
  inlineWidth,
  inlinePostCard = false,
  postPage = false,
  onBack,
  videoUrl,
  mp4Url,
  transcodingStatus,
  isOwner,
  duration,
  tokenId,
  storedAspect,
  storedAspectShown,
  onPlaybackFailed,
  isContentGated,
  isPPVLocked,
  onPpvPreviewPress,
  isHoldingsLocked,
  isBountyLocked,
  isSubLocked,
  subLine,
  onSubscribePress,
  isComboLocked,
  isBounty,
  ppvAmount,
  ppvCurrency,
  lockAmount,
  lockCurrency,
  bountyAmount,
  bountyCurrency,
  isVisible,
  isAutoplayActive = true,
  isSignedIn,
  onPress,
  onOpenViewer,
  onTapReaction,
  onPPVPress,
  onLockPress,
  onBountyPress,
  creator,
  creatorUsername,
  downloadTitle,
  storyboard,
  soundtrackUrl,
  soundtrackTitle,
  soundtrackCreator,
  onSoundtrackPress,
  hideControls = false,
  startOnMount = false,
  autoplaySettled = false,
  onUserStarted,
  onPictureInPictureChange,
  sharedPoster = false,
  leaving = false,
}) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [isPlaying, setIsPlaying] = useState(false);
  const postPageRef = useRef(postPage);
  postPageRef.current = postPage;
  const tokenIdRef = useRef(tokenId);
  tokenIdRef.current = tokenId;
  const [isMuted, setIsMuted] = useState(() => getCachedMuted());
  const [currentTime, setCurrentTime] = useState(0);
  // `currentTime` only reaches the screen through the scrubber, which exists
  // only while `showControls` is true. With `timeUpdateEventInterval = 0.5` the
  // old unconditional setState re-rendered the autoplaying card twice a second
  // for nothing — right through every fling. The ref carries the real value for
  // seek/fullscreen; state is only committed while something is watching it.
  const currentTimeRef = useRef(0);
  const scrubbingRef = useRef(false);
  /** Mirrors scrubbingRef for render: the seek-preview tile shows while it is true. */
  const [scrubbing, setScrubbing] = useState(false);
  const showControlsRef = useRef(false);
  // Caption playhead. Same rule as `currentTime`: only committed while
  // subtitles are switched on, so a card with CC off never re-renders on tick.
  const [captionPosMs, setCaptionPosMs] = useState(0);
  /** True while the caption overlay is mounted: the only reader of `captionPosMs`. */
  const captionsShownRef = useRef(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [hasStartedAutoplay, setHasStartedAutoplay] = useState(false);
  // True when the card started itself rather than from a tap. Those start
  // silent until the viewer turns the sound on in the feed, and always with
  // "Start autoplay muted" on or while a song is playing in the app.
  const autoStartRef = useRef(false);
  const { recordPause, cancelPause } = useAutoplayPausePrompt(tokenId);
  // The post page is a video the viewer opened, so it has sound unless they
  // muted one themselves, even when it started on its own.
  const shouldStartMuted = useCallback(
    () => getCachedMuted() || (autoStartRef.current && !postPageRef.current
      && (!getFeedSound() || getAppPrefs().autoplayMuted || getAudioPostPlaybackState().isPlaying)),
    [],
  );
  const [isBuffering, setIsBuffering] = useState(false);
  // True from the instant a tap lands until this card's first frame is on
  // screen. Nothing used to mark that window: `isPlaying` stays false while the
  // source attaches and buffers, so the play button just sat there and the tap
  // read as dropped. The buffering spinner was no help either — it was gated on
  // `isPlaying`, so it could only ever appear after playback had already begun.
  const [isStarting, setIsStarting] = useState(false);
  // Read by the tap handler, which must see the current value inside the same
  // tick that opened the window rather than the previous render's state.
  const isStartingRef = useRef(false);
  const [videoReady, setVideoReady] = useState(false);
  // Android can hand the VideoView a surface still holding a frame from a
  // neighbouring card's video. Keep the view transparent (thumbnail shows
  // through) until THIS source has drawn its own first frame.
  const [firstFrameRendered, setFirstFrameRendered] = useState(false);
  // Many clips end on a black picture, which left a black card in the feed: a
  // card that has played to its end shows its cover again.
  const [atEnd, setAtEnd] = useState(false);
  const isPlayingRef = useRef(false);
  const autoplayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { holdAutoplay } = useDataSaver();
  const { autoplay: autoplayEnabled, skipSegments: skipSegmentsPref } = useAppPrefs();
  const playerRef = useRef<VideoPlayer | null>(null);
  /* "Listening on Riftn": a music video playing with sound. */
  const listenOwner = `music-video:${String(tokenId ?? '')}`;
  const listenOn = !!listen && isPlaying && !isMuted && /^\d+$/.test(String(tokenId ?? ''));
  const listenTitle = listen?.title;
  const listenArtist = listen?.artist;
  const listenArtwork = listen?.artwork;
  useEffect(() => {
    if (!listenOn) {
      listenStop(listenOwner);
      return;
    }
    const p = playerRef.current;
    listenStart(
      listenOwner,
      { kind: 'video', id: String(tokenId), title: listenTitle, artist: listenArtist, artwork: listenArtwork || null },
      { position: p?.currentTime, duration: p?.duration },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listenOn, listenOwner, listenTitle, listenArtist, listenArtwork]);
  useEffect(() => () => listenStop(listenOwner), [listenOwner]);
  const videoViewRef = useRef<VideoView>(null);
  // The box the picture is drawn in, measured to tell when it has left the screen.
  const videoFrameRef = useRef<View>(null);
  const offscreenPausedRef = useRef(false);
  const lastSurfaceTapRef = useRef(0);
  const surfaceTapCountRef = useRef(0);
  const surfaceTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const surfaceWasPlayingRef = useRef(false);
  const surfaceWasUserStartedRef = useRef(false);
  const tapAnimProgress = useRef(new Animated.Value(0)).current;
  const [tapAnimReaction, setTapAnimReaction] = useState<TapBurstReaction | null>(null);
  const [tapAnimPos, setTapAnimPos] = useState({ x: 0, y: 0 });
  const [tapAnimRun, setTapAnimRun] = useState(0);

  const resetSurfaceTapSequence = useCallback(() => {
    if (surfaceTapTimerRef.current) clearTimeout(surfaceTapTimerRef.current);
    surfaceTapTimerRef.current = null;
    surfaceTapCountRef.current = 0;
    lastSurfaceTapRef.current = 0;
  }, []);

  useEffect(() => () => {
    resetSurfaceTapSequence();
    tapAnimProgress.stopAnimation();
  }, [resetSurfaceTapSequence, tapAnimProgress]);

  // As in the shorts viewer, attach the native driver only after the overlay
  // exists. Starting it in the callback that mounted the view dropped the
  // first frames on Android's video compositor.
  useEffect(() => {
    if (!tapAnimReaction || tapAnimRun === 0) return;
    tapAnimProgress.stopAnimation();
    tapAnimProgress.setValue(0);
    const animation = Animated.timing(tapAnimProgress, {
      toValue: 1,
      duration: tapAnimReaction === "love" ? TAP_LOVE_ANIMATION_MS : TAP_LIKE_ANIMATION_MS,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) setTapAnimReaction(null);
    });
    return () => animation.stop();
  }, [tapAnimReaction, tapAnimRun, tapAnimProgress]);

  const showTapReactionAnimation = useCallback((
    reaction: TapBurstReaction,
    x: number,
    y: number,
    pageX?: number,
    pageY?: number,
  ) => {
    // Drawn at the app root so the video's edge, top bar and buttons can't
    // cut it; the in-player copy below is only for a tree without that layer.
    if (pageX != null && pageY != null && showTapBurst(reaction, pageX, pageY)) return;
    setTapAnimReaction(reaction);
    setTapAnimPos({ x: x - 32, y: y - 32 });
    setTapAnimRun((run) => run + 1);
  }, []);

  const viewRecorderRef = useRef(
    tokenId != null
      ? createViewRecorder({ tokenId, isSignedIn })
      : null
  );

  // Re-arm on unmount so reopening this video counts as another view. The
  // recorder guards a WATCH, not the post — see resetRecordedView.
  useEffect(() => () => viewRecorderRef.current?.reset(), []);

  const isProcessing = transcodingStatus === "pending" || transcodingStatus === "on";
  const isFailed = transcodingStatus === "failed";

  /**
   * The creator's own failed post can be re-run from the file the server
   * kept, so the overlay carries a button rather than an instruction to go
   * and find the original again.
   */
  const [retryState, setRetryState] = useState<"idle" | "sending" | "queued">("idle");
  const processingClient = useQueryClient();
  const handleRetryTranscode = useCallback(async () => {
    if (tokenId == null) return;
    setRetryState("sending");
    try {
      await retryTranscode(tokenId);
      markVideoProcessing(processingClient, tokenId);
      // The shared status query follows this accepted retry through completion.
      setRetryState("queued");
      toastSuccess(t("player.retryQueued"));
    } catch (e: any) {
      setRetryState("idle");
      // The server's wording: it knows whether the file is missing, the post
      // is already processing, or something transient went wrong.
      toastError(e?.message || t("player.retryFailed"));
    }
  }, [tokenId, t, processingClient]);
  const canPlay = !isContentGated && !!videoUrl && !isProcessing && !isFailed;

  // True once something has actually asked for media: the autoplay settle
  // timer, or a tap. Visibility alone used to attach the source, which created
  // (and then released) a native player + network prepare for every video card
  // the viewport passed over — most of the cost of scrolling a video feed, and
  // it downloaded video for Data Saver users who autoplay would never serve.
  // The wrapper has already established dwell or an explicit tap. Seed the
  // source so mounting doesn't create an empty player and immediately replace
  // it with a second native instance when playback is requested.
  const [sourceRequested, setSourceRequested] = useState(startOnMount || autoplaySettled);
  // A play intent to submit to the shared native player.
  const pendingPlayRef = useRef(false);

  // Only attach the media source while the card is visible AND intent exists.
  // Off-screen cards keep an empty player, so their ExoPlayer buffers are
  // released — with FlatList's render window this is the difference between 1
  // and 10+ live players and was causing OutOfMemoryError on Android.
  const { player, session: videoSession, ownsPlayer, active: ownsVideo } = usePostVideoPlayer(canPlay ? videoUrl : null, (p) => {
    // Only the post page starts out as the lock-screen player. On iOS, expo-video
    // refuses to mix with other apps while ANY player has the Now Playing flag,
    // even a muted one, so a feed card created with it on stopped the viewer's
    // own music the moment the app opened and the first clip autoplayed.
    // Feed cards get the flag once they play with sound (backgroundVideoAudio).
    // The post page too gets the flag only once it plays with sound: a muted
    // post page opened from the feed stopped music the same way.
    p.staysActiveInBackground = postPageRef.current;
    p.showNowPlayingNotification = false;
    p.loop = getIsLooping();
    p.muted = getCachedMuted();
    applyVideoVolume(p, getVolume());
    p.timeUpdateEventInterval = 0.5;
    // A rate pinned to this creator applies from the first frame; everyone
    // else plays at whatever rate was last used generally.
    p.playbackRate = getPlaybackRateFor(creator);
    // On iOS, assigning the rate also starts AVPlayer. Playback needs an intent.
    p.pause();
    p.bufferOptions = ACTIVE_FEED_BUFFER_OPTIONS;
  });
  const ownsPlayerRef = useRef(ownsPlayer);
  ownsPlayerRef.current = ownsPlayer;
  useVideoSoundtrack(canPlay && videoUrl ? player : null, soundtrackUrl);

  useEffect(() => {
    playerRef.current = player;
    // New player instance = new source; the previous first frame no longer counts.
    setFirstFrameRendered(false);
    setAtEnd(false);
    return () => {
      // expo-video's Android time-update clock re-posts itself on the main
      // looper and release() never zeroes it, so every player this card ever
      // created kept a 2 Hz native timer ticking in the background. Stop the
      // clock before the instance is released.
      // The session, rather than a card, releases the native player.
    };
  }, [player]);

  // Lets the skippable-sections sheet (opened from the options menu) read
  // where this video is up to.
  useEffect(
    () => registerVideoClock(tokenId, () => playerRef.current?.currentTime ?? 0),
    [tokenId],
  );

  // Watch time for the creator's stats.
  useEffect(() => trackPlayerWatchTime(player, tokenId), [player, tokenId]);

  // Crowdsourced sponsor reads and intros. Fetched only while this card has a
  // source attached and the viewer asked for skipping — otherwise a feed of
  // twenty cards would be twenty requests for a feature most leave off.
  const skipSegmentsOn = skipSegmentsPref;
  const { segments: skipSegments } = useVideoSegments(
    tokenId,
    skipSegmentsOn && canPlay && isVisible && sourceRequested,
  );
  // Segments already jumped in this session. Without it, seeking back into one
  // by hand would be undone instantly by the next progress tick.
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
   * Read from refs, not state: the timeUpdate listener is subscribed once per
   * player and would otherwise close over the first render's empty list.
   */
  const maybeSkipSegment = useCallback(
    (time: number) => {
      if (!skipOnRef.current || !playerRef.current) return;
      const segment = segmentAt(skipSegmentsRef.current, time);
      if (!segment || skippedRef.current.has(segment.id)) return;
      skippedRef.current.add(segment.id);
      // Where they were when the jump fired, so Undo lands back at the start
      // of the sponsor read rather than at zero.
      const resumeAt = time;
      playerRef.current.currentTime = segment.end_seconds;
      toastInfo(t(`player.segmentSkipped.${segment.category}`), {
        actionLabel: t("player.undo"),
        onActionPress: () => {
          if (playerRef.current) playerRef.current.currentTime = resumeAt;
        },
        duration: 4000,
      });
    },
    [],
  );

  const [showControls, setShowControls] = useState(false);
  // Real shape of the clip, so a portrait video is shown portrait instead of
  // being cropped into a fixed 16:9 slot. Measured off the thumbnail, which is
  // extracted from the video itself; 16:9 until that resolves.
  // Once the clip itself reports a size it wins over the thumbnail, which can
  // be a custom cover of another shape.
  const [videoSize, setVideoSize] = useState<{ tokenId: unknown; ratio: number } | null>(null);
  const videoAspect = videoSize && Object.is(videoSize.tokenId, tokenId) ? videoSize.ratio : null;
  const thumbAspect = useMediaAspect(thumbnail, tokenId, THIN_MIN_RATIO, storedAspect, storedAspectShown);
  const posterAspect = getMeasuredMediaAspect(thumbnail);
  // Until this player reports a size, the shape the clip had last time wins
  // over the thumbnail, exactly as the poster row reads it (useMediaAspect).
  // Using the thumbnail alone flipped the card to the cover's shape each time
  // a row went from poster to player, and back once the clip loaded: the
  // jump on every tab swipe and every scroll a video entered.
  const displayAspect = storedAspectShown ? storedAspect : undefined;
  const measuredAspect = displayAspect ?? videoAspect ?? knownVideoAspect(tokenId) ?? posterAspect ?? storedAspect ?? null;
  const candidate = !displayAspect && videoAspect ? clampAspect(videoAspect, THIN_MIN_RATIO) : thumbAspect;
  const mediaAspect = useFeedFrameAspect(`video:${tokenId ?? thumbnail}`, candidate, isVisible, !postPage,
    measuredAspect == null ? undefined : candidate);
  const { isMinimal: minimalTheme, isLight } = useAppTheme();
  // The cinematic system feed runs media edge to edge exactly like minimal,
  // with its own chrome over the top and bottom bands.
  const bleed = useFeedBleed();
  const isMinimal = minimalTheme || !!bleed;
  // Media that reaches the screen edges keeps its controls off them.
  const edgeToEdge = isMinimal || postPage;
  // The post page sits its media in the post's own column, so outside the
  // square themes it keeps the feed's corners. On System Light the transport
  // strip is paper, so the picture carries all four corners itself.
  const roundPage = postPage && !isMinimal;
  const pictureRound = roundPage && isLight ? PAGE_PICTURE_ROUND : null;
  const windowSize = useUprightWindow();
  const lineGain = useFeedLineMode() ? 2 * FEED_LINE_SIDE_GAIN : 0;

  // Feed preview: the clip plays muted as it is, with only an unmute button
  // in the corner. A tap anywhere opens it in the Shorts viewer, which has the
  // full controls; the post page keeps its own player.
  const feedPreview = !postPage && !!onOpenViewer && !isContentGated;
  const bareControls = !feedPreview;
  const splitControls = !hideControls && !isContentGated && !feedPreview;
  const frameWidth = inlineWidth ?? mediaBoxWidth(windowSize, isMinimal, mediaAspect, postPage, splitControls, lineGain);
  const stripHeight = controlStripHeight(frameWidth);
  // The seek-preview sheet, fetched once this card has played: prefetching it
  // for every card the feed mounts would download sheets nobody scrubs.
  const [previewArmed, setPreviewArmed] = useState(false);
  if (isPlaying && !previewArmed) setPreviewArmed(true);
  const parsedStoryboard = useMemo(() => toStoryboard(storyboard), [storyboard]);
  const seekStoryboard = previewArmed || scrubbing ? parsedStoryboard : undefined;
  const compactStrip = splitControls && frameWidth < 320;
  const { frameHeight, pictureHeight, pictureBottom } = feedVideoHeights(
    frameWidth, mediaAspect, inlineWidth && !inlinePostCard ? null : postPageMaxHeightFor(windowSize.height),
    splitControls ? stripHeight : 0, !inlinePostCard || (!isProcessing && !isFailed),
  );
  const posterFit = feedVideoFit(windowSize.width, postPage, posterAspect, frameWidth, pictureHeight, inlinePostCard);
  const videoFit = feedVideoFit(windowSize.width, postPage, measuredAspect, frameWidth, pictureHeight, inlinePostCard);
  // Size the native view from the upright picture. A coded landscape track
  // with a rotation flag would otherwise crop before rotating.
  const pictureBox = useMemo(() => feedVideoBox(measuredAspect, frameWidth, pictureHeight, videoFit),
    [measuredAspect, frameWidth, pictureHeight, videoFit]);
  const stripOpacity = useRef(new Animated.Value(1)).current;
  // While the viewer opens it has the player, and this view keeps the last
  // frame it drew: dropping it here showed the cover under the opening page.
  const opening = useVideoIsOpening(videoUrl);
  // A clip that has ended can be left on black: its cover stands right behind.
  const ended = atEnd && !!thumbnail;
  const clipShowing = !songMode && firstFrameRendered && !ended && (leaving || opening || (hideControls
    ? (hasStartedAutoplay && videoReady)
    : (isPlaying || hasStartedAutoplay)));
  useLayoutEffect(() => {
    if (!pictureRef) return;
    pictureRef.current.clip = { aspect: measuredAspect, fit: videoFit, showing: clipShowing && ownsVideo, view: videoFrameRef.current };
    return () => { pictureRef.current.clip = undefined; };
  }, [pictureRef, measuredAspect, videoFit, clipShowing, ownsVideo]);
  // The post page opens on the frame the card was showing, not on the cover,
  // until its own view has drawn the clip. Back does the same for the card.
  const openingPicture = useOpeningFrame(isContentGated ? null : videoUrl);
  const { up: viewUp, round: viewRound } = useVideoViewTurn({
    allowed: canPlay && (isVisible || leaving) && sourceRequested && !!player, owns: ownsVideo, leaving, opening,
  });
  useEffect(() => {
    if (postPage && clipShowing) releaseOpeningVideo(videoUrl);
  }, [postPage, clipShowing, videoUrl]);
  useLeaveOnFrame(videoUrl, postPage && clipShowing && ownsVideo, () => copyVideoFrame(videoFrameRef.current));

  const hideControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Tells the timeUpdate listener whether the scrubber is drawn (it is
  // subscribed once per player and must not re-subscribe when the controls toggle). Revealing
  // the controls seeds the scrubber from the ref so it starts at the real
  // position rather than at whatever it held when it was last hidden.
  //
  // The scrubber, the time label and the captions are drawn only with the
  // split strip. The feed preview draws none of them, so its ticks commit
  // nothing: with `showControls` or the subtitles setting on, a playing feed
  // card used to re-render twice a second with no reader for the value.
  useEffect(() => {
    showControlsRef.current = splitControls;
    if (splitControls) setCurrentTime(currentTimeRef.current);
  }, [showControls, splitControls]);
  useEffect(() => {
    const shown = splitControls && tokenId != null;
    // Captions that just appeared start at the real position, not at the
    // last one committed.
    if (shown && !captionsShownRef.current && getSubtitlesEnabled()) setCaptionPosMs(currentTimeRef.current * 1000);
    captionsShownRef.current = shown;
  }, [splitControls, tokenId]);

  const controlsOpacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const fade = Animated.timing(controlsOpacity, {
      toValue: showControls ? 1 : 0,
      duration: 150,
      useNativeDriver: true,
    });
    fade.start();
    return () => fade.stop();
  }, [showControls, controlsOpacity]);

  const clearHideTimer = useCallback(() => {
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  }, []);

  const startHideTimer = useCallback(() => {
    clearHideTimer();
    hideControlsTimerRef.current = setTimeout(() => {
      setShowControls(false);
    }, PLAYER_CONSTANTS.HIDE_CONTROLS_DELAY);
  }, [clearHideTimer]);

  useEffect(() => {
    return () => { clearHideTimer(); };
  }, [clearHideTimer]);

  // Set by a tap, cleared by any stop. While it is true this card outranks
  // the scroll position: autoplay moving to another row does not stop it.
  const userStartedRef = useRef(false);

  // A stall shorter than this is over before anyone could read a spinner; all
  // it did was dim the picture and flash a circle a moment after playback
  // started, most visibly each time the feed came back from a profile.
  const stalled = isBuffering && isPlaying && !isStarting;
  const stallShown = usePlaybackWait(stalled, videoUrl ?? null, player);

  const endStarting = useCallback(() => {
    isStartingRef.current = false;
    setIsStarting(false);
  }, []);

  /** Show immediate feedback; the recovery watchdog bounds the first-frame wait. */
  const beginStarting = useCallback(() => {
    isStartingRef.current = true;
    setIsStarting(true);
  }, []);

  // The window closes on the first frame, not on `isPlaying`: play() resolving
  // before the surface has drawn anything would swap the spinner for a poster
  // frame and then jump to video, which is the flicker this is meant to avoid.
  useEffect(() => {
    if (isStarting && isPlaying && firstFrameRendered) endStarting();
  }, [isStarting, isPlaying, firstFrameRendered, endStarting]);

  const playbackAllowedRef = useRef(false);
  const { recovery, phase: playbackPhase } = usePlaybackRecovery(player, videoUrl, {
    component: 'FeedVideoPlayer', postId: tokenId,
    allowed: () => ownsPlayerRef.current() && playbackAllowedRef.current && canPlay &&
      (isVisible || isPictureInPicturePlayer(player)) && canStartVideo(player) &&
      !videoSession.userPaused && (!autoStartRef.current || getAppPrefs().autoplay),
  });
  // Where to pick up once a renewed URL has loaded.
  const resumeAtRef = useRef(0);
  // A feed card that lost its player a moment ago (a profile opened over the
  // feed, or a short scroll away) carries on from where it was.
  const feedPlaceRef = useRef(0);
  useState(() => {
    if (postPage) return;
    feedPlaceRef.current = peekFeedVideoPlace(videoUrl);
    resumeAtRef.current = feedPlaceRef.current;
  });
  // Move to the pending place. Called when the player reports ready, and once
  // more after the listeners attach in case it was ready before they did.
  const applyResume = useCallback((target: VideoPlayer) => {
    const resumeAt = resumeAtRef.current;
    if (!(resumeAt > 0)) return;
    resumeAtRef.current = 0;
    const length = target.duration;
    if (length > 0 && resumeAt >= length) return;
    target.currentTime = resumeAt;
    currentTimeRef.current = resumeAt;
    if (feedPlaceRef.current > 0) {
      feedPlaceRef.current = 0;
      usedFeedVideoPlace(videoUrl);
    }
  }, [videoUrl]);
  useEffect(() => {
    if (postPage) return;
    return () => rememberFeedVideoPlace(videoUrl, currentTimeRef.current);
  }, [postPage, videoUrl]);
  // A chapter tapped on the post info page opens the post at that moment.
  const [chapterStart] = useState(() => (postPage ? takePostStartTime(tokenId) : 0));
  useEffect(() => {
    if (!(chapterStart > 0) || !player || videoSession.value !== player) return;
    if (player.status === "readyToPlay" && player.duration > 0) player.currentTime = Math.min(chapterStart, player.duration);
    else resumeAtRef.current = chapterStart;
  }, [player, chapterStart]);
  useEffect(() => {
    if (playbackPhase === 'failed') {
      pendingPlayRef.current = false;
      isPlayingRef.current = false;
      setIsPlaying(false);
      endStarting();
      // A ladder that will not play is not a broken post. Retiring it hands
      // this card the MP4 (getPlaybackUrl), and the wrapper mounts a fresh
      // player for it. A no-op for anything that is not a ladder.
      markHlsFailed(videoUrl);
      if (onPlaybackFailed) {
        resumeAtRef.current = currentTimeRef.current;
        onPlaybackFailed();
      }
    }
  }, [playbackPhase, endStarting, onPlaybackFailed, videoUrl]);
  const stopPlayback = useCallback(() => {
    if (!ownsPlayerRef.current() || postMediaIsTransferring(videoSession) || (isPictureInPicturePlayer(playerRef.current) && !visualActivity.isCallBusy())) return;
    playbackAllowedRef.current = false;
    recovery.stop();
    pendingPlayRef.current = false;
    if (autoplayTimerRef.current) { clearTimeout(autoplayTimerRef.current); autoplayTimerRef.current = null; }
    try { playerRef.current?.pause(); } catch {}
    isPlayingRef.current = false;
    userStartedRef.current = false;
    setIsPlaying(false);
    endStarting();
    releaseFeedVideoFocus(stopPlayback);
    releaseAudioFocus(stopPlayback);
  }, [endStarting, videoSession, recovery]);

  const startPlayback = useCallback(() => {
    if (!ownsPlayerRef.current()) return;
    if (!playerRef.current || !canPlay || !canStartVideo(playerRef.current)) return;
    try { stopActivePreview(); } catch {}
    requestFeedVideoFocus(stopPlayback);
    if (!shouldStartMuted()) requestAudioFocus(stopPlayback);
    playbackAllowedRef.current = true;
    // The player is a native shared object that expo-video releases when the
    // card scrolls off-screen. A deferred call (autoplay timer) can land after
    // release and throw "Cannot use shared object that was already released".
    try {
      const current = playerRef.current;
      applyVideoVolume(current, getVolume());
      recovery.start();
    } catch (error) {
      playbackLog.error("Video play request failed", error, { tokenId });
      stopPlayback();
      return;
    }
    isPlayingRef.current = true;
    setIsPlaying(true);
  }, [canPlay, videoUrl, tokenId, stopPlayback, recovery]);

  /**
   * Start loading immediately, but retain the intent until the native item is
   * ready. iOS loads its initial item asynchronously, so an early play() can
   * arrive before that item exists and must be repeated after readiness.
   */
  const flushPendingPlay = useCallback((readyEvent = false) => {
    if (!pendingPlayRef.current) return;
    if (readyEvent && !recovery.wanted) return;
    const p = playerRef.current;
    if (!p) return;
    // Seed mute from the shared cache the same way the old direct path did.
    try {
      const m = shouldStartMuted();
      p.muted = m;
      setIsMuted(m);
    } catch {}
    flushVideoPlayIntent(pendingPlayRef, readyEvent || p.status === "readyToPlay", startPlayback);
  }, [startPlayback, recovery]);

  // The clip's real size, for the box shape. An HLS ladder may list no tracks
  // at load and only report a size once a rendition is selected, so both
  // events feed it, plus whatever a handed-over player already knows.
  useEffect(() => {
    // A native track can report the coded size before rotation. Never let it
    // replace an upright size or start an unnecessary MP4 probe for that clip.
    if (!player || displayAspect) return;
    let cancelled = false;
    const commit = (ratio: number) => {
      if (cancelled || !ownsPlayerRef.current()) return;
      rememberVideoAspect(tokenId, ratio);
      setVideoSize((prev) => (prev && Object.is(prev.tokenId, tokenId) && Math.abs(prev.ratio - ratio) < 0.001 ? prev : { tokenId, ratio }));
    };
    const take = (size?: { width: number; height: number } | null) => {
      if (!size || !(size.width > 0) || !(size.height > 0) || !ownsPlayerRef.current()) return;
      const ratio = size.width / size.height;
      const fileUrl = mp4Url ?? videoUrl;
      if (Platform.OS !== 'web' && fileUrl && posterAspect && (ratio < 1) !== (posterAspect < 1)) {
        // Hold the measured poster shape until the display matrix resolves;
        // the encoded landscape size must not widen a rotated portrait clip.
        // Do not persist an unverified cover as a playback measurement.
        void videoQuarterTurn(fileUrl, size).then(rotated => {
          if (rotated !== null) commit(rotated ? 1 / ratio : ratio);
        });
      } else if (Platform.OS !== 'web' && fileUrl && !posterAspect && ratio > 1) {
        // No poster measured yet to contradict it, and a phone-shot portrait
        // clip (and its HLS ladder) still reports the sideways size. Committing
        // that boxed the clip at 16:9 mid-play; keep the current frame until
        // the file says which way up it is.
        void videoQuarterTurn(fileUrl, size).then(rotated => commit(rotated ? 1 / ratio : ratio));
      } else {
        commit(ratio);
      }
    };
    try { take((player as any).videoTrack?.size); } catch {}
    const subs: Array<{ remove: () => void }> = [];
    try { subs.push(player.addListener("videoTrackChange", ({ videoTrack }: any) => take(videoTrack?.size))); } catch {}
    try { subs.push(player.addListener("sourceLoad", ({ availableVideoTracks }: any) => take(availableVideoTracks?.[0]?.size))); } catch {}
    return () => { cancelled = true; subs.forEach((sub) => { try { sub.remove(); } catch {} }); };
  }, [player, tokenId, posterAspect, videoUrl, mp4Url, displayAspect]);

  useEffect(() => {
    if (!player) return;
    const endCover = clipEndCover(player, setAtEnd, () => ownsPlayerRef.current() && !postPageRef.current);
    const subs: Array<{ remove: () => void }> = [];
    try {
      subs.push(
        player.addListener("playingChange", ({ isPlaying: playing }) => {
          if (!ownsPlayerRef.current()) return;
          // Native readiness can arrive after another card claimed playback.
          if (playing && !playbackAllowedRef.current && !isPictureInPicturePlayer(player)) {
            try { player.pause(); } catch {}
            return;
          }
          isPlayingRef.current = playing;
          setIsPlaying(playing);
          if (playing) setAtEnd(false);
        })
      );
    } catch {}
    try {
      subs.push(player.addListener("playToEnd", () => { if (ownsPlayerRef.current() && !player.loop) setAtEnd(true); }));
    } catch {}
    try {
      subs.push(
        player.addListener("statusChange", ({ status, error }) => {
          if (!ownsPlayerRef.current()) return;
          setIsBuffering(status === "loading");
          if (status === "readyToPlay") {
            setVideoReady(true);
            if (player.duration > 0) setVideoDuration(player.duration);
            applyResume(player);
            // The deferred source has arrived; honour the intent that
            // attached it.
            flushPendingPlay(true);
          }
        })
      );
    } catch {}
    try {
      subs.push(
        player.addListener("timeUpdate", ({ currentTime: ct }: any) => {
          if (!ownsPlayerRef.current()) return;
          if (!scrubbingRef.current) {
            currentTimeRef.current = ct ?? 0;
            if (showControlsRef.current) setCurrentTime(ct ?? 0);
          }
          endCover.tick(ct);
          if (ct != null && captionsShownRef.current && getSubtitlesEnabled()) setCaptionPosMs(ct * 1000);
          if (ct != null && postPageRef.current && player.duration > 0) {
            patchPostStage(tokenIdRef.current, { progress: Math.min(1, Math.max(0, ct / player.duration)) });
          }
          if (ct != null) maybeSkipSegment(ct);
          if (ct != null && viewRecorderRef.current) {
            viewRecorderRef.current.onProgress(
              ct * 1000,
              player.duration > 0 ? player.duration * 1000 : undefined
            );
          }
        })
      );
    } catch {}
    try { if (ownsPlayerRef.current() && player.status === "readyToPlay") applyResume(player); } catch {}
    return () => { endCover.stop(); subs.forEach((s) => { try { s.remove(); } catch {} }); };
  }, [player, flushPendingPlay, maybeSkipSegment, stopPlayback, tokenId, applyResume]);

  // The other side of the same race: readiness landing before the intent, or a
  // source that was already attached when the intent was queued.
  useEffect(() => {
    if (videoReady) flushPendingPlay();
  }, [videoReady, sourceRequested, flushPendingPlay]);

  useEffect(() => {
    if (!canPlay || !isVisible) {
      if (!ownsPlayerRef.current() || postMediaIsTransferring(videoSession) || isPictureInPicturePlayer(playerRef.current)) return;
      if (autoplayTimerRef.current) { clearTimeout(autoplayTimerRef.current); autoplayTimerRef.current = null; }
      // Cleared before the source detaches so a readyToPlay event landing in
      // the same frame can't start a card that has already scrolled off.
      pendingPlayRef.current = false;
      if (isPlayingRef.current) stopPlayback();
      setHasStartedAutoplay(false);
      if (leaving) return;
      setSourceRequested(false);
      setVideoReady(false);
      setFirstFrameRendered(false);
      setAtEnd(false);
      setShowControls(false);
      userStartedRef.current = false;
      endStarting();
      clearHideTimer();
      return;
    }
    if (hasStartedAutoplay || leaving) return;
    // Released since this was drawn: the next pass has the new player.
    if (videoSession.value !== player) return;
    if (videoSession.userPaused || player.playing) return;
    // Visible, but the scroll position gave autoplay to another card. This one
    // stays mounted and tappable; it just does not start itself.
    if (!isAutoplayActive) return;
    // Data Saver: skip autoplay entirely, same as web's VideoCard lite-mode
    // guard. The card stays tappable — this only suppresses *auto* playback.
    if (holdAutoplay) return;
    // Settings → Appearance → Auto-play videos, mirroring web's AutoplayContext
    // gate in VideoCard. Same as Data Saver, this only suppresses *auto* play.
    if (!autoplayEnabled) return;
    // The card survived the settle delay, so submit autoplay now. A tap in
    // this window sets hasStartedAutoplay and cancels the timer.
    autoplayTimerRef.current = setTimeout(() => {
      if (isPlayingRef.current || !canPlay) return;
      autoStartRef.current = true;
      pendingPlayRef.current = true;
      setHasStartedAutoplay(true);
      setShowControls(true);
      startHideTimer();
      // Same treatment for autoplay: the card the feed settled on shows it is
      // loading instead of a play button that is about to vanish on its own.
      beginStarting();
      setSourceRequested(true);
      // The source may already be attached and ready — sourceRequested never
      // went false — in which case nothing else will carry this intent.
      flushPendingPlay();
    }, autoplaySettled ? 0 : AUTOPLAY_DELAY);
    return () => { if (autoplayTimerRef.current) { clearTimeout(autoplayTimerRef.current); autoplayTimerRef.current = null; } };
  }, [player, videoSession, canPlay, isVisible, leaving, isAutoplayActive, hasStartedAutoplay, holdAutoplay, autoplayEnabled, autoplaySettled, flushPendingPlay, clearHideTimer, startHideTimer, beginStarting, endStarting]);

  // Autoplay is exclusive: when the scroll hands it to another card, a card
  // that started ITSELF gives up the screen and its native player. One the
  // viewer deliberately tapped does not — their choice outranks where the list
  // happens to sit, and that is what lets the second video on screen be played
  // at all.
  //
  // Releasing the source here is what keeps the player count where it was
  // before visibility and autoplay were split: at most the autoplay target
  // plus whatever the viewer started by hand, rather than one per card the
  // scroll has passed. Resetting hasStartedAutoplay is what lets the card
  // autoplay again when the scroll comes back to it.
  useEffect(() => {
    if (!ownsPlayerRef.current() || postMediaIsTransferring(videoSession) || isPictureInPicturePlayer(playerRef.current)) return;
    if ((isAutoplayActive && autoplayEnabled) || userStartedRef.current) return;
    pendingPlayRef.current = false;
    if (isPlayingRef.current) stopPlayback();
    setHasStartedAutoplay(false);
    if (leaving) return;
    setSourceRequested(false);
    setVideoReady(false);
    setFirstFrameRendered(false);
    setAtEnd(false);
    endStarting();
  }, [isAutoplayActive, autoplayEnabled, leaving, stopPlayback, endStarting]);

  // Muted autoplay must not claim the session: on iOS a non-mixing category
  // stops whatever the viewer was listening to in another app.
  useEffect(() => {
    if (!isPlaying || isMuted) return;
    configureForBackgroundPlayback().catch(() => {});
    return () => { releaseBackgroundPlayback().catch(() => {}); };
  }, [isPlaying, isMuted]);

  useEffect(() => {
    return () => { if (autoplayTimerRef.current) clearTimeout(autoplayTimerRef.current); stopPlayback(); };
  }, [stopPlayback]);

  // A playing clip scrolled off the screen pauses, and carries on when it
  // scrolls back (Requests board: an unmuted Home video kept playing, sound
  // and all, after it had left the screen). The list's own visibility is
  // counted per row, and a tall row can still count as on screen when its
  // picture is not; this looks at the picture itself.
  const screenHeight = windowSize.height;
  useEffect(() => {
    if (postPage || !isVisible) { offscreenPausedRef.current = false; return; }
    const watchingForReturn = !isPlaying && offscreenPausedRef.current;
    if (!isPlaying && !watchingForReturn) return;
    const timer = setInterval(() => {
      const frame = videoFrameRef.current;
      if (!frame) return;
      frame.measureInWindow((_x, y, _w, h) => {
        if (!(h > 0)) return;
        const shown = Math.max(0, Math.min(y + h, screenHeight) - Math.max(y, 0)) / h;
        if (isPlayingRef.current && shown < OFFSCREEN_PAUSE_SHARE) {
          if (isPictureInPicturePlayer(playerRef.current)) return;
          offscreenPausedRef.current = true;
          stopPlayback();
        } else if (!isPlayingRef.current && offscreenPausedRef.current && shown >= OFFSCREEN_RESUME_SHARE) {
          offscreenPausedRef.current = false;
          startPlayback();
        }
      });
    }, OFFSCREEN_CHECK_MS);
    return () => clearInterval(timer);
  }, [postPage, isVisible, isPlaying, screenHeight, stopPlayback, startPlayback]);

  const handleVideoPress = useCallback((preserveAutoplay = false) => {
    if (!canPlay) { onPress(); return; }

    // Already loading from an earlier tap. Swallow the repeat rather than
    // re-queueing the same intent — this is the window where an impatient
    // second tap used to land, and treating it as a fresh press only churned
    // state while the source was still being prepared.
    if (isStartingRef.current && !isPlayingRef.current) return;

    // A tap on a playing clip pauses it and brings the controls up, the same
    // as a tap on the web card. Toggling only the controls here meant the
    // clip could not be stopped by touch at all: the centre pause button sat
    // underneath the full-size tap surface, so every tap on it just blinked
    // the overlay while the video kept going.
    if (isPlayingRef.current) {
      if (autoStartRef.current && !postPage) recordPause();
      videoSession.userPaused = true;
      stopPlayback();
      setShowControls(true);
      startHideTimer();
      return;
    }

    // A deliberate single tap keeps this card playing even when autoplay moves
    // on. Reversing the pause half of a double tap preserves the earlier
    // autoplay ownership instead of accidentally turning it into background
    // manual playback.
    cancelPause();
    userStartedRef.current = !preserveAutoplay;
    if (!preserveAutoplay) onUserStarted?.();
    // Before any of the state churn below: the viewer gets a spinner in the
    // same frame as their tap, so the press is acknowledged whether the source
    // still has to be fetched or is merely a few hundred ms from ready.
    // Skipped for a card that is already loaded and has drawn a frame — that
    // resumes in this tick, and a spinner would only flash for one frame on
    // every pause/resume.
    if (!(videoReady && firstFrameRendered)) beginStarting();
    // Submit play in this tick whether the source has buffered yet or not.
    // The spinner covers the wait for the native player's first frame.
    autoStartRef.current = preserveAutoplay;
    videoSession.userPaused = false;
    pendingPlayRef.current = true;
    setHasStartedAutoplay(true);
    setSourceRequested(true);
    flushPendingPlay();
    setShowControls(true);
    startHideTimer();
  }, [canPlay, onPress, stopPlayback, flushPendingPlay, clearHideTimer, startHideTimer, onUserStarted, beginStarting, videoReady, firstFrameRendered, postPage, recordPause, cancelPause]);

  // The post page's pinned mini player mirrors this player and can toggle it.
  const videoPressRef = useRef(handleVideoPress);
  videoPressRef.current = handleVideoPress;
  const stageToggle = useCallback(() => videoPressRef.current(), []);
  useEffect(() => {
    if (!postPage || tokenId == null) return;
    patchPostStage(tokenId, { playing: isPlaying, toggle: stageToggle });
  }, [postPage, tokenId, isPlaying, stageToggle]);

  const handleMediaSurfacePress = useCallback((event: GestureResponderEvent) => {
    if (onOpenViewer && !isContentGated) {
      // Opening the viewer can't be undone, so one tap waits a moment for a
      // second: two taps like the video, three love it, one opens it.
      if (!onTapReaction) {
        preparePostMediaNavigation(videoUrl);
        onOpenViewer();
        return;
      }
      const { locationX, locationY, pageX, pageY } = event.nativeEvent;
      if (surfaceTapTimerRef.current) clearTimeout(surfaceTapTimerRef.current);
      surfaceTapCountRef.current += 1;
      if (surfaceTapCountRef.current === 1) {
        preparePostMediaNavigation(videoUrl);
        surfaceTapTimerRef.current = setTimeout(() => {
          resetSurfaceTapSequence();
          onOpenViewer();
        }, TAP_GESTURE_WINDOW_MS);
        return;
      }
      if (surfaceTapCountRef.current === 2) {
        const reaction = doubleTapReaction();
        const atOnce = castsOnSecondTap(reaction);
        showTapReactionAnimation(reaction, locationX, locationY, pageX, pageY);
        if (atOnce) onTapReaction(reaction);
        surfaceTapTimerRef.current = setTimeout(() => {
          resetSurfaceTapSequence();
          if (!atOnce) onTapReaction(reaction);
        }, TAP_REACTION_RESOLUTION_MS);
        return;
      }
      resetSurfaceTapSequence();
      if (castsOnSecondTap(doubleTapReaction())) return;
      showTapReactionAnimation("love", locationX, locationY, pageX, pageY);
      onTapReaction("love");
      return;
    }
    if (!onTapReaction) {
      handleVideoPress();
      return;
    }

    const now = Date.now();
    const continuesGesture = continuesTapGesture(lastSurfaceTapRef.current, now);
    const { locationX, locationY, pageX, pageY } = event.nativeEvent;

    if (!continuesGesture || surfaceTapCountRef.current === 0) {
      resetSurfaceTapSequence();
      lastSurfaceTapRef.current = now;
      surfaceTapCountRef.current = 1;
      surfaceWasPlayingRef.current = isPlayingRef.current;
      surfaceWasUserStartedRef.current = userStartedRef.current;
      // Playback is reversible, so keep the primary gesture instant. Tap two
      // toggles it straight back before resolving the reaction.
      handleVideoPress();
      surfaceTapTimerRef.current = setTimeout(() => {
        surfaceTapTimerRef.current = null;
        surfaceTapCountRef.current = 0;
        lastSurfaceTapRef.current = 0;
      }, TAP_GESTURE_WINDOW_MS);
      return;
    }

    lastSurfaceTapRef.current = now;
    if (surfaceTapCountRef.current === 1) {
      surfaceTapCountRef.current = 2;
      if (surfaceTapTimerRef.current) clearTimeout(surfaceTapTimerRef.current);
      handleVideoPress(
        surfaceWasPlayingRef.current && !surfaceWasUserStartedRef.current,
      );
      const reaction = doubleTapReaction();
      const atOnce = castsOnSecondTap(reaction);
      showTapReactionAnimation(reaction, locationX, locationY, pageX, pageY);
      if (atOnce) onTapReaction(reaction);
      surfaceTapTimerRef.current = setTimeout(() => {
        surfaceTapTimerRef.current = null;
        if (surfaceTapCountRef.current !== 2) return;
        surfaceTapCountRef.current = 0;
        lastSurfaceTapRef.current = 0;
        if (!atOnce) onTapReaction(reaction);
      }, TAP_REACTION_RESOLUTION_MS);
      return;
    }

    resetSurfaceTapSequence();
    if (castsOnSecondTap(doubleTapReaction())) return;
    showTapReactionAnimation("love", locationX, locationY, pageX, pageY);
    onTapReaction("love");
  }, [onOpenViewer, videoUrl, isContentGated, stopPlayback, handleVideoPress, onTapReaction, resetSurfaceTapSequence, showTapReactionAnimation]);

  const holdSpeed = useHoldToSpeed(() => (ownsPlayerRef.current() ? playerRef.current : null));
  const holdHandlers = useMemo(() => ({ start: holdSpeed.start, end: holdSpeed.end }), [holdSpeed.start, holdSpeed.end]);
  const mediaTap = useTapOnlyPress(handleMediaSurfacePress, holdHandlers);

  // This card was a poster until a tap asked for it; the tap is honoured here,
  // now that the player exists to honour it.
  const startOnMountRef = useRef(startOnMount);
  useEffect(() => {
    if (!startOnMountRef.current) return;
    let playing = false;
    try { playing = player.playing; } catch {}
    if (!playing) handleVideoPress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A feed card that is not playing shows the feed's sound choice, so its
  // speaker never disagrees with the cards around it.
  const feedSound = useFeedSound();
  useEffect(() => {
    if (!postPage && !isPlayingRef.current && !pendingPlayRef.current) setIsMuted(!feedSound);
  }, [feedSound, postPage]);

  const handleToggleMute = useCallback(() => {
    if (!playerRef.current) return;
    const newMuted = !isMuted;
    playerRef.current.muted = newMuted;
    setIsMuted(newMuted);
    if (postPage) setMutedState(newMuted);
    else setFeedSound(!newMuted);
    if (!newMuted) requestAudioFocus(stopPlayback);
    else releaseAudioFocus(stopPlayback);
    
    startHideTimer(); // Reset the timer on paused clips too.
  }, [isMuted, postPage, stopPlayback, startHideTimer]);

  // The phone's volume-up key unmutes this card if it is the one playing.
  useVolumeUpUnmute(() => {
    const p = playerRef.current;
    if (!p || !p.playing || !p.muted) return;
    p.muted = false;
    setIsMuted(false);
    if (!postPage) setFeedSound(true);
    requestAudioFocus(stopPlayback);
  });

  // Held-and-dragged on the speaker. The device volume moves everything at
  // once, which is no use when one video is loud and the rest of the phone is
  // fine; this is the video's own level, and it persists the same way the
  // playback rate does.
  const volume = useMediaVolume();
  const [dubAvailable, setDubAvailable] = useState(false);
  const [dubVolumeOpen, setDubVolumeOpen] = useState(false);
  const [volumeAdjusting, setVolumeAdjusting] = useState(false);
  const volumeRef = useRef(volume);

  useEffect(() => {
    volumeRef.current = volume;
    try { if (playerRef.current) applyVideoVolume(playerRef.current, volume); } catch {}
  }, [volume, player]);

  const applyVolume = useCallback((next: number) => {
    const level = Math.max(0, Math.min(1, next));
    volumeRef.current = level;
    persistVolume(level);
    if (playerRef.current) applyVideoVolume(playerRef.current, level);

    // Dragging to the bottom is how you mute, and dragging off it is how you
    // come back — otherwise the icon and the level disagree.
    const shouldMute = level === 0;
    if (shouldMute !== isMuted) {
      setIsMuted(shouldMute);
      if (postPage) setMutedState(shouldMute);
      else setFeedSound(!shouldMute);
      if (playerRef.current) playerRef.current.muted = shouldMute;
      if (shouldMute) releaseAudioFocus(stopPlayback);
      else requestAudioFocus(stopPlayback);
    }
  }, [isMuted, postPage, stopPlayback]);

  const volumePanResponder = useFeedVolumeResponder({
    onHoldStart: () => {
      clearHideTimer();
      if (!dubAvailable) setVolumeAdjusting(true);
      // Muted, the slider is at the bottom whatever the stored level is.
      return isMuted ? 0 : volumeRef.current;
    },
    onVolume: (next) => { if (!dubAvailable) applyVolume(next); },
    onHoldRelease: () => { if (dubAvailable) setDubVolumeOpen(true); },
    onTap: handleToggleMute,
    onEnd: () => {
      setVolumeAdjusting(false);
      startHideTimer();
    },
  });

  // Feed autoplay pauses when the app is left; the post page keeps playing (PiP).
  useEffect(() => {
    if (!ownsVideo || !player) return;
    const keep = postPage || isPictureInPicturePlayer(player);
    player.staysActiveInBackground = keep;
    // Now Playing only for picture in picture here; sound sets it otherwise
    // (libs/backgroundVideoAudio). A muted player with it on stops other apps' music.
    if (isPictureInPicturePlayer(player)) player.showNowPlayingNotification = true;
  }, [player, ownsVideo, postPage]);

  const isLooping = useMediaLooping();
  useEffect(() => {
    if (ownsVideo) player.loop = isLooping;
  }, [player, ownsVideo, isLooping]);
  const [playbackRate, setPlaybackRate] = useState(() => getPlaybackRateFor(creator));
  // Whether a clip this view takes over mid-play goes on playing here.
  const carryOnRef = useRef({ allowed: false, start: startPlayback });
  carryOnRef.current = {
    allowed: canPlay && isVisible && (postPage || userStartedRef.current || (isAutoplayActive && autoplayEnabled && !holdAutoplay)),
    start: startPlayback,
  };
  useLayoutEffect(() => {
    if (!ownsVideo) return;
    playerRef.current = player;
    const carriesOn = !player.playing && takeReleasedPlaying(videoSession) && carryOnRef.current.allowed;
    if (carriesOn) carryOnRef.current.start();
    const playing = player.playing || carriesOn;
    playbackAllowedRef.current = playing;
    isPlayingRef.current = playing;
    setIsPlaying(playing);
    // Opened from a feed that played it silently: the sound comes on here,
    // unless the viewer muted it themselves.
    if (postPageRef.current && player.muted && !getCachedMuted()) {
      try { player.muted = false; } catch {}
    }
    // Back from Shorts or the post, which play with sound: a card that started
    // by itself goes on the way the feed was.
    if (!postPageRef.current && autoStartRef.current && !player.muted && shouldStartMuted()
      && !isPictureInPicturePlayer(player)) {
      try { player.muted = true; } catch {}
    }
    setIsMuted(player.muted);
    setPlaybackRate(player.playbackRate);
    currentTimeRef.current = player.currentTime;
    setCurrentTime(player.currentTime);
    setVideoDuration(player.duration);
    setVideoReady(player.status === 'readyToPlay');
    if (playing || videoSession.userPaused || player.currentTime > 0) {
      setSourceRequested(true);
      setHasStartedAutoplay(true);
    }
    if (playing) {
      requestFeedVideoFocus(stopPlayback);
      if (!player.muted) requestAudioFocus(stopPlayback);
    }
  }, [ownsVideo, player, videoSession, stopPlayback, shouldStartMuted]);

  const handleToggleLoop = useCallback(() => {
    if (!playerRef.current || !ownsPlayerRef.current()) return;
    const nextLoop = !playerRef.current.loop;
    playerRef.current.loop = nextLoop;
    persistLooping(nextLoop);
    startHideTimer();
  }, [startHideTimer]);

  const handleToggleSpeed = useCallback(() => {
    if (!playerRef.current) return;
    const currentSpeed = getPlaybackRateFor(creator);
    const nextSpeed = nextPlaybackRate(SPEED_LADDER, currentSpeed);
    playerRef.current.playbackRate = nextSpeed;
    setPlaybackRate(nextSpeed);
    // Remembered against the creator, so this channel opens at this rate next
    // time while the rest of the feed is unaffected.
    persistPlaybackRate(nextSpeed, creator);
    startHideTimer();
  }, [startHideTimer, creator]);

  const handleFullscreen = useCallback(() => {
    // From the ref, not state: state is only live while the controls are up.
    const time = currentTimeRef.current;
    const muted = isMuted;
    preparePostMediaNavigation(videoUrl);
    // Wide clips open sideways; full screen grows out of this box.
    const ratio = measuredAspect;
    const open = (from?: { x: number; y: number; width: number; height: number }) =>
      navigation.navigate(ScreenNames.FullscreenVideo as never, {
        videoUrl, downloadUrl: mp4Url, startTime: time, isMuted: muted, thumbnail,
        tokenId, isSignedIn, creatorUsername, downloadTitle, storyboard, soundtrackUrl,
        landscape: !!ratio && ratio > 1.05, from,
      } as never);
    const frame = videoFrameRef.current;
    if (!frame) { open(); return; }
    let sent = false;
    const fallback = setTimeout(() => { if (!sent) { sent = true; open(); } }, 120);
    frame.measureInWindow((x, y, width, height) => {
      if (sent) return;
      sent = true;
      clearTimeout(fallback);
      open(width > 0 && height > 0 ? { x, y, width, height } : undefined);
    });
  }, [isMuted, videoUrl, mp4Url, thumbnail, tokenId, isSignedIn, stopPlayback, navigation, creatorUsername, downloadTitle, storyboard, soundtrackUrl, measuredAspect]);

  // Video posts: the player's buttons are bare icons with a soft shadow,
  // mute in the top corner, with subtitles, speed, loop and picture in picture
  // beside fullscreen on the bottom play/countdown row.
  // The post page uses the same phone controls; tablets keep the glass row.
  // Anchor mute to the media corner unless card chrome reserves a top inset.
  const bareTop = bleed?.controlsTop ?? (bleed?.bottomInset ? bleed.topInset : 6);
  // Tell a card with chrome along the bottom when the player bar is up, so
  // that chrome lifts above it only then.
  const setBarUp = bleed?.setBarUp;
  const barUp = !hideControls && (splitControls || showControls);
  useEffect(() => {
    setBarUp?.(barUp);
  }, [setBarUp, barUp]);
  useEffect(() => {
    if (!setBarUp) return;
    return () => setBarUp(false);
  }, [setBarUp]);
  // That chrome takes the bottom-right corner the duration badge sat in.
  const chromeAtBottom = !!bleed?.bottomInset;
  const [captionControls, setCaptionControls] = useState<CaptionControls | null>(null);


  const handleSeek = useCallback(
    (ratio: number) => {
      if (!playerRef.current || videoDuration <= 0) return;
      const time = Math.max(0, Math.min(1, ratio)) * videoDuration;
      setAtEnd(false);
      playerRef.current.currentTime = time;
      currentTimeRef.current = time;
      setCurrentTime(time);
    },
    [videoDuration]
  );

  // A timestamp in the post's discussion seeks this player in place. The feed
  // may already own the element again by the time a tap arrives.
  useEffect(() => {
    if (!postPage || tokenId == null || !canPlay || !ownsVideo || !(videoDuration > 0) || !Number.isFinite(videoDuration)) return;
    const seek = (seconds: number) => {
      if (ownsPlayerRef.current() && seconds >= 0 && seconds < videoDuration) handleSeek(seconds / videoDuration);
    };
    patchPostStage(tokenId, { video: { duration: videoDuration, seek } });
    return () => patchPostStage(tokenId, { video: undefined });
  }, [postPage, tokenId, canPlay, ownsVideo, videoDuration, handleSeek]);

  const handleSeekCommit = useCallback(
    (ratio: number) => {
      handleSeek(ratio);
      scrubbingRef.current = false;
      setScrubbing(false);
      startHideTimer();
    },
    [handleSeek, startHideTimer],
  );

  const handleScrubStart = useCallback(() => {
    scrubbingRef.current = true;
    setScrubbing(true);
    setShowControls(true);
    clearHideTimer();
  }, [clearHideTimer]);

  const handleScrub = useCallback((ratio: number) => {
    // Preview locally; seeking the decoder on every move makes buffered
    // position updates fight the finger and repeatedly restarts loading.
    setCurrentTime(ratio * videoDuration);
  }, [videoDuration]);

  const handleScrubCancel = useCallback(() => {
    scrubbingRef.current = false;
    setScrubbing(false);
    setCurrentTime(currentTimeRef.current);
    startHideTimer();
  }, [startHideTimer]);

  // An RNGH gesture, not a PanResponder: the Home pager's page turn is an RNGH
  // pan and only ever yields to another RNGH handler, so a PanResponder scrub
  // dragged the page sideways instead of seeking. See useScrubGesture.
  const { onLayout: onSeekTrackLayout, gesture: seekGesture, touchGuard: seekTouchGuard } = useScrubGesture({
    onScrubStart: handleScrubStart,
    onScrub: handleScrub,
    onCommit: handleSeekCommit,
    onCancel: handleScrubCancel,
    enabled: videoDuration > 0,
    immediate: true,
  });

  const handleGatedOverlayPress = useCallback(() => {
    if (isPPVLocked) onPPVPress?.();
    else if (isHoldingsLocked) onLockPress?.();
    else if (isBountyLocked) onBountyPress?.();
    else if (isSubLocked) onSubscribePress?.();
  }, [isPPVLocked, isHoldingsLocked, isBountyLocked, isSubLocked, onPPVPress, onLockPress, onBountyPress, onSubscribePress]);

  const progressPercent = videoDuration > 0 ? (currentTime / videoDuration) * 100 : 0;

  const renderGatedOverlay = () => {
    const icons: { name: string; size: number }[] = [];
    const lines: string[] = [];

    if (isPPVLocked) {
      icons.push({ name: "Ticket", size: 24 });
      lines.push(t("copy.f298ff07e69b", { defaultValue: "Unlock for {{value1}} {{value2}}", value1: formatCompactNumber(ppvAmount), value2: ppvTokenLabel(ppvCurrency) }));
    }
    if (isHoldingsLocked) {
      icons.push({ name: "Lock", size: 24 });
      lines.push(t("copy.0aefe964b37e", { defaultValue: "Must hold {{value1}} {{value2}}", value1: formatCompactNumber(lockAmount), value2: ppvTokenLabel(lockCurrency) }));
    }
    if (isBountyLocked) {
      icons.push({ name: "Gift", size: 24 });
      lines.push(
        bountyAmount > 0
          ? t("copy.217ab5b17ca4", { defaultValue: "{{value1}} {{value2}} bounty", value1: formatCompactNumber(bountyAmount), value2: ppvTokenLabel(bountyCurrency, bountyAmount) })
          : t("copy.a3f2c40a6812", { defaultValue: "Earn rewards by engaging" }),
      );
    }

    // Subscribers only: the photo card already says so; a video said nothing
    // and sat there as a blurred still with no way in.
    if (isSubLocked && icons.length === 0) {
      icons.push({ name: "Star", size: 24 });
      lines.push(t("feedCard.subscribersOnly", { defaultValue: "Subscribers only" }));
      if (subLine) lines.push(subLine);
    }

    if (icons.length === 0) return null;

    return (
      <Pressable onPress={handleGatedOverlayPress} style={[styles.gatedOverlay, BARE_LAYER]}>
        {(isPPVLocked || isHoldingsLocked || isSubLocked) && <GateWatermarks />}
        <MediaShade color={GATED_SHADE} />
        <View style={icons.length > 1 ? styles.gatedIconRow : undefined}>
          {icons.map((ic, i) => (
            <View key={i} style={icons.length > 1 ? styles.gatedIconBox : styles.gatedIconBoxLarge}>
              <View style={styles.gatedIconOverlay} />
              <View>
                <Icon name={ic.name as any} size={icons.length > 1 ? 24 : 28} color="#fff" />
              </View>
            </View>
          ))}
        </View>
        {lines.map((line, i) => (
          <Text
            key={i}
            style={i === 0 ? [styles.gatedTitle, icons.length === 1 && { marginTop: 12 }] : styles.gatedSubtitle}
          >
            {line}
          </Text>
        ))}
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.container,
        {
          height: frameHeight,
          // Tablet portrait columns supply their width; other frames stay full width.
          width: frameWidth,
          maxWidth: "100%",
          alignSelf: "flex-start",
        },
        (isMinimal || postPage) && MINIMAL_MEDIA,
        (postPage || bleed) && POST_PAGE_MEDIA,
        roundPage && PAGE_FRAME_ROUND,
        pictureRound && PAGE_FRAME_CLEAR,
        sharedPoster && styles.sharedPosterPlayer,
      ]}
    >
      {!sharedPoster && (thumbnail ? (
        // SmartImage (expo-image), not RN Image: RN's has no disk cache and no
        // recycling key, so every time FlatList reused this cell the full-width
        // thumbnail was re-fetched and re-decoded on the way past — the biggest
        // single source of dropped frames while flinging a video feed.
        // `recyclingKey` tells expo-image the view is being reused for a
        // different source, so it drops the old bitmap instead of briefly
        // showing the previous card's thumbnail.
        <SmartImage
          source={{ uri: thumbnail }}
          style={[styles.thumbnail, pictureBottom > 0 && [styles.stripPicture, { bottom: pictureBottom }], pictureRound]}
          contentFit={posterFit}
          blurRadius={isPPVLocked ? 20 : undefined}
          recyclingKey={isPPVLocked ? `locked:${thumbnail}` : thumbnail}
          transition={0}
        />
      ) : (
        <View style={[styles.thumbnail, styles.noThumb]}>
          <Icon name="VideoOff" size={40} color="#666" />
        </View>
      ))}
      {openingPicture && (
        <ExpoImage source={openingPicture} contentFit="cover" transition={0} pointerEvents="none"
          style={[styles.thumbnail, pictureBottom > 0 && [styles.stripPicture, { bottom: pictureBottom }], pictureRound]} />
      )}

      {viewUp && (
        <View ref={videoFrameRef} collapsable={false} pointerEvents="none" style={pictureBox || pictureRound ? [styles.thumbnail, pictureBottom > 0 && [styles.stripPicture, { bottom: pictureBottom }], styles.videoClip, pictureRound] : StyleSheet.absoluteFill}>
        <PersistentVideoView
          key={viewRound}
          ref={videoViewRef}
          player={player}
          focusable={false}
          contentFit={pictureBox ? "fill" : videoFit}
          nativeControls={false}
          allowsPictureInPicture
          onPictureInPictureStart={() => onPictureInPictureChange?.(true)}
          onPictureInPictureStop={() => onPictureInPictureChange?.(false)}
          // Leaving the app only starts PiP from the post page, never from feed autoplay.
          startsPictureInPictureAutomatically={postPage && isPlaying}
          // Android defaults to a SurfaceView, which renders in its own window
          // layer and can punch through / appear on top of other feed cards
          // while scrolling and recycling. A TextureView renders inside the
          // normal view hierarchy, so it respects z-order and clipping.
          surfaceType="textureView"
          onFirstFrameRender={() => { setFirstFrameRendered(true); recovery.progress(); }}
          style={[pictureBox ?? (pictureRound ? StyleSheet.absoluteFill : [styles.thumbnail, pictureBottom > 0 && [styles.stripPicture, { bottom: pictureBottom }]]), { opacity: clipShowing ? 1 : 0 }]}
        />
        </View>
      )}

      {playbackPhase === 'failed' && canPlay && (
        <View style={[styles.statusOverlay, { zIndex: 20 }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('player.retry')}
            style={styles.retryButton} onPress={() => handleVideoPress()}>
            <Icon name="RotateCcw" size={18} color="#fff" />
            <Text style={styles.retryButtonText}>{t('player.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {isProcessing && (
        <View style={styles.statusOverlay}>
          <TranscodingStatus tokenId={tokenId} isOwner={!!isOwner} />
        </View>
      )}

      {isFailed && (
        <View style={styles.statusOverlay}>
          {retryState === "queued" ? (
            <>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={styles.statusText}>{t("player.retryQueued")}</Text>
            </>
          ) : (
            <>
              <Icon name="TriangleAlert" size={28} color="#fff" />
              <Text style={styles.statusText}>{t("player.processingFailed")}</Text>
              {isOwner && (
                <>
                  <Text style={styles.statusHintText}>{t("player.retryHint")}</Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={t("player.retry")}
                    onPress={handleRetryTranscode}
                    disabled={retryState === "sending"}
                    style={styles.retryButton}
                  >
                    {retryState === "sending" ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Icon name="RotateCcw" size={14} color="#fff" />
                    )}
                    <Text style={styles.retryButtonText}>
                      {retryState === "sending" ? t("player.retrying") : t("player.retry")}
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}
        </View>
      )}

      {isContentGated && renderGatedOverlay()}
      {onPpvPreviewPress && <PpvPreviewButton onPress={onPpvPreviewPress} />}

      {isBounty && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("bounty.detailsLabel")}
          onPress={onBountyPress}
          activeOpacity={0.75}
          style={[styles.bountyPill, edgeToEdge && { left: MINIMAL_EDGE }, bleed && { top: bleed.topInset }, onBack && { top: bareTop + 38 }]}
        >
          <Image
            source={require("../../assets/web-icons/dehub-coin.png")}
            style={styles.bountyPillCoin}
            resizeMode="contain"
            accessibilityLabel={tokensWord(bountyAmount)}
          />
          <Text style={styles.bountyPillText}>
            {formatCompactNumber(bountyAmount)}{afterCoin(bountyCurrency)}
          </Text>
        </TouchableOpacity>
      )}

      {onBack && !hideControls && (
        <Animated.View
          pointerEvents={canPlay && !showControls ? "none" : "box-none"}
          style={[styles.mediaBack, { top: bareTop, opacity: canPlay ? controlsOpacity : 1 }]}
        >
          <Pressable onPress={onBack} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("common.goBack")} style={styles.bareButton}>
            <View style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}><BareIcon name="ArrowLeft" /></View>
          </Pressable>
        </Animated.View>
      )}

      {!hideControls && !isContentGated && !isProcessing && !isFailed && (
        <>
          {/* The video tap target is a sibling behind the controls. Nesting the
              timeline inside it let a seek bubble into play/pause, and made the
              whole media box too eager to claim vertical feed flicks. */}
          {feedPreview && onTapReaction ? (
            <PostTapSurface resetKey={String(tokenId ?? videoUrl)} immediatePress style={StyleSheet.absoluteFill}
              onPress={() => { preparePostMediaNavigation(videoUrl); onOpenViewer?.(); }}
              onHold={holdSpeed.start} onHoldEnd={holdSpeed.end} holdDelayMs={HOLD_SPEED_DELAY_MS}
              onReaction={onTapReaction} accessibilityLabel={t("audioPost.play")}>
              {null}
            </PostTapSurface>
          ) : (
            <Pressable {...mediaTap} style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={t(isPlaying ? "audioPost.pause" : "audioPost.play")} />
          )}
          <HoldSpeedPill visible={holdSpeed.held} style={{ top: bareTop + 6 }} />
          {feedPreview && (
            // Tap mutes; press and hold, then drag up or down, sets the level,
            // the same gesture as the speaker on the post page's control row.
            <View hitSlop={8} {...volumePanResponder.panHandlers}
              style={[styles.previewMute, { top: bareTop }]}
              accessible accessibilityRole="button" accessibilityLabel={t(isMuted ? 'common.unmute' : 'common.mute')}
              accessibilityActions={[{ name: 'activate' }, { name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={event => {
                const action = event.nativeEvent.actionName;
                if (action === 'activate') handleToggleMute();
                else if (action === 'increment') applyVolume((isMuted ? 0 : volumeRef.current) + 0.1);
                else if (action === 'decrement') applyVolume((isMuted ? 0 : volumeRef.current) - 0.1);
              }}>
              <BareIcon name={isMuted ? 'VolumeX' : 'Volume2'} plain />
              {volumeAdjusting && <VolumeLevelTrack level={isMuted ? 0 : volume} style={styles.previewVolumeTrack} />}
            </View>
          )}
          {!feedPreview && !splitControls && !isStarting && (!isPlaying || showControls) && (
            <Animated.View style={[styles.centreButton, splitControls && { marginTop: -28 - VIDEO_CONTROL_STRIP_HEIGHT / 2 }, { opacity: isPlaying ? controlsOpacity : 1 }]}>
              <Pressable onPress={() => handleVideoPress()} style={styles.centreTransport}
                accessibilityRole="button" accessibilityLabel={t(isPlaying ? "audioPost.pause" : "audioPost.play")}>
                <BareIcon name={isPlaying ? "Pause" : "Play"} size={32} />
              </Pressable>
            </Animated.View>
          )}
          {bareControls && (
            <VideoScrubZone
              enabled={videoDuration > 0}
              opacity={stripOpacity}
              showControls
              plainStrip
              stripHeight={stripHeight}
              label={t("player.progress")}
              progress={progressPercent}
              onStart={handleScrubStart}
              onScrub={handleScrub}
              onCommit={handleSeekCommit}
              onCancel={handleScrubCancel}
            >
                <View pointerEvents="box-none" style={[styles.bareBottomRow, compactStrip && styles.compactBottomRow]}>
                  <View style={[styles.stripTransport, compactStrip && styles.compactTransport]}>
                    <VideoScrubButton style={styles.bareButton} onPress={() => handleVideoPress()}
                      accessibilityRole="button" accessibilityLabel={t(isPlaying ? 'audioPost.pause' : 'audioPost.play')}>
                      <BareIcon name={isPlaying ? 'Pause' : 'Play'} plain />
                    </VideoScrubButton>
                    <View style={styles.bareButton} {...volumePanResponder.panHandlers}
                      accessibilityRole="button" accessibilityLabel={t(isMuted ? 'common.unmute' : 'common.mute')}
                      accessibilityActions={dubAvailable ? [{ name: 'longpress', label: t('dub.audio') }] : undefined}
                      onAccessibilityAction={event => { if (dubAvailable && event.nativeEvent.actionName === 'longpress') setDubVolumeOpen(true); }}>
                      <BareIcon name={isMuted ? 'VolumeX' : 'Volume2'} plain />
                      {volumeAdjusting && <View style={[styles.volumeTrack, { top: -108 }]} pointerEvents="none">
                        <View style={styles.volumeTrackInner}><View style={[styles.volumeFill, { height: `${Math.round((isMuted ? 0 : volume) * 100)}%` }]} /></View>
                      </View>}
                    </View>
                    {frameWidth >= 300 && (postPage && tokenId != null && canPlay && ownsVideo ? (
                      // On the post page the time is a button: it starts a reply at this moment.
                      <VideoScrubButton style={styles.timeTagButton}
                        onPress={() => { tagVideoTime(tokenId, currentTimeRef.current); startHideTimer(); }}
                        accessibilityRole="button" accessibilityLabel={t('player.tagTimeInReply')}>
                        <MediaControlLabel style={[styles.timeText, styles.bareTime]}>{formatTime(Math.max(0, Math.ceil(videoDuration - currentTime)))}</MediaControlLabel>
                      </VideoScrubButton>
                    ) : <MediaControlLabel style={[styles.timeText, styles.bareTime]}>{formatTime(Math.max(0, Math.ceil(videoDuration - currentTime)))}</MediaControlLabel>)}
                  </View>
                  {!compactStrip && <View pointerEvents="none" style={{ flex: 1 }} />}
                {tokenId != null && (
                  <VideoScrubButton
                    onPress={() => { captionControls?.openLanguages(); startHideTimer(); }}
                    disabled={!captionControls}
                    hitSlop={{ top: 4, bottom: 0, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={t("subtitles.title")}
                    accessibilityState={{ selected: captionControls?.enabled ?? false, busy: captionControls?.loading ?? false }}
                    style={styles.bareButton}
                  >
                    <BareIcon name="Captions" plain active={captionControls?.enabled ?? false} />
                  </VideoScrubButton>
                )}
                <VideoScrubButton
                  onPress={handleToggleSpeed}
                  hitSlop={{ top: 6, bottom: 0, left: 0, right: 0 }}
                  accessibilityRole="button"
                  accessibilityLabel={t("player.playbackSpeed")}
                  style={styles.bareSpeed}
                >
                  <MediaControlLabel style={styles.bareSpeedText}>{playbackRate}x</MediaControlLabel>
                </VideoScrubButton>
                <VideoScrubButton
                  onPress={handleToggleLoop}
                  hitSlop={{ top: 4, bottom: 0, left: 4, right: 4 }}
                  accessibilityRole="button"
                  accessibilityLabel={t("player.toggleLoop")}
                  accessibilityState={{ selected: isLooping }}
                  style={styles.bareButton}
                >
                  <BareIcon name="Repeat" active={isLooping} plain />
                </VideoScrubButton>
                {pipSupported() && (
                  <VideoScrubButton
                    onPress={() => {
                      videoViewRef.current?.startPictureInPicture().catch(() => toastInfo(t("player.pipUnavailable")));
                    }}
                    hitSlop={{ top: 4, bottom: 0, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={t("player.pictureInPicture")}
                    style={styles.bareButton}
                  >
                    <BareIcon name="PictureInPicture2" plain />
                  </VideoScrubButton>
                )}
                  <VideoScrubButton
                    onPress={handleFullscreen}
                    hitSlop={{ top: 4, bottom: 0, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={t("common.fullscreen")}
                    style={styles.bareButton}
                  >
                    <BareIcon name="Maximize" plain />
                  </VideoScrubButton>
                </View>
            </VideoScrubZone>
          )}
          {/* The frame under the finger while scrubbing. The feed and post-page
              player never had it, only fullscreen and Shorts did, so a scrub
              here showed a preview or not depending on which player it was. */}
          {bareControls && (
            <StoryboardPreview
              storyboard={seekStoryboard}
              fraction={videoDuration > 0 ? currentTime / videoDuration : 0}
              duration={videoDuration}
              trackWidth={frameWidth}
              visible={scrubbing}
              bottom={stripHeight + 8}
              timeOnly
            />
          )}
        </>
      )}

      {!!soundtrackUrl && !!soundtrackTitle && !isContentGated && (
        <SoundtrackChip
          title={soundtrackTitle}
          creator={soundtrackCreator}
          onPress={onSoundtrackPress}
          style={{ position: "absolute", left: 8, bottom: (splitControls ? stripHeight + 8 : 8) + (bleed?.bottomInset ?? 0), zIndex: 10 }}
        />
      )}

      {/* Subtitles with a language picker. Outside the controls block so the
          captions stay on screen when the chrome hides. */}
      {!feedPreview && !hideControls && tokenId != null && !isContentGated && ownsVideo && (
        <CaptionOverlay
          tokenId={tokenId}
          positionMs={captionPosMs}
          controlsVisible={splitControls || showControls}
          bottomOffset={Math.max(
            (splitControls ? stripHeight + 16 : showControls ? 56 : 16) + (bleed?.bottomInset ?? 0),
            // A letterboxed picture: on its own lower edge, not in the bars.
            videoFit === "contain" && measuredAspect && measuredAspect > 0
              ? (splitControls ? stripHeight : 0) + Math.max(0, (pictureHeight - Math.min(pictureHeight, frameWidth / measuredAspect)) / 2) + 12
              : 0,
          )}
          player={player}
          isPlaying={isPlaying}
          hideButton={bareControls}
          onControls={bareControls ? setCaptionControls : undefined}
          onDubAvailableChange={setDubAvailable}
        />
      )}

      <WhenOpened open={dubVolumeOpen && dubAvailable}>
        {() => (
          <DubVolumeSheet visible={dubVolumeOpen && dubAvailable} onClose={() => setDubVolumeOpen(false)}
            muted={isMuted || volume === 0} onToggleMute={() => { if (volume === 0) applyVolume(0.8); else handleToggleMute(); }}
            onUnmute={() => { if (isMuted || volume === 0) applyVolume(volume || 0.8); }} />
        )}
      </WhenOpened>

      {tapAnimReaction && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: tapAnimPos.x,
            top: tapAnimPos.y,
            width: 64,
            height: 64,
            zIndex: 100,
          }}
        >
          <Animated.View
            style={{
              position: "absolute",
              width: 64,
              height: 64,
              alignItems: "center",
              justifyContent: "center",
              opacity: tapAnimProgress.interpolate({
                inputRange: [0, 0.18, 0.68, 1],
                outputRange: [1, 1, 0.96, 0],
              }),
              transform: [
                {
                  translateY: tapAnimProgress.interpolate({
                    inputRange: [0, 0.2, 0.68, 1],
                    outputRange: [6, 0, -2, -12],
                  }),
                },
                {
                  scale: tapAnimProgress.interpolate({
                    inputRange: [0, 0.2, 0.42, 1],
                    outputRange: [0.76, 1.08, 1, 0.92],
                  }),
                },
              ],
            }}
          >
            {tapAnimReaction !== "love" && tapAnimReaction !== "like" ? (
              <Text style={{ fontSize: 54, lineHeight: 64 }}>{reactionMeta(tapAnimReaction).emoji}</Text>
            ) : (
              <Icon
                name="Heart"
                size={tapAnimReaction === "love" ? 72 : 64}
                color={tapAnimReaction === "love" ? "#F43F5E" : "#0EA5E9"}
                fill={tapAnimReaction === "love" ? "#F43F5E" : "#0EA5E9"}
              />
            )}
          </Animated.View>

          {tapAnimReaction === "love" && LOVE_BLOOM.map((spark, index) => (
            <Animated.View
              key={index}
              style={{
                position: "absolute",
                left: 32 - spark.size / 2,
                top: 32 - spark.size / 2,
                opacity: tapAnimProgress.interpolate({
                  inputRange: [0, 0.16, 0.72, 1],
                  outputRange: [0, 0.9, 0.72, 0],
                }),
                transform: [
                  {
                    translateX: tapAnimProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, spark.x],
                    }),
                  },
                  {
                    translateY: tapAnimProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, spark.y],
                    }),
                  },
                  {
                    scale: tapAnimProgress.interpolate({
                      inputRange: [0, 0.24, 1],
                      outputRange: [0.55, 1, 0.7],
                    }),
                  },
                ],
              }}
            >
              <Icon name="Heart" size={spark.size} color="#FB7185" fill="#FB7185" />
            </Animated.View>
          ))}
        </View>
      )}

      {stalled && stallShown && (
        <View style={styles.bufferingOverlay}>
          <View style={styles.spinnerContainer}>
            <Spinner size={32} />
          </View>
        </View>
      )}

      {/* The length before playback, in the feed and on the post page; once
          the video plays the control strip shows the time left. */}
      {!bareControls && !hideControls && !chromeAtBottom && !isContentGated && duration && !isPlaying && (
        <View style={[styles.durationBadge, edgeToEdge && { right: MINIMAL_EDGE }]}>
          <Text style={styles.durationText}>{duration}</Text>
        </View>
      )}

      {!hideControls && !chromeAtBottom && isContentGated && duration && (
        <View style={[styles.durationBadge, edgeToEdge && { right: MINIMAL_EDGE }]}>
          <Text style={styles.durationText}>{duration}</Text>
        </View>
      )}
    </View>
  );
};

// Tints for the layers that cover the whole picture.
const PLAY_SHADE = "rgba(0,0,0,0.2)";
const GATED_SHADE = "rgba(0,0,0,0.3)";

// A layer that covers the whole picture draws its tint from a plain view under
// it, not as the pressable's own fill: the theme pass that styles neutral
// pressables as buttons (libs/jsx/controls.js) would otherwise give it the
// theme's control frame, a rounded border inside the picture in every theme.
const BARE_LAYER = { backgroundColor: "transparent" } as const;

/**
 * A white glyph straight on the picture. The shadow is a dark, heavier copy
 * of the glyph underneath, which reads on bright frames on every platform
 * (Android draws no shadow for a view without a fill); iOS adds a soft one.
 * Nothing here has a fill, so the theme's control paint leaves it alone.
 */
const MediaShade: React.FC<{ color: string }> = ({ color }) => (
  <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color }]} />
);

// Player chips sit on top of the video: opaque, or the frame behind them
// reads through the icons. expo-blur does not blur on Android at all.
const CONTROL_FILL = "#1D1F21";

// Minimal theme: edge to edge, square, on the page's own black.
const MINIMAL_MEDIA = { borderRadius: 0, backgroundColor: "#000" } as const;
// Post page: the media is the top of the screen, so no gap above it.
const POST_PAGE_MEDIA = { marginTop: 0 } as const;
// Post page outside the square themes: the feed's corners (FEED_BENTO_RADIUS).
const PAGE_FRAME_ROUND = { borderRadius: 12 } as const;
const PAGE_PICTURE_ROUND = { borderRadius: 12, overflow: "hidden" } as const;
// System Light: the frame is clear, so the page shows around the rounded picture, not black.
const PAGE_FRAME_CLEAR = { backgroundColor: "transparent" } as const;
// Edge-to-edge media puts its controls on the screen edge, where Android's
// back gesture lives. Web pushes them in the same way (index.css, minimal).
const MINIMAL_EDGE = 16;

/**
 * A video post that cannot play yet. Only its creator is shown one (the API
 * holds it back from everyone else): "Transcoding 42%", a bar, and a line
 * saying nobody else sees it until it plays.
 */
function TranscodingStatus({ tokenId, isOwner }: { tokenId?: number | string; isOwner: boolean }) {
  const { t } = useTranslation();
  const progress = useVideoProcessingProgress(tokenId);
  const percent = typeof progress === "number" ? Math.max(0, Math.min(99, Math.round(progress))) : 0;
  return (
    <View style={styles.transcodingBox} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent || undefined }}>
      <View style={styles.transcodingRow}>
        <ActivityIndicator size="small" color="#fff" />
        <Text style={styles.transcodingTitle}>
          {t("player.transcoding")}
          {percent > 0 ? ` ${percent}%` : ""}
        </Text>
      </View>
      <View style={styles.transcodingTrack}>
        <View style={[styles.transcodingFill, { width: `${percent > 0 ? Math.max(4, percent) : 30}%`, opacity: percent > 0 ? 1 : 0.6 }]} />
      </View>
      {isOwner && <Text style={styles.statusHintText}>{t("player.transcodingOnlyYou")}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  // Every box sets its own width and height from the clip's shape. No
  // aspectRatio here: Yoga sizes the cross axis from aspectRatio over an
  // explicit width, which stretched portrait clips to full card width with
  // grey side panels.
  container: {
    width: "100%",
    backgroundColor: "#27272a",
    borderRadius: 8,
    overflow: "hidden",
    marginTop: 0,
  },
  thumbnail: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  videoClip: { overflow: 'hidden' },
  sharedPosterPlayer: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
  stripPicture: { bottom: VIDEO_CONTROL_STRIP_HEIGHT, height: undefined },
  stripTransport: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  compactBottomRow: { flexWrap: 'wrap', justifyContent: 'space-between' },
  compactTransport: { width: '100%' },
  noThumb: {
    backgroundColor: "#27272a",
    alignItems: "center",
    justifyContent: "center",
  },
  statusOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    gap: 8,
    paddingHorizontal: 24,
  },
  transcodingBox: { width: "70%", maxWidth: 240, alignItems: "center", gap: 8 },
  transcodingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  transcodingTitle: { color: "#fff", fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  transcodingTrack: { width: "100%", height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.25)" },
  transcodingFill: { height: "100%", borderRadius: 2, backgroundColor: "#fff" },
  statusText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "500",
    textAlign: "center",
  },
  statusHintText: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11,
    textAlign: "center",
  },
  retryButton: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  retryButtonText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "500",
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: PLAY_SHADE,
  },
  centreButton: {
    position: "absolute",
    top: "50%",
    left: "50%",
    marginTop: -28,
    marginLeft: -28,
    width: 56,
    height: 56,
  },
  centreTransport: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  glassPlayButton: {
    width: 56,
    height: 56,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  glassButton: {
    width: 32,
    height: 32,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  bareRow: {
    position: "absolute",
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  mediaBack: {
    position: "absolute",
    left: 8,
    zIndex: 10,
  },
  previewMute: {
    position: "absolute",
    right: 6,
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 30,
  },
  // Drops below the corner speaker, centred under its 40pt box.
  previewVolumeTrack: {
    top: 44,
    left: 4,
  },
  bareButton: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  bareSpeed: {
    minWidth: 44,
    height: 32,
    paddingHorizontal: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  bareSpeedText: {
    color: "#FFFFFF",
    fontFamily: "Manrope_700Bold",
    fontSize: 18,
    lineHeight: 18,
    fontWeight: "normal",
    includeFontPadding: false,
    textAlign: "center",
    textAlignVertical: "center",
    transform: [{ translateY: 1 }],
    fontVariant: ["tabular-nums"],
  },
  // Sized like the speed button: VideoScrubButton's touch area fills this box.
  timeTagButton: {
    minWidth: 48,
    height: 32,
  },
  bareTime: {
    minWidth: 36,
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  bareBottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  bareBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    marginBottom: 0,
  },
  bareVolumeTrack: { left: 0 },
  volumeTrack: {
    position: "absolute",
    top: 36,
    left: 0,
    width: 32,
    height: 104,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  volumeTrackInner: {
    width: 4,
    height: 84,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.3)",
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  volumeFill: {
    width: "100%",
    backgroundColor: "#fff",
    borderRadius: 2,
  },
  glassOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: CONTROL_FILL,
  },
  controlsContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "space-between",
  },
  topControls: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
    padding: 8,
  },
  bottomControls: {
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  timeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "500",
    textAlign: "center",
    minWidth: 28,
  },
  progressTrack: {
    flex: 1,
    height: Platform.OS === "android" ? 48 : 32,
    justifyContent: "center",
  },
  progressTrackInner: {
    height: 4,
    backgroundColor: "rgba(255,255,255,0.3)",
    borderRadius: 2,
    overflow: "visible",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#fff",
    borderRadius: 2,
  },
  progressThumb: {
    position: "absolute",
    top: -4,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 3,
  },
  bufferingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  spinnerContainer: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  durationBadge: {
    position: "absolute",
    bottom: 8,
    right: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    zIndex: 10,
  },
  durationText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "500",
  },
  gatedOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: GATED_SHADE,
    alignItems: "center",
    justifyContent: "center",
  },
  gatedIconRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  gatedIconBox: {
    width: 56,
    height: 56,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  gatedIconBoxLarge: {
    width: 64,
    height: 64,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  gatedIconOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: CONTROL_FILL,
  },
  gatedTitle: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 4,
  },
  gatedSubtitle: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12,
  },
  bountyPill: {
    position: "absolute",
    top: 8,
    left: 8,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  bountyPillCoin: {
    width: 16,
    height: 16,
  },
  bountyPillText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },
});

const FeedVideoPlayerActive = memo(FeedVideoPlayerComponent);

/**
 * What an off-screen card renders instead of the player.
 *
 * expo-video builds an ExoPlayer inside `useVideoPlayer` whether or not it has
 * a source — `useVideoPlayer(cond ? url : null)` saves the buffers, not the
 * player. A feed keeps a render window of several rows, so every row in it
 * held a player even with autoplay off, and on a mid-range Android that heap
 * is what ran out. Rows the feed has not marked visible now render this: the
 * same box, the same thumbnail, the same duration badge, and no player at all.
 * The full component mounts the moment the row scrolls into view.
 */
const FeedVideoPoster: React.FC<Pick<FeedVideoPlayerProps, "isPPVLocked" | "tokenId" | "storedAspect" | "storedAspectShown" | "thumbnail" | "duration" | "hideControls" | "onPress" | "postPage" | "inlinePostCard" | "onBack" | "isVisible" | "onTapReaction" | "inlineWidth" | "pictureRef"> & { feedPreview?: boolean; startsItself?: boolean; active?: boolean; onUnmute?: () => void; children?: React.ReactNode }> = memo(
  ({ isPPVLocked, tokenId, storedAspect, storedAspectShown, thumbnail, duration, hideControls, onPress, onTapReaction, postPage = false, inlinePostCard = false, onBack, feedPreview = false, startsItself = false, isVisible, active = false, onUnmute, children, inlineWidth, pictureRef }) => {
    const { t } = useTranslation();
    const measuredAspect = useMediaAspect(thumbnail, tokenId, THIN_MIN_RATIO, storedAspect, storedAspectShown);
    const posterAspect = getMeasuredMediaAspect(thumbnail) ?? storedAspect ?? null;
    const mediaAspect = useFeedFrameAspect(`video:${tokenId ?? thumbnail}`, measuredAspect, isVisible, !postPage,
      posterAspect == null ? undefined : measuredAspect);
    const { isMinimal: minimalTheme, isLight } = useAppTheme();
    const bleed = useFeedBleed();
    const isMinimal = minimalTheme || !!bleed;
    const edgeToEdge = isMinimal || postPage;
    const windowSize = useUprightWindow();
    const lineGain = useFeedLineMode() ? 2 * FEED_LINE_SIDE_GAIN : 0;
    const splitControls = !hideControls && !feedPreview;
    const feedSound = useFeedSound();
    const frameWidth = inlineWidth ?? mediaBoxWidth(windowSize, isMinimal, mediaAspect, postPage, splitControls, lineGain);
    const stripHeight = controlStripHeight(frameWidth);
    const { frameHeight, pictureHeight, pictureBottom } = feedVideoHeights(
      frameWidth, mediaAspect, inlineWidth && !inlinePostCard ? null : postPageMaxHeightFor(windowSize.height),
      splitControls ? stripHeight : 0, !inlinePostCard || active,
    );
    const posterFit = feedVideoFit(windowSize.width, postPage, posterAspect, frameWidth, pictureHeight, inlinePostCard);
    const mediaTap = useTapOnlyPress(() => onPress());
    const radius = isMinimal ? 0 : postPage ? PAGE_FRAME_ROUND.borderRadius : styles.container.borderRadius;
    useLayoutEffect(() => {
      if (pictureRef) Object.assign(pictureRef.current, { radius, bottom: pictureBottom, cover: { aspect: measuredAspect, fit: posterFit } });
    }, [pictureRef, radius, pictureBottom, measuredAspect, posterFit]);
    const setFrame = useCallback((frame: View | null) => {
      if (pictureRef) pictureRef.current.frame = frame;
    }, [pictureRef]);
    return (
      <View
        ref={setFrame}
        collapsable={false}
        style={[
          styles.container,
          {
            height: frameHeight,
            width: frameWidth,
            maxWidth: "100%",
            alignSelf: "flex-start",
          },
          (isMinimal || postPage) && MINIMAL_MEDIA,
          (postPage || bleed) && POST_PAGE_MEDIA,
          postPage && !isMinimal && PAGE_FRAME_ROUND,
          postPage && !isMinimal && isLight && PAGE_FRAME_CLEAR,
        ]}
      >
        {thumbnail ? (
          <SmartImage
            source={{ uri: thumbnail }}
            style={[styles.thumbnail, pictureBottom > 0 && [styles.stripPicture, { bottom: pictureBottom }], postPage && !isMinimal && isLight && PAGE_PICTURE_ROUND]}
            contentFit={posterFit}
            blurRadius={isPPVLocked ? 20 : undefined}
            recyclingKey={isPPVLocked ? `locked:${thumbnail}` : thumbnail}
            transition={0}
          />
        ) : (
          <View style={[styles.thumbnail, styles.noThumb]}>
            <Icon name="VideoOff" size={40} color="#666" />
          </View>
        )}
        {children}
        {!active && !hideControls && (feedPreview && onTapReaction ? (
          <PostTapSurface resetKey={String(tokenId ?? thumbnail)} immediatePress style={[styles.playOverlay, BARE_LAYER]}
            onPress={onPress} onReaction={onTapReaction} accessibilityLabel={t("audioPost.play")}>
            {null}
          </PostTapSurface>
        ) : (
          // A feed preview has no play button: it autoplays, or with autoplay
          // off stays a still that opens the viewer when tapped.
          <Pressable {...mediaTap} style={[styles.playOverlay, BARE_LAYER]} accessibilityRole="button" accessibilityLabel={t("audioPost.play")}>
            {!feedPreview && !startsItself && <View pointerEvents="none"><BareIcon name="Play" size={32} /></View>}
          </Pressable>
        ))}
        {/* Feed previews keep the unmute button in the corner before the
            player mounts too, so it never pops in once autoplay starts. */}
        {!active && feedPreview && !hideControls && onUnmute && (
          <Pressable onPress={onUnmute} hitSlop={8}
            style={[styles.previewMute, { top: bleed?.controlsTop ?? (bleed?.bottomInset ? bleed.topInset : 6) }]}
            accessibilityRole="button" accessibilityLabel={t(feedSound ? 'common.mute' : 'common.unmute')}>
            <BareIcon name={feedSound ? "Volume2" : "VolumeX"} plain />
          </Pressable>
        )}
        {!active && onBack && !hideControls && (
          <Pressable onPress={onBack} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("common.goBack")} style={[styles.mediaBack, styles.bareButton, { top: 6 }]}>
            <View style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}><BareIcon name="ArrowLeft" /></View>
          </Pressable>
        )}
        {!active && !hideControls && duration ? (
          <View style={[styles.durationBadge, edgeToEdge && { right: MINIMAL_EDGE }]}>
            <Text style={styles.durationText}>{duration}</Text>
          </View>
        ) : null}
      </View>
    );
  },
);
FeedVideoPoster.displayName = "FeedVideoPoster";

/** How wide a post page's video really came out, per look and window. Kept, so the first post after a start fits too. */
const postCardWidths = new Map<string, number>();
const POST_CARD_KEY = "post-video-width:";
function postCardWidth(key: string): number | undefined {
  return postCardWidths.get(key) ?? storage.getNumber(POST_CARD_KEY + key);
}
function keepPostCardWidth(key: string, width: number): void {
  if (postCardWidths.get(key) === width) return;
  postCardWidths.set(key, width);
  storage.set(POST_CARD_KEY + key, width);
}

/**
 * One player at a time.
 *
 * The real component is mounted for exactly two cards: the one the scroll has
 * handed autoplay to (and only while autoplay is on and Data Saver is off),
 * and any card the person has tapped play on. Every other card — including
 * the visible ones — is the poster, which holds no ExoPlayer at all. Cards
 * that need the full component for their chrome (gated, processing, failed)
 * still get it, since that chrome lives there.
 */
const FeedVideoPlayer: React.FC<FeedVideoPlayerProps> = (props) => {
  usePerfProbe("CardVideo");
  const playbackAllowed = useFeedPlaybackAllowed();
  const surfaceActive = useFeedSurfaceActive();
  const callInProgress = useCallInProgress();
  const { autoplay: autoplayEnabled } = useAppPrefs();
  const { holdAutoplay } = useDataSaver();
  // Which post this wrapper is showing. A tap and picture-in-picture belong to
  // one post: handed another, the wrapper forgets both in the same render, or
  // the next post would mount a player and start by itself.
  const postKey = String(props.tokenId ?? props.thumbnail ?? "");
  const [wanted, setWanted] = useCellState(false, [postKey]);
  const [previewOpen, setPreviewOpen] = useCellState(false, [postKey]);
  const [inPictureInPicture, setInPictureInPicture] = useCellState(false, [postKey]);

  const { isVisible, isAutoplayActive = true, isContentGated, videoUrl, onPress } = props;
  const transcodingStatus = useVideoProcessingStatus(props.tokenId, props.transcodingStatus, isVisible && playbackAllowed);
  const previewEnabled = props.ppvPreviewReady && props.isPPVLocked && !props.isHoldingsLocked && !props.isSubLocked
    && !props.isBounty && props.tokenId != null && transcodingStatus !== "pending" && transcodingStatus !== "on" && transcodingStatus !== "failed";
  const needsChrome =
    isContentGated || transcodingStatus === "pending" || transcodingStatus === "on" || transcodingStatus === "failed";
  const visible = (isVisible && playbackAllowed) || (inPictureInPicture && !callInProgress);
  const autoplayHere = visible && isAutoplayActive && autoplayEnabled && !holdAutoplay;
  // No play button over the cover of a clip that is about to play by itself.
  const startsItself = isAutoplayActive && autoplayEnabled && !holdAutoplay && !callInProgress && !!videoUrl && !isContentGated;
  // Waiting inside the active component is too late: useVideoPlayer(null)
  // still allocates an ExoPlayer. Keep passing cards as posters for the whole
  // dwell window; taps and picture-in-picture bypass that wait.
  const autoplaySettled = useSettledAutoplay(autoplayHere, videoUrl, AUTOPLAY_DELAY, true);
  // Pausing for a native sheet must not unmount the sheet's owning player.
  const retained = isVisible && surfaceActive && hasPostVideoSession(videoUrl);
  const mountPlayer = (visible || retained) && (retained || inPictureInPicture || wanted || autoplaySettled || needsChrome);

  // Off screen, the tap is forgotten: coming back autoplays or shows the
  // poster, the same as any other card.
  useEffect(() => {
    if (!isVisible) setWanted(false);
    if (!isVisible || !surfaceActive || !previewEnabled) setPreviewOpen(false);
  }, [isVisible, surfaceActive, previewEnabled, setWanted, setPreviewOpen]);

  const onPosterPress = useCallback(() => {
    if (props.onOpenViewer && !isContentGated) {
      props.onOpenViewer();
      return;
    }
    if (!videoUrl) {
      onPress();
      return;
    }
    setWanted(true);
  }, [props.onOpenViewer, isContentGated, videoUrl, onPress, setWanted]);

  const openPreview = useCallback(() => setPreviewOpen(true), [setPreviewOpen]);
  const closePreview = useCallback(() => setPreviewOpen(false), [setPreviewOpen]);
  const markWanted = useCallback(() => setWanted(true), [setWanted]);

  // Unmuting a poster starts it right there with sound: a tapped start reads
  // the shared mute flag instead of starting silent like autoplay.
  // With the feed's sound already on, the same button turns it off.
  const onPosterUnmute = useCallback(() => {
    if (getFeedSound()) { setFeedSound(false); return; }
    setFeedSound(true);
    setWanted(true);
  }, [setWanted]);

  // The phone post sits inside feed gutters and themed card padding. Measure
  // outside the poster/player switch so both use the same usable width.
  // It starts from the last post's width: guessed wide, the controls stood on
  // one row for a moment and then broke into two.
  const { width: windowWidth } = useUprightWindow();
  const { theme: cardTheme } = useAppTheme();
  const cardWidthKey = `${cardTheme}:${Math.round(windowWidth)}`;
  const [cardWidth, setCardWidth] = useState<number | undefined>(() => postCardWidth(cardWidthKey));
  const inlineWidth = props.inlinePostCard ? cardWidth : props.inlineWidth;

  // Keyed on the post, so the player, its view recorder, speed and progress
  // are never carried onto another one. It is only mounted for about two cards
  // at a time, so a fresh one per post costs nothing while scrolling.
  // The HLS ladder and the MP4 get separate instances as well: once a failed
  // ladder is retired the MP4 starts on a fresh one, and a tap carries over
  // through startOnMount. Swapping the source in place stops playback.
  const onLadder = videoUrl !== props.mp4Url;
  // The card keeps its last frame while the viewer grows out of it.
  const opening = useVideoIsOpening(videoUrl);
  // So does every other page: a profile, a tab, a story or the post itself.
  // The card can lose its turn to play a render before it is hidden, and a kept
  // session leaves the player mounted without its clip: both count as leaving.
  const showing = mountPlayer && visible && ((isAutoplayActive && autoplayEnabled) || wanted || inPictureInPicture);
  const keptForScroll = useKeepWhileScrolling(mountPlayer, postKey);
  const keptForCover = useKeepWhileCovering(showing, postKey) && !showing && !props.postPage;
  const playerMounted = (keptForScroll && (mountPlayer || !props.postPage)) || keptForCover || opening;
  const activePlayer = playerMounted ? (
    <FeedVideoPlayerActive
      key={onLadder ? `${postKey}:hls` : postKey}
      {...props}
      inlineWidth={inlineWidth}
      transcodingStatus={transcodingStatus}
      onPpvPreviewPress={previewEnabled ? openPreview : undefined}
      isVisible={visible}
      isAutoplayActive={isAutoplayActive || inPictureInPicture}
      onPictureInPictureChange={setInPictureInPicture}
      startOnMount={wanted}
      autoplaySettled={autoplaySettled}
      onUserStarted={markWanted}
      sharedPoster={!props.postPage}
      leaving={!mountPlayer || keptForCover}
    />
  ) : null;

  // Keep one native image view through autoplay allocation, source fallback,
  // and release. Replacing the poster component cleared its decoded bitmap
  // for a frame every time a scrolling card mounted or unmounted a player.
  const poster = (
    <FeedVideoPoster
      isPPVLocked={props.isPPVLocked}
      inlineWidth={inlineWidth}
      pictureRef={props.pictureRef}
      tokenId={props.tokenId}
      storedAspect={props.storedAspect}
      storedAspectShown={props.storedAspectShown}
      isVisible={props.isVisible}
      thumbnail={props.thumbnail}
      duration={props.duration}
      hideControls={props.hideControls}
      postPage={props.postPage}
      inlinePostCard={props.inlinePostCard}
      onBack={props.onBack}
      onPress={onPosterPress}
      onTapReaction={props.onTapReaction}
      feedPreview={!props.postPage && !!props.onOpenViewer && !isContentGated}
      startsItself={startsItself}
      active={playerMounted}
      onUnmute={videoUrl ? onPosterUnmute : undefined}
    >
      {activePlayer}
    </FeedVideoPoster>
  );
  const content = props.postPage && activePlayer ? activePlayer : poster;
  return (
    <>
      {props.inlinePostCard ? (
        <View style={{ width: "100%" }} onLayout={({ nativeEvent: { layout } }) => {
          if (layout.width <= 0) return;
          keepPostCardWidth(cardWidthKey, layout.width);
          setCardWidth(layout.width);
        }}>
          {content}
        </View>
      ) : content}
      {previewEnabled && (
        <PpvPreviewSheet tokenId={postKey} signedIn={props.isSignedIn} open={previewOpen} onClose={closePreview} />
      )}
    </>
  );
};

export default memo(FeedVideoPlayer);
