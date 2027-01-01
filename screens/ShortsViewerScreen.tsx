import { useHomePostFilter } from "../hooks/useHomePostFilter";
import LoadErrorState from "../components/ui/LoadErrorState";
import { useUprightWindow } from "../hooks/useUprightWindow";
import VideoSetControls, { useVideoSetIndex, withVideoSlide } from "../components/Home/VideoSetControls";
import { MenuViewport } from "../components/Chat/MenuViewport";
import { canShareToMoment } from "../components/Stories/post-moment";
import { canScreenshotPost } from "../libs/post-shot";
import StoryShelf from "../components/Stories/StoryShelf";
import { openPostMoment } from "../store/stories.store";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "../hooks/useRiftTipCredits";
import { tokenLabel } from '../libs/token-label';
import { usePurchaseOfferVisible } from "../config/storefront";
import { useCommentCount } from '../libs/comment-count-store';
import RemixCredits from "../components/Post/RemixCredits";
import { useTranslation as _useCopy } from 'react-i18next';
import { formatPostAge, parsePostTimestamp } from "../i18n/post-timestamp";
import { useVideoDownload } from "../context/VideoDownloadContext";
import { soundPart, soundWindow, soundWindowCorrection } from "../libs/soundWindow";
import { useDirectStream } from "../hooks/useDirectStream";
import { isHoldGated, cheapestSubscriberQuote, formatSubscriberTokens } from "../libs/content-gate";
import { useStreamAccessInfo } from "../libs/validators.util";
import { DIGITAL_PURCHASES_ENABLED, MATURE_CONTENT_ENABLED, TOKEN_SPENDING_ENABLED } from "../config/storefront";
import { useBackPress } from "../hooks/useBackPress";
import { useVerticalOptOuts } from "../hooks/useStreamOverlay";
import { fetchVideoAccess, isVideoAccessExpiring, useVideoAccess, videoNeedsAccess } from "../libs/video-access";
import { usePostVideoPlayer } from '../hooks/usePostVideoPlayer';
import { postMediaIsTransferring, preparePostMediaNavigation } from '../libs/post-media-session';
import { optionalSkia } from '../libs/skia';
import { toStoryboard } from '../libs/storyboard';
import StoryboardPreview from '../components/VideoPlayerCore/StoryboardPreview';
import { takeFullscreenClosedUpright } from '../libs/turned-fullscreen';
import * as ScreenOrientation from 'expo-screen-orientation';
import { closeInAppVideoMini, finishInAppMiniRestore, getInAppVideoMini, openInAppVideoMini, subscribeInAppVideoMini } from '../libs/in-app-video-mini';
import { immersiveRailGap, immersiveRailRight } from "../libs/immersiveLayout";
import { immersiveWatchTop, middleTop } from '../libs/immersiveWatch';
import { containedPicture } from '../libs/live-overlay/layout';
import { videoQuarterTurn } from '../libs/video-display-aspect';
import { startsOnVideoPicture, commitsVideoMinimize, minimizeDrag, draggedPictureRect, pictureBoxTranslate } from '../libs/video-minimize-gesture';
import { settlesSwipeBack, swipeBackProgress, SWIPE_BACK_SPRING } from '../libs/swipe-back';
import { useOwnEdgeSwipe } from '../hooks/useSwipeBack';
import { commitsDismiss, heldRate, holdSideAt, inSideZone, seekSideAt, HOLD_BASE_RATE, REWIND_TICK_MS, SEEK_JUMP_SECONDS } from '../libs/video-hold-gestures';
import { isThermallyConstrained } from "../modules/media-bridge";
import { useShortFrameWatch } from "../hooks/useShortFrameWatch";
import { noteShortClock, noteShortSeek } from "../libs/shortRestartWatch";
import { noteShortsViewerOpened, useStuckShortReport } from "../hooks/useStuckShortReport";
import { usePlaybackRecovery } from '../hooks/usePlaybackRecovery';
import { markHlsFailed } from '../libs/hls-fallback';
import { usePlaybackUrl } from '../hooks/usePlaybackUrl';
import { PersistentVideoView } from '../components/common/PersistentVideoView';
import { isPictureInPicturePlayer, canStartVideo, subscribePictureInPicture, getPictureInPicturePlayer } from '../libs/pictureInPicture';
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useClockRoom, useScrollerBar } from "../libs/clockRoom";
import { FeedPlaybackActiveContext, useFeedPlaybackAllowed, useFeedSurfaceActive } from "../libs/visualActivity";
/**
 * Shorts Viewer — full-screen vertical carousel.
 *
 * Actions sit in a row below the caption. Hold the picture for playback
 * tools, or hold Like for reactions. Pausing brings sound above Play.
 *
 * Every margin is a flat EDGE with no safe-area inset added — see the EDGE
 * comment; the navigator already sits inside a SafeAreaView.
 *
 * Two gestures clear and restore the chrome, both ported from web: swipe down
 * over the bottom stack to clear it, swipe up in that area to bring it back.
 * A tap in the middle band also restores it; other video taps pause/play.
 * Swipe down to clear the frame for screenshots.
 *
 * Engagement goes through the shared overlay (libs/engagementCache) instead of
 * local state, so a like cast here is the same like the feed card shows — the
 * mobile equivalent of web's vote cache.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCellState } from "../hooks/useCellState";
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  ScrollView,
  Pressable,
  StatusBar,
  StyleSheet,
  ViewToken,
  LayoutChangeEvent,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Animated,
  ActivityIndicator,
  Platform,
  AccessibilityInfo,
  Easing,
  PanResponder,
  AppState,
  Keyboard,
} from "react-native";
import { storedVideoAspect, storedVideoSizeShown } from "../libs/video-aspect";
import { isOpenFrom, openingFrame, releaseOpeningVideo, type OpenFrom, type Rect } from "../libs/videoOpening";
import TappedPicture from "../components/Home/TappedPicture";
import PhotoAsDrawn from "../components/common/PhotoAsDrawn";
import { knownVideoAspect, rememberVideoAspect } from "../hooks/useMediaAspect";
import Reanimated, { cancelAnimation, Easing as ReEasing, FadeIn, FadeOut, SlideInLeft, SlideInRight, ZoomIn, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import type { GestureType, NativeGesture } from "react-native-gesture-handler";
import { useRoute, useNavigation, useIsFocused } from "@react-navigation/native";
import { VideoView, useVideoPlayer, type VideoPlayer } from "expo-video";
import { downloadGalleryImage } from "../libs/downloadGalleryImage";
import { reportPostDownload } from "../services/post-stats.service";
import { galleryIndex } from "../libs/media-presentation";
import { cdnImageSource } from "../libs/cdnImage";
import { isShortsPhoto, shortsPhotoMedia } from "../libs/shortsPhotos";
import { ShortsAudioStage } from "../components/Post/ShortsAudioStage";
import { ShortsPhotoPager } from "../components/Post/ShortsPhotoPager";
import { useAppTheme } from "../context/ThemeContext";
import { TipGemIcon } from "../components/Home/TipGemIcon";
import { PostShopButton } from "../components/Home/PostShopButton";
import { biggerGift, usePostTopGift } from "../hooks/usePostTopGift";
import { measureGem, openPostGem, usePostGift } from "../libs/post-gifts";
import { subscribePostTipped } from "../libs/tip-events";
import { useSettledVideoSource } from "../hooks/useSettledVideoSource";
import { useSettledPagerIndex } from "../hooks/useSettledPagerIndex";
import PictureInPictureButton from "../components/common/PictureInPictureButton";
import { tellPlace, toldPlace } from "../libs/playerPlace";
import { setPlayerProp } from "../libs/playerProps";
import { setThemeBackdropVisible } from "../libs/themeBackdrop";
import { FEED_BUFFER_OPTIONS } from "../libs/videoBuffering";
import { replaceVideoSource } from "../libs/video-source";
import { isLeanShortsPhone, noteActiveShort, noteActiveShortStarted, noteActiveShortStuck, useReleasedShortKey } from "../libs/shortsNeighbourGate";
import { useScrubGesture } from "../hooks/useScrubGesture";
import { useDataSaver } from "../hooks/useDataSaver";
import { isLowEndDevice } from "../libs/deviceTier";
import { useFeedVolumeResponder } from "../libs/feed-volume-responder";
import { getVolume, setVolume as persistVolume, getIsLooping, setIsLooping as persistLooping, useMediaLooping, getPlaybackRateFor, setPlaybackRate as persistPlaybackRate, nextPlaybackRate } from "../libs/video-preferences";
import { getCachedMuted, setMutedState, useMediaMuted } from "../libs/videoMutedState";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import BlurSafeImage from "../components/common/BlurSafeImage";
import Icon from "../components/ui/Icon";
import { MediaControlIcon } from "../components/common/MediaControlGlyph";
import { HeartIcon } from "../components/ui/HeartIcon";
import { DistributeIcon } from "../components/ui/DistributeIcon";
import { useAppPrefs } from "../hooks/useAppPrefs";
import type { IconName } from "../components/ui/Icon";
import {
  ChromeFill,
  ChromeTouchTarget,
  CHROME_HIT_SLOP,
  CHROME_SIZE,
  COUNT_COLOR,
  EDGE,
  ICON_COLOR,
  TEXT_SHADOW,
} from "../components/common/ViewerChrome";
import { CommentBottomSheet } from "../components/Comments";
import { useUser, useAuthActions, useAuthState } from "../context/AuthContext";
import { useEngagementWeight } from "../hooks/useEngagementWeight";
import { appliedEngagementWeight } from "../libs/engagement-weight";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import {
  getVideoUrl,
  getShortsThumbnailUrl,
  resolveThumbnail,
  DEFAULT_BANNER_SENTINEL,
  getAvatarUrl,
  getBadgeUrlFor,
  
  formatCompactNumber,
  toastError,
  toastSuccess,
  toastInfo,
  copyToClipboard,
} from "../libs";
import { getNFT } from "../services/nft.service";
import { MessageMenuHost, useMessageMenu } from "../components/Chat/MessageMenuHost";
import ReactionPicker from "../components/Home/ReactionPicker";
import ShortsTimeLabel from "../components/Shorts/ShortsTimeLabel";
import { useGlidingLine } from "../components/Shorts/useGlidingLine";
import CaptionOverlay, { type CaptionControls } from "../components/VideoPlayerCore/CaptionOverlay";
import ReactionInfoSheet from "../components/Home/ReactionInfoSheet";
import ShareSheet from "../components/Home/ShareSheet";
import ShareToDmSheet from "../components/DM/ShareToDmSheet";
import AsyncStorage from "@react-native-async-storage/async-storage";
import PostOptionsMenu from "../components/common/PostOptionsMenu";
import BoostSheet from "../components/common/BoostSheet";
import { useSuperpowers } from "../hooks/useSuperpowers";
import Avatar from "../components/common/Avatar";
import TranslateButton from "../components/ui/TranslateButton";
import { useTranslation } from "../hooks/useTranslation";
import {
  applyReactionDelta,
  isPositiveReaction,
  reactionForTap,
  reactionMeta,
  resolveLeadReaction,
  heartTapReaction,
  heldReaction,
  settledReaction,
  resolveThumbReaction,
  resolveThumbCount,
  type PostReaction,
} from "../libs/reactions";
import { doubleTapReaction, nextHeartTilt, type TapBurstReaction } from "../libs/tap-reaction-layer";
import { ReactionEmoji } from "../components/Home/ReactionEmoji";
import { ThumbNodIf } from "../components/Home/ThumbNod";
import { cacheConfirmedReaction } from "../libs/liveCounts";
import { flushQueuedVote, queuedVotes, sendVote, voteLocked, votesInFlight, type ConfirmedVote } from "../libs/voteQueue";
import {
  engagementGeneration,
  applyEngagement,
  engagementKeyOf,
  isFailedResponse,
  markReactionSettled,
  revertEngagement,
  useEngagement,
} from "../libs/engagementCache";
import {
  usePostLinkCopyCount,
  useLinkCopyFloor,
  useTrackPostLinkCopy,
} from "../libs/link-copy-count";
import { savePost } from "../services/feed.service";
import { toggleRepost } from "../services/repost.service";
import { getShortsFeed, getUnifiedFeed } from "../services/feed.unified.service";
import { createBrainrotSource } from "../libs/brainrotFeed";
import { shortsFeedFetchers } from "../navigation/warmShortsFeed";
import { tabPressIntentOf } from "../navigation/tabPressIntent";
import { postWarmKey, seedPostDetail, warmRequest } from "../libs/navPrefetch";
import { isContentWarningSeen, markContentWarningSeen } from "../libs/contentWarningSeen";
import MatureContentGate from "../components/Home/MatureContentGate";
import { TAB_BAR_PILL_HEIGHT } from "../navigation/tabBarLayout";
import { topGestureGap } from "../libs/system-edges";
import StandaloneTabBar from "../navigation/StandaloneTabBar";
import { useKeyedState } from "../hooks/useItemState";
import { usePostSaveCount } from "../hooks/usePostSaveCount";
import { followUser } from "../services/user.service";
import { useKidsModeLock } from "../hooks/useKidsModeLock";
import WarningShortSlide from "../components/Shorts/WarningShortSlide";
import { profileFeedParams } from "../libs/profileFeedOrigin";
import { shortsGoOn } from "../libs/shorts-go-on";
import { canOpenPostVideoViewer } from "../navigation/postVideoViewerParams";
import { useMatureContent } from "../hooks/useMatureContent";
import { markMatureOpened, openedMature } from "../libs/openedPosts";
import type { OpenLocked } from "../components/Shorts/ReelLockSlide";
import type { UnifiedFeedItem } from "../services/feed.unified.service";
import { ScreenNames } from "../navigation/ScreenNames";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getLiveVideos } from "../services/live.service";
import { interleaveLive, isLiveSlide, isVerticalFeedLive, LIVE_SLIDE_EVERY, LIVE_SLIDE_MAX, toLiveSlide } from "../libs/live-shorts";
import { pagerAnchor } from "../libs/pagerAnchor";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../libs/blocked-authors";
import { isPostAuthorMuted, useMutedAuthorsVersion } from "../libs/muted-authors";
import LiveShortSlide from "../components/Shorts/LiveShortSlide";
import ScrollerLive, { ScrollerRoom } from "../components/Shorts/ScrollerLive";
import ReelStillSlide from "../components/Shorts/ReelStillSlide";
import { feedPostBgEnabled, subscribeFeedPostBg } from "../libs/feed-post-bg-setting";
import { isReelSlide, isReelVideo, isWithheldPost, reelStillOf } from "../libs/profileReel";
import { quoteTargetId } from "../libs/quoteComposer";
import { ShareLinks } from "../navigation/linking.config";
import { requestAudioFocus, releaseAudioFocus } from "../libs/audioFocus";
import { requestFeedVideoFocus, releaseFeedVideoFocus } from "../libs/feedVideoFocus";
import {
  continuesTapGesture,
  TAP_GESTURE_WINDOW_MS,
  PAUSE_TAP_DELAY_MS,
  TAP_LIKE_ANIMATION_MS,
  TAP_LOVE_ANIMATION_MS,
  TAP_REACTION_RESOLUTION_MS,
  castsOnSecondTap,
} from "../libs/tap-gesture";
import { MEDIA_TAP_SLOP_PX } from "../libs/media-gesture";
import GlassModal from "../components/ui/GlassModal";
import { CHIP_FADE, FadeEdgeRow } from "../components/ui/FadeEdgeRow";
import { ScrollerControls, ScrollerTabs, type ScrollerActions } from "../components/Shorts/ScrollerControls";
import { ScrollerSlideSkeleton } from "../components/Shorts/ScrollerSlideSkeleton";
import { useDrawerActions } from "../context/DrawerContext";
import { blockQuickActions } from "../libs/quickActions";
import GlassTipSheet from "../components/Tip/GlassTipSheet";
import { resolveViewCount } from "../libs/numbers.util";
import { useTranslation as useCopy } from "react-i18next";
import { hideDislikedPost, restoreDislikedPost } from "../libs/disliked-posts-store";
import { trackPlayerWatchTime } from "../libs/watch-time";
import { useVideoSoundtrack } from "../hooks/useVideoSoundtrack";
import { PhotoBars } from "../components/Post/SoundtrackBadge";
import { parseSoundtrack } from "../libs/parseSoundtrack";
import { applyVideoVolume } from "../libs/dub-mix";
import { BoldText } from "../libs/bold-markup";
import { shortWallet } from "../libs/person-name";
import { TextGlide, useTextGlide } from "../components/common/TextGlide";
import { PostStyledText } from "../components/common/PostTextFormatting";
import { useSentTipTotal } from "../hooks/useSentTipTotal";
import NameBadge from "../components/common/NameBadge";



/** How long a landed Short plays alone before its neighbours load anyway. */
const NEIGHBOUR_WAIT_MS = 500;
/** Delay before the pager builds cells that came into its window (after the snap). */
const CELL_BATCH_MS = 500;
/** Ticks missing this long: read the clock directly. Later on Android, where asking holds the app up. */
const CLOCK_QUIET_MS = Platform.OS === "android" ? 1200 : 600;
/** Same ladder the web viewer cycles through on its speed button. */
const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2] as const;
const formatRate = (rate: number) => `${rate}x`;

/**
 * Frame margin, chrome button size and fill, icon and count colours, the text
 * shadow and the ChromeFill glass all live in components/common/ViewerChrome
 * now, shared with the live viewer so the two fullscreen surfaces cannot
 * drift apart again. The reasoning behind each number is in that file.
 */

/**
 * Swipe down over the bottom stack to clear the chrome, then swipe up in the
 * lower area to bring it back. Both directions use the same 40px threshold.
 *
 * RN and the DOM differ in the one way that matters here. On web the overlay
 * is `pointer-events-auto` above the carousel's drag layer, so a drag that
 * begins on the caption never reaches it. In RN a cell's child does not
 * shield the paging FlatList, so the same drag would page to the previous
 * short *and* clear the chrome.
 *
 * Winning that race takes gesture-handler, not RN's own responder system.
 * A JS responder cannot get there in time: Android's ScrollView intercepts at
 * the 8dp touch slop and `notifyNativeGestureStarted` then stops delivering
 * touches to JS entirely, and on iOS RCTScrollView cancels the JS touch
 * stream when its pan recognizer begins. So the claim is a manually-activated
 * `Gesture.Pan`, deciding on the UI thread the same way ImageFeedDrawer's
 * `contentPan` does, and declaring `blocksExternalGesture` against the pager
 * so the list has to wait for this gesture to fail before it scrolls.
 *
 * Because the relation makes the pager *wait*, there is no race left to win
 * and the thresholds can be comfortable rather than hair-trigger. The cost is
 * that the pager is held for as long as this gesture stays undecided, so the
 * direction has to be resolved quickly and released the moment it is not a
 * downward drag — hence a small RELEASE threshold against a larger CLAIM one.
 * Get that wrong and the whole bottom stack becomes a paging dead zone.
 *
 * HIDE_SWIPE_MIN stays at web's 40 as the commit threshold: a drag shorter
 * than that simply does nothing and the chrome stays put.
 */
const HIDE_SWIPE_MIN = 40;
/** Downward travel that makes the drag ours. Above a tap's incidental drift. */
const DRAG_CLAIM_MIN = 16;
/** Travel in any other direction that hands the drag straight back to the pager. */
const DRAG_RELEASE_MIN = 6;
const RESTORE_ZONE_TOP = 0.61; // 30% -> 24% of the frame (20% smaller).
const RESTORE_ZONE_BOTTOM = 0.85;
// The play/pause target: the middle third of the frame on both axes, as web.
// A tap outside it hides or shows the buttons instead.
const PAUSE_ZONE_START = 1 / 3;
const PAUSE_ZONE_END = 2 / 3;
// Swipe back: a drag right pulls the viewer off to the right,
// following the finger, and leaves it on release if it is on its way out
// (libs/swipe-back).
// The back drag starts anywhere on the clip, like the page-wide back drag on
// every other screen. It claims after 20pt sideways, so the photo pager
// (15pt) still turns photos and a vertical flick (12pt) still pages.
/** The player's button row along the bottom, and the scrubber row above it. */
const TOOLS_HEIGHT = CHROME_SIZE;
const SCRUB_HEIGHT = 44;
/** The Scroller feed's line lies on top of the bottom bar; this is the part above it a finger can grab. */
const BAR_SCRUB_HEIGHT = 28;
const EDGE_BACK_CLAIM = 20;
const EDGE_BACK_FAIL_Y = 12;
// iPhone too: the viewer is a transparent modal, which has no sideways pop
// of its own, so without this a Short could only be left with the Back button.
const EDGE_BACK_ENABLED = true;
/** Corner radius of the in-app mini player the drag-down lands in. */
const MINI_RADIUS = 10;
/** A clip at least this much wider than tall leaves the screen empty above and below it. */
const WIDE_CLIP_ASPECT = 1.2;
const CLEAN_STAGE_INSET = 12;
const CLEAN_STAGE_RADIUS = 16;
const PINCH_MAX_SCALE = 4;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { KeepDarkScope } = require('../libs/jsx/tone') as { KeepDarkScope: React.FC<{ children: React.ReactNode }> };
const WideVideoFill = optionalSkia(() => (require('../components/Home/WideVideoFill') as typeof import('../components/Home/WideVideoFill')).default);
/** The settle after letting go of a drag down that did not leave. */
const DISMISS_SPRING = { damping: 26, stiffness: 320, mass: 0.8 };
const DISMISS_OUT_MS = 200;

/**
 * How long a short plays untouched before the chrome clears itself.
 *
 * The swipe-down above is a deliberate act, and almost nobody discovers it —
 * so a short played straight through kept its caption, avatar and action row
 * over the frame for its whole run. This is the same clear, reached by doing
 * nothing: long enough to read who posted it, short enough that the video is
 * unobstructed for most of its length.
 *
 * Any tap brings it back (and re-arms this), as does pausing, expanding the
 * caption, or opening any sheet — see `autoHidden`. Unlike the swipe it never
 * carries to the next short, because the timer restarts with each one.
 */
const AUTO_HIDE_MS = 3000;

/** The double-tap heart, drawn above the finger that made it. */
const TAP_HEART = 132;
const TAP_LIFT = 72;

/** Two taps, two hearts: the second leans the other way. */
function TwoHearts({ size, tilt, color }: { size: number; tilt: number; color: string }) {
  return (
    <>
      <View style={{ transform: [{ rotate: `${tilt}deg` }] }}><Icon name="Heart" size={size} color={color} fill={color} /></View>
      <View style={{ position: "absolute", left: TAP_HEART * 0.72, top: -TAP_HEART * 0.38, transform: [{ rotate: `${-tilt}deg` }] }}>
        <Icon name="Heart" size={size * 0.6} color={color} fill={color} />
      </View>
    </>
  );
}

/** Small, upward-weighted satellites for the Love bloom. */
const LOVE_BLOOM = [
  { x: -26, y: -99, size: 26 },
  { x: -81, y: -55, size: 18 },
  { x: 70, y: -62, size: 20 },
  { x: -92, y: 4, size: 15 },
  { x: 84, y: 7, size: 17 },
] as const;

const SHORTS_LAYOUT = "shorts-button-position";
/** Immersive opens with the buttons on the side, so it keeps a choice of its own. */
const IMMERSIVE_SHORTS_LAYOUT = "shorts-button-position-immersive";

interface ActionButtonProps {
  /** The icon itself, for measuring where it is. */
  iconRef?: React.RefObject<View | null>;
  side: boolean;
  icon: IconName;
  /** Drawn in place of the icon (the optional Distribute share glyph). */
  iconNode?: React.ReactNode;
  /** Renders in place of the icon — used to show a reaction emoji. */
  /** The reaction whose emoji replaces the icon. */
  glyph?: PostReaction;
  /** The glyph is the viewer's own reaction, so it plays its animation. */
  glyphAnimated?: boolean;
  /** With glyphAnimated, whether it is moving right now (false holds a frame). */
  glyphPlaying?: boolean;
  /** The icon is your own 👍 / 👎: it nods once every 5 seconds. */
  nod?: "up" | "down";
  active?: boolean;
  label?: string;
  onPress: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  /** The pager, so a tap while it is still settling from a swipe still presses. */
  pagerGesture?: ReturnType<typeof Gesture.Native>;
}

/** A liked heart is red on every theme. */
const LIKED_HEART = "#FF2D55";
/** Every icon on the right-hand rail, on every theme (Requests bf4f0e14, 107099f6). */
const RAIL_ICON = 25;

const ActionButton: React.FC<ActionButtonProps> = ({
  side,
  icon,
  iconNode,
  glyph,
  glyphAnimated,
  glyphPlaying = true,
  nod,
  active,
  label,
  onPress,
  onLongPress,
  accessibilityLabel,
  pagerGesture,
  iconRef,
}) => {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePress = useCallback(() => {
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.3, duration: 100, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 4, tension: 220, useNativeDriver: true }),
    ]).start();
    onPress();
  }, [onPress, scale]);

  /**
   * Gesture-handler rather than a Pressable. Right after a swipe the pager is
   * still settling, and the touch that lands on a button there also reaches
   * the pager, which takes it to stop the glide; that cancelled a Pressable,
   * so like, share and comments needed a second tap. These recognizers run
   * alongside the pager instead of losing to it.
   */
  const { theme, colors } = useAppTheme();
  const scrollerAction = theme === "scroller";
  const iconColor = active && icon === "Heart" ? LIKED_HEART
    : active && scrollerAction && icon === "Bookmark" ? colors.accent : ICON_COLOR;
  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDistance(MEDIA_TAP_SLOP_PX)
      .runOnJS(true)
      .onEnd((_event, success) => { if (success) handlePress(); });
    if (pagerGesture) tap.simultaneousWithExternalGesture(pagerGesture);
    if (!onLongPress) return tap;
    // Matches the web tray's 400ms hold so the gesture feels the same on both.
    const hold = Gesture.LongPress()
      .minDuration(400)
      .maxDistance(MEDIA_TAP_SLOP_PX)
      .runOnJS(true)
      .onStart(() => onLongPress());
    if (pagerGesture) hold.simultaneousWithExternalGesture(pagerGesture);
    return Gesture.Exclusive(hold, tap);
  }, [handlePress, onLongPress, pagerGesture]);

  return (
    <GestureDetector gesture={gesture}>
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityActions={onLongPress ? [{ name: "activate" }, { name: "longpress" }] : [{ name: "activate" }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "longpress") onLongPress?.();
        else handlePress();
      }}
      collapsable={false}
      // No hitSlop: the cell carries `minHeight: 44` and an equal share of the
      // row's width (~56pt), so it already clears the 44pt minimum on its own,
      // and slop here would make adjacent cells overlap and steal each other's
      // taps. If that minHeight ever goes, this needs slop instead.
      style={side ? [styles.actionCell, scrollerAction && styles.scrollerCell] : styles.actionRowCell}
    >
      <Animated.View ref={iconRef} collapsable={iconRef ? false : undefined} style={{ transform: [{ scale }] }}>
        {iconNode ? iconNode : glyph ? (
          <ReactionEmoji reaction={glyph} animate={glyphAnimated} playing={glyphPlaying} size={22} textStyle={styles.actionGlyph} />
        ) : (
          <ThumbNodIf nod={nod} playing={glyphPlaying}>
            {/* Web's `w-5 h-5`. */}
            <Icon
              name={icon}
              size={side ? RAIL_ICON : 20}
              color={iconColor}
              strokeWidth={1.8}
              fill={active ? iconColor : "none"}
            />
          </ThumbNodIf>
        )}
      </Animated.View>
      {label !== undefined && (
        <Text style={[styles.actionCount, scrollerAction && styles.scrollerCount]} numberOfLines={1}>
          {label}
        </Text>
      )}
    </View>
    </GestureDetector>
  );
};

/**
 * What the pager can ask of a short while a drag is under way, without a
 * re-render. A drag can play a silent preview. Only a committed page owns sound.
 */
interface ShortPeek {
  start: () => void;
  stop: (rewind: boolean) => void;
  /**
   * The pager is at rest: the short on screen has the viewer's sound setting,
   * and any other short a drag started is quiet and paused.
   */
  settled: (onScreen: boolean) => void;
}

/** Same as the pager's keyExtractor, so both sides name a short the same way. */
const peekKeyOf = (item: UnifiedFeedItem) => String(item.tokenId ?? item.id ?? "");

/** Skip tiny movements, especially when scrolling over a playing iPhone video. */
const PEEK_START_PT = 8;

/** How long the pager must be still, finger off, before it is put back on a short. */
const PAGER_RESNAP_QUIET_MS = 220;
/** A snap already on its way gets longer: a busy phone can pause it mid-page. */
const PAGER_RESNAP_MOVING_MS = 600;
/** Pull this far down on the first Scroller post to start the feed again. */
const PULL_REFRESH_PT = 110;

/** The clip's upright shape, where the upload already knew it. */
const shownAspect = (item: UnifiedFeedItem): number | undefined => {
  const info = (item as any)?.videoInfo;
  return storedVideoSizeShown(info) ? storedVideoAspect(info) : undefined;
};

/** The first clip growing out of the card it was tapped on. */
interface Opening {
  from: OpenFrom;
  /** `from`, in this page's own coordinates. */
  box: SharedValue<OpenFrom>;
  /** 0 on the card, 1 filling the screen; below 0 nothing is drawn yet. */
  grow: SharedValue<number>;
  /** Growing on the cover, over a card that shows the clip: blend, never cut. */
  blend: SharedValue<boolean>;
  /** Buttons and captions may fade in. */
  revealed: boolean;
  done: boolean;
  /** The clip has a picture of its own to grow with. */
  start: () => void;
}
const OPEN_MS = 260;
/** The buttons follow the clip in, on its last stretch. */
const OPEN_CHROME_DELAY_MS = 180;
/** Grow anyway if the clip has shown nothing by then. */
const OPEN_WAIT_MS = 1000;
const OPEN_COVER_WAIT_MS = 250;
/** A tile's own picture is as good as there: a slow phone only needs the page built. */
const OPEN_TILE_WAIT_MS = 800;

interface ShortItemProps {
  opening?: Opening;
  preferSide: boolean;
  scrollerActions?: React.Ref<ScrollerActions>;
  item: UnifiedFeedItem;
  onOpenLocked: OpenLocked;
  /** Lets the pager start this short silently while it is dragged in. */
  registerPeek?: (key: string, peek: ShortPeek | null) => void;
  thumbnailOverride?: string;
  isActive: boolean;
  isNearby: boolean;
  warmPicture: boolean;
  activeVideoRef: React.RefObject<VideoView | null>;
  itemHeight: number;
  miniReveal: SharedValue<number>;
  /** How far the whole viewer is pulled right by the edge back, in points. */
  backDrag: SharedValue<number>;
  /** Set once a released edge back is on its way out. */
  backLeaving: SharedValue<boolean>;
  /** The page has slid fully off; the viewer pops its route. */
  onSwipeBackSettled: () => void;
  /** How far the whole viewer is dragged down on the first short. */
  dismissY: SharedValue<number>;
  /** The first short, where a drag down leaves instead of paging back. */
  isFirst: boolean;
  /** A hold is speeding or rewinding, so the pager must not move under it. */
  onHoldActiveChange: (active: boolean) => void;
  captureViewerState: () => NonNullable<import('../libs/in-app-video-mini').InAppVideoMini['restoreParams']>;
  /** Viewer-level, so mute, volume and speed carry across shorts as they do on web. */
  isMuted: boolean;
  onToggleSound: () => void;
  /** 0 → 1, held-and-dragged on the speaker in the top chrome. */
  volume: number;
  playbackRate: number;
  onCycleSpeed: () => void;
  onVolume: (level: number) => void;
  /**
   * The pager's own gesture, so the swipe-down can declare that the list must
   * wait on it rather than race it. See hidePan.
   */
  pagerGesture: NativeGesture;
  /**
   * Reports the hide-the-chrome state up to the screen, so the top bar and its
   * scrim disappear with the bottom stack. They live outside this component
   * and used to stay on screen through a "hide the chrome" gesture.
   */
  onChromeVisibilityChange: (visible: boolean) => void;
  /** Whether the buttons take taps: true while they are only auto-faded. */
  onChromeLiveChange: (live: boolean) => void;
  /** Bumped when a screen-level button is pressed, to bring faded chrome back. */
  chromeRevealTick: number;
  /** Bumped when the top bar's full screen button is pressed. */
  fullscreenTick: number;
  /** Whether the short being watched is a wide clip, and on the plain stage, for the top bar's buttons. */
  onWideChange: (wide: boolean, watch: boolean) => void;
  onCommentsVisibilityChange: (visible: boolean) => void;
  /**
   * The viewer's options menu is open over this short. Its native sheet takes
   * Android window focus, which would otherwise pause the video underneath.
   */
  optionsMenuOpen?: boolean;
  onMore: () => void;
  onSave: () => void;
  onRevealTools: () => void;
  onFeedMenu?: () => void;
  /** The app's bottom bar sits under the slide, so the video line rests on it. */
  overBar?: boolean;
  toolsVisible: boolean;
  onPauseChange: (paused: boolean) => void;
  /** Profile reel: the creator's post background, behind text posts. */
  reelBgId?: string | null;
  /** The playing short reached its end with loop off: the viewer moves on. */
  onPlayToEnd?: (endedId: string) => void;
}

/** A playToEnd this soon after a short comes up belongs to the player's previous owner. */
const STALE_END_MS = 1500;
/**
 * Android's player goes black at the end of a file and stays black until the
 * next short has slid in. There a short always runs on into its own start, and
 * its end is still reported, so the viewer pages on from a moving picture.
 */
const RUNS_ON = Platform.OS === "android";

// Keep subtitle updates out of the slide and pager render paths.
function ShortSubtitles({ progress, duration, enabled, ...props }: {
  progress: Animated.Value;
  duration: () => number;
  enabled: boolean;
} & Omit<React.ComponentProps<typeof CaptionOverlay>, "positionMs">) {
  const [positionMs, setPositionMs] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const id = progress.addListener(({ value }) => setPositionMs(Math.round(value * duration() * 1000)));
    return () => progress.removeListener(id);
  }, [enabled, progress, duration]);
  return <CaptionOverlay {...props} positionMs={positionMs} hideButton />;
}

/**
 * Shows the page through a window that grows from the card to the whole screen,
 * with the clip in it moving from its place on the card to its place here.
 */
function OpeningStage({ opening, clip, width, height, children }: {
  opening?: Opening; clip: Rect; width: number; height: number; children: React.ReactElement;
}) {
  return opening
    ? <GrowingStage opening={opening} clip={clip} width={width} height={height}>{children}</GrowingStage>
    : children;
}

function GrowingStage({ opening, clip, width, height, children }: {
  opening: Opening; clip: Rect; width: number; height: number; children: React.ReactElement;
}) {
  const { box, grow, blend, done } = opening;
  const windowStyle = useAnimatedStyle(() => {
    const { window, radius } = openingFrame(Math.max(0, grow.value), box.value, clip, width, height);
    return { ...window, borderRadius: radius, opacity: grow.value < 0 ? 0 : blend.value ? Math.min(1, grow.value * 2) : 1 };
  }, [clip, width, height]);
  const pageStyle = useAnimatedStyle(() => {
    const { scale, x, y } = openingFrame(Math.max(0, grow.value), box.value, clip, width, height);
    return { transform: [{ translateX: x }, { translateY: y }, { scale }] };
  }, [clip, width, height]);
  return (
    <Reanimated.View pointerEvents="box-none" style={[{ position: "absolute" }, !done && { overflow: "hidden" }, windowStyle]}>
      <Reanimated.View pointerEvents="box-none" style={[{ width, height, transformOrigin: [0, 0, 0] }, pageStyle]}>
        {children}
      </Reanimated.View>
    </Reanimated.View>
  );
}

/** Reading a released player throws. */
function isMoving(player: VideoPlayer): boolean {
  try { return player.playing; } catch { return false; }
}
function isLoadingMore(player: VideoPlayer): boolean {
  try { return player.status === "loading"; } catch { return false; }
}

const OneShortItem = React.memo<ShortItemProps>(({ opening, onOpenLocked, preferSide, scrollerActions, item, registerPeek, thumbnailOverride, isActive: activeItem, isNearby, warmPicture, activeVideoRef, itemHeight, miniReveal, backDrag, backLeaving, onSwipeBackSettled, dismissY, isFirst, onHoldActiveChange: reportHoldActive, captureViewerState, isMuted, onToggleSound, volume, playbackRate, onCycleSpeed, onVolume, pagerGesture, onChromeVisibilityChange, onChromeLiveChange, chromeRevealTick, fullscreenTick, onWideChange, onCommentsVisibilityChange, onSave, toolsVisible, onRevealTools, onFeedMenu, overBar = false, onPauseChange, optionsMenuOpen = false, reelBgId, onPlayToEnd }) => {
  // A hold or pinch stops the pager. If this short goes (swiped past, the list
  // rebuilt) while one is still down, its "let go" never comes, so the pager
  // is freed as it leaves instead of staying stuck until the viewer closes.
  const holdReported = useRef(false);
  const onHoldActiveChange = useCallback((active: boolean) => {
    holdReported.current = active;
    reportHoldActive(active);
  }, [reportHoldActive]);
  useEffect(() => () => { if (holdReported.current) reportHoldActive(false); }, [reportHoldActive]);
  const showPurchaseOffer = usePurchaseOfferVisible();
  const { shareIconStyle, postHeart, shortsWhole } = useAppPrefs();
  const { t: _copy } = _useCopy();
  const feedPlaybackAllowed = useFeedPlaybackAllowed();
  const surfaceActive = useFeedSurfaceActive();
  const [showTipModal, setShowTipModal] = useState(false);
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const sheetOpen = optionsMenuOpen || showTipModal || showShareSheet || trayOpen;
  // Keep playing under the short's own sheets, and until focus has settled back
  // after one closes, so opening or dismissing it does not blip a pause either.
  const [menuHold, setMenuHold] = useState(false);
  useEffect(() => {
    if (sheetOpen) setMenuHold(true);
    else if (feedPlaybackAllowed) setMenuHold(false);
  }, [sheetOpen, feedPlaybackAllowed]);
  const playbackAllowed = feedPlaybackAllowed || ((sheetOpen || menuHold) && surfaceActive);
  const pipPlayer = React.useSyncExternalStore(subscribePictureInPicture, getPictureInPicturePlayer, getPictureInPicturePlayer);
  const tokenId = item.tokenId ?? item.id;
  const sentGift = usePostGift(tokenId);
  // The biggest gift so far takes the diamond's place, as in the feed.
  const topGift = usePostTopGift(tokenId, ((item as any).totalTips || (item as any).tips || 0) > 0);
  const postGift = biggerGift(topGift, sentGift);
  const tipIcon = useRef<View | null>(null);
  const [tipBurst, setTipBurst] = useState(0);
  useEffect(() => {
    if (tokenId == null) return;
    const id = String(tokenId);
    setTipBurst(0);
    const leave = openPostGem(id, { light: false, measure: measureGem(() => tipIcon.current) });
    const quiet = subscribePostTipped((tipped) => { if (tipped === id) setTipBurst((n) => n + 1); });
    return () => { leave(); quiet(); };
  }, [tokenId]);
  // Profile reel: a post that is not a video or a photo (text, comic, article,
  // a paid post) is a still slide; nothing plays under it.
  const reelStill = useMemo(() => reelStillOf(item), [item]);
  const photoMedia = useMemo(() => (reelStill ? undefined : shortsPhotoMedia(item, true)), [item, reelStill]);
  const noVideo = !!photoMedia || !!reelStill;
  // Black behind a photo in every theme, as behind a video: the buttons and
  // words over it are white, and nobody could read them on a white backdrop.
  const appTheme = useAppTheme();
  const insets = useSafeAreaInsets();
  const clockRoom = useClockRoom();
  const scrollerBar = useScrollerBar();
  const barTop = scrollerBar.contentTop;
  const menuTop = insets.top - clockRoom + barTop;
  const scroller = appTheme.theme === "scroller";
  const photoBackdrop = "#000";
  // Clear until its photo is drawn, so the tapped picture under the pager stays
  // in view: this backdrop alone made a white (or black) page in between.
  const [photoShown, setPhotoShown] = useState(false);
  // A gated short's file is private: an entitled viewer plays a signed URL,
  // anyone else is refused one and keeps the poster.
  const viewer = useUser();
  const signedShort = !noVideo && videoNeedsAccess(item);
  const shortAccess = useVideoAccess((item as any).__playbackTokenId ?? tokenId, signedShort, viewer?.walletAddress || viewer?.address);
  // A locked clip the viewer cannot play said nothing: just its poster, and a
  // tap did nothing. Name the lock and open the way in, as the feed card does.
  const gate = useStreamAccessInfo(signedShort ? (item as any) : null)?.streamStatus;
  const subLocked = signedShort && !!gate?.isLockedWithSubscription;
  const otherLocked = signedShort && !subLocked && (!!gate?.isLockedWithPPV || !!gate?.isLockedWithLockContent);
  const showLockCard = (subLocked || otherLocked) && !shortAccess.data?.url;
  // Otherwise the same string FeedCard plays, so a card opened into the
  // viewer keeps its player: the HLS ladder when the post has one, else the MP4.
  const playbackUrl = usePlaybackUrl({ tokenId: (item as any).__playbackTokenId ?? tokenId, hlsUrl: item.hlsUrl });
  const photoSongUrl = photoMedia?.soundtrackUrl;
  // A photo short's song loads from its direct link (no redirect hops).
  const photoSongSrc = useDirectStream(photoSongUrl);
  const videoUrl = reelStill ? undefined : photoMedia ? photoSongSrc : (signedShort ? shortAccess.data?.url : playbackUrl) || undefined;
  const miniEntry = React.useSyncExternalStore(subscribeInAppVideoMini, getInAppVideoMini, getInAppVideoMini);
  // Home's Scroller feed follows Settings > "Post backgrounds in feeds"; a profile reel always shows them.
  const feedPostBg = React.useSyncExternalStore(subscribeFeedPostBg, feedPostBgEnabled, feedPostBgEnabled);
  const showPostBg = !onFeedMenu || feedPostBg;
  const { player, session: videoSession, ownsPlayer, active: ownsVideo } = usePostVideoPlayer(videoUrl, (p) => {
    // Shorts pause when the app is left; only a PiP window keeps them going.
    p.staysActiveInBackground = false;
    p.showNowPlayingNotification = false;
    p.loop = RUNS_ON || getIsLooping();
    p.muted = !activeItem || isMuted;
    p.bufferOptions = FEED_BUFFER_OPTIONS;
  }, true, !!miniEntry?.restoring && miniEntry.url === videoUrl);
  const ownsPlayerRef = useRef(ownsPlayer);
  ownsPlayerRef.current = ownsPlayer;
  // A video short's song plays with it (a photo short plays its song as the "video").
  const videoSongUrl = useMemo(() => (noVideo ? undefined : parseSoundtrack((item as any).description)?.url), [noVideo, item]);
  useVideoSoundtrack(videoUrl ? player : null, videoSongUrl);
  // Park a photo short's song at the start of its part as soon as it loads,
  // the next slides included, so it buffers the right place and the first
  // sound is the poster's part rather than the song's intro.
  useEffect(() => {
    const start = photoSongUrl ? soundWindow(photoSongUrl)?.start ?? 0 : 0;
    if (!start || !videoUrl || !ownsVideo) return;
    const park = () => { try { if (player.currentTime < start - 0.75) player.currentTime = start; } catch { /* released */ } };
    if (player.status === "readyToPlay") park();
    const sub = player.addListener("statusChange", ({ status }: any) => { if (status === "readyToPlay") park(); });
    return () => sub.remove();
  }, [player, videoUrl, photoSongUrl, ownsVideo]);
  const isActive = (activeItem && playbackAllowed) || pipPlayer === player;
  // Live window size, not a module-level snapshot: on iPad the pager cells
  // and tap zones were sized for the launch orientation.
  const { t, i18n } = useCopy();
  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = useUprightWindow();
  const immersivePhone = appTheme.theme === "immersive" && item.postType !== "short" && !onFeedMenu && !noVideo && SCREEN_WIDTH < 640;
  const navigation = useNavigation<any>();
  // A still slide or lock card links on to the post page. Hand it this slide's
  // post to paint at once and start its fetch now, like a feed card does,
  // instead of a blank page that waits for the request to leave after the push.
  const openPostPage = useCallback(() => {
    if (tokenId == null) return;
    seedPostDetail(tokenId, item);
    warmRequest(postWarmKey(tokenId), () => getNFT(tokenId));
    navigation.navigate(ScreenNames.FeedDetail, { postId: String(tokenId) });
  }, [navigation, tokenId, item]);
  const frameRef = useRef<View>(null);
  // Keep the poster and player in the same box while the track attaches.
  // Use only an earlier player measurement, never the thumbnail's shape.
  const [measuredSize, setIntrinsicSize] = useState({ width: 0, height: 0 });
  const openAspect = opening?.from.aspect ?? shownAspect(item);
  const intrinsicSize = useMemo(() => {
    if (measuredSize.height || noVideo || !videoUrl) return measuredSize;
    // A clip opened from a card is already on screen in that card's shape;
    // any other starts in the shape its upload was measured at.
    const ratio = knownVideoAspect(tokenId) ?? openAspect;
    return ratio ? { width: ratio, height: 1 } : measuredSize;
  }, [measuredSize, noVideo, videoUrl, tokenId, openAspect]);
  const rotationProbeUrl = videoUrl && /\.m3u8(\?|$)/i.test(videoUrl) ? getVideoUrl(tokenId) : videoUrl;
  useEffect(() => {
    let cancelled = false;
    setIntrinsicSize({ width: 0, height: 0 });
    const take = (size?: { width: number; height: number }) => {
      if (!size || !(size.width > 0) || !(size.height > 0)) return;
      const { width, height } = size;
      // Native track sizes (and the HLS ladder) omit the MP4 display matrix,
      // so a phone-shot portrait clip reports a landscape size.
      if (width > height && rotationProbeUrl) {
        void videoQuarterTurn(rotationProbeUrl, size).then(rotated => {
          if (!cancelled) setIntrinsicSize(rotated ? { width: height, height: width } : { width, height });
        });
        return;
      }
      setIntrinsicSize({ width, height });
    };
    try { take(player.videoTrack?.size); } catch {}
    let subs: { remove(): void }[] = [];
    try {
      subs = [
        player.addListener('videoTrackChange', event => take(event.videoTrack?.size)),
        player.addListener('sourceLoad', event => take(event.availableVideoTracks?.[0]?.size)),
      ];
    } catch {}
    return () => { cancelled = true; subs.forEach(sub => { try { sub.remove(); } catch {} }); };
  }, [player, rotationProbeUrl]);
  const miniDragY = useSharedValue(0);
  const miniStart = useSharedValue({ x: 0, y: 0 });
  const miniHandingOff = useSharedValue(false);
  // The picture left behind once the mini player has taken the decoder.
  const miniHandoffFade = useSharedValue(1);
  const backGrab = useSharedValue(0);
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const { showUserProfile } = useUserProfileSheet();

  const isLooping = useMediaLooping();
  useEffect(() => {
    if (!ownsVideo) return;
    try { player.loop = !!photoMedia || RUNS_ON || isLooping; } catch {}
    // Whoever plays it next (the mini player, its feed card) goes by the setting.
    return () => { try { player.loop = !!photoMedia || getIsLooping(); } catch {} };
  }, [player, photoMedia, isLooping, ownsVideo]);
  // Loop off (the default): the short that ends moves the viewer on to the next one.
  // Not while the person is typing or reading (comments, a DM or tip note, the
  // opened caption, the keyboard up): it plays again instead, and the next end
  // checks again, so the viewer carries on by itself once they are done.
  const engagedRef = useRef(false);
  useEffect(() => {
    if (!player || !isActive || photoMedia || !onPlayToEnd) return;
    const activeSince = Date.now();
    // One that already played out, in its feed card or before a swipe back,
    // has nothing left to show: it starts over instead of opening on its end.
    try { if (ownsPlayerRef.current() && !getIsLooping() && player.duration > 0 && player.currentTime >= player.duration - 0.15) player.currentTime = 0; } catch {}
    const sub = player.addListener("playToEnd", () => {
      // Back at the start by its own loop, not by a fault.
      if (RUNS_ON) noteShortSeek();
      if (getIsLooping() || !ownsPlayerRef.current() || !navigation.isFocused()) return;
      // A video opened from a Home card arrives on the card's player, which
      // may already sit at its end. Its first play here reports that old end
      // straight away, and the viewer paged on before the clip was shown
      // (Requests board). An end this soon after the short came up is not
      // one the viewer watched: play it from the start instead.
      const staleEnd = Date.now() - activeSince < STALE_END_MS;
      if (staleEnd) {
        // An old end can also arrive once the clip is already running again.
        // Sending it back to the start then is the restart it should prevent.
        try { if (player.playing && player.duration > 0 && player.currentTime < player.duration - 1) return; } catch { return; }
      }
      if (staleEnd || engagedRef.current || Keyboard.isVisible()) {
        if (!RUNS_ON || staleEnd) try { player.currentTime = 0; player.play(); } catch {}
        return;
      }
      onPlayToEnd(String(tokenId));
    });
    return () => sub.remove();
  }, [player, isActive, photoMedia, onPlayToEnd, navigation, tokenId]);
  // Watch time for the creator's stats. A photo short's soundtrack is not a watch.
  useEffect(() => trackPlayerWatchTime(player, noVideo ? null : tokenId), [player, noVideo, tokenId]);
  const itemThumbnail = item.postType === 'short' ? getShortsThumbnailUrl(tokenId) : resolveThumbnail(item);
  const thumbnail = photoMedia?.thumbnail || thumbnailOverride || (itemThumbnail === DEFAULT_BANNER_SENTINEL ? undefined : itemThumbnail);
  // Android draws a TextureView video inside the app's own frame, so every
  // video frame redrew and re-uploaded the whole screen: measured on a Galaxy
  // S24+, a short playing untouched was 98% late frames and taps landed a
  // second or two behind. A SurfaceView hands frames straight to the
  // compositor. Only a clip not known to be wide gets one: those can never be
  // dragged into the mini player (landscape only), which needs the texture to
  // clip and scale with the finger. Picked once per player, since the surface
  // type cannot change on a mounted view.
  const directSurface = useMemo(() => {
    if (Platform.OS !== "android" || (Platform.Version as number) < 29) return false;
    // Only the player's own measurement counts: poster shapes were off
    // (square and wide posters on clips that play fine on a surface), which
    // left every swiped-to short on the texture. A clip the player has
    // already shown to be properly wide keeps the texture for the mini
    // player drag; it learns that on first play (remembered below).
    // Any page can decode a wide clip. SurfaceView bypasses the anchored picture bounds.
    if (immersivePhone) return false;
    const aspect = knownVideoAspect(tokenId);
    return aspect == null || aspect < 1.2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);
  const minterAddress = item.minter || item.minterUser?.address || "";

  // `getAvatarUrl` answers the literal string "default-avatar" — not a URI —
  // when a creator has none, and it routes real URLs through the CDN image
  // transform, which 404s outright if the zone setting is ever off. Both used
  // to go straight into a bare expo-image with no background and no onError,
  // so the slot painted nothing at all over the video. Guarding the sentinel
  // and handing the rest to the shared Avatar is what every other surface in
  // the app does (FeedCardHeader, CommentItem, ProfileHeader…), and it brings
  // the initial-letter fallback web draws in AvatarFallback with it.
  const avatarUrl = (() => {
    const resolved = getAvatarUrl(item.minterUser?.avatarImageUrl || item.minterAvatarUrl, 48);
    return resolved && resolved !== "default-avatar" ? resolved : undefined;
  })();
  const username = item.minterUser?.username || item.minterUsername || "";
  const createdAt = (item as any).createdAt;
  // Scroller has no post row of its own, so the creator's line says when it was posted.
  const postAge = useMemo(() => (scroller ? formatPostAge(parsePostTimestamp(createdAt), i18n.language, t) : ""), [scroller, createdAt, i18n.language, t]);
  const subQuote = subLocked && DIGITAL_PURCHASES_ENABLED ? cheapestSubscriberQuote((item as any).plansDetails) : undefined;
  // The creator's badge after their name, the same lookup FeedCard uses.
  const badgeImg = item.minterUser?.hideBadgeAndBalance ? undefined : getBadgeUrlFor(item.minterUser || item);
  // Five deep and ending somewhere visible, matching FeedCard — the chain
  // stopped at `username` here, so a row that came back with only an address
  // rendered an empty name and, because the handle is conditional, no author
  // line whatever.
  const displayName =
    item.minterUser?.displayName ||
    item.minterDisplayName ||
    username ||
    shortWallet(item.minter);
  // The title carries the caption in practice: UploadScreen puts the composer
  // body into `name` and leaves `description` empty unless the author fills in
  // a separate one, so almost every live short has text here and nothing in
  // `description`. Rendering only the description shows no text at all on most
  // shorts, which is why both are drawn here (and now on web too).
  //
  // Trimmed before the emptiness test as well as the "untitled" one: a
  // whitespace-only name passes a bare truthiness check and draws a blank line
  // above the caption.
  const title = (() => {
    // A text post's words are the slide itself; no caption repeats them.
    if (reelStill && reelStill.kind !== "comic") return "";
    const raw = (item.name || item.title || "").trim();
    return raw.toLowerCase() === "untitled" ? "" : raw;
  })();
  // A description that only repeats the title is a second copy of the same
  // line — and a second translation request for text already going out.
  const rawDescription = reelStill && reelStill.kind !== "comic" ? "" : (photoMedia?.description ?? item.description ?? "").trim();
  const description = rawDescription !== title ? rawDescription : "";

  // Auto-translate the caption, the same way the feed card does.
  //
  // Shorts were the one place a reader's own language stopped at the feed: the
  // card under the thumbnail came back translated, and opening it handed the
  // original straight back.
  // A text post has no caption: its words are the slide, so those are what
  // translate, with the same Translate / See original under it.
  const slideText = reelStill?.kind === "text" ? reelStill.text ?? "" : "";
  const translationTexts = useMemo<Record<string, string>>(
    () => {
      const texts: Record<string, string> = { title, description };
      if (slideText) texts.slide = slideText;
      return texts;
    },
    [title, description, slideText],
  );
  const {
    isTranslated,
    translatedTexts,
    isLoading: translating,
    handleTranslate,
    handleShowOriginal,
    shouldShow: showTranslate,
  } = useTranslation(translationTexts, item.detectedLanguage, true, true);
  // Once offered, Translate keeps its seat on this post: the caption and the
  // buttons under it jumped when the text turned out to need no translating.
  const [translateSeat, setTranslateSeat] = useCellState(false, [tokenId]);
  if (showTranslate && !translateSeat) setTranslateSeat(true);
  const shownTitle = (isTranslated ? translatedTexts.title : title) || "";
  const shownDescription = (isTranslated ? translatedTexts.description : description) || "";
  const shownStill = useMemo(
    () => (reelStill && slideText && isTranslated && translatedTexts.slide ? { ...reelStill, text: translatedTexts.slide } : reelStill),
    [reelStill, slideText, isTranslated, translatedTexts.slide],
  );

  const userAddress = user?.address || user?.walletAddress || "";
  // What one reaction from this viewer counts for — their badge multiplier.
  const voteWeight = useEngagementWeight();
  // Who reacted what is the author's to see, so the ⓘ in the tray only exists
  // on your own shorts (the API withholds the list from everyone else too).
  const isOwnShort = !!(
    userAddress && minterAddress && userAddress.toLowerCase() === minterAddress.toLowerCase()
  );
  const [relation, setRelation] = useKeyedState<{ following: boolean; pending: boolean } | null>(
    minterAddress ? minterAddress.toLowerCase() : String(tokenId), null,
  );
  const canFollow = !!minterAddress && !isOwnShort && !(relation
    ? relation.following || relation.pending
    : (item as any).isFollowing || (item as any).isFollowRequestPending);
  const followCreator = () => requireAuth(async () => {
    if (!canFollow || !userAddress) return;
    setRelation({ following: false, pending: true });
    try {
      const result = await followUser(userAddress.toLowerCase(), minterAddress.toLowerCase());
      setRelation({ following: result.status !== "pending", pending: result.status === "pending" });
    } catch {
      setRelation(null);
      toastError(t("postOptions.followUpdateFailed"));
    }
  });
  // Only a public post can be reposted, quoted or embedded — see FeedCard.
  const isPublicShort = !(item as any).visibility || (item as any).visibility === "public";

  // Shared overlay — every surface showing this post reads the same numbers.
  const engagementKey = engagementKeyOf(item);
  const {
    isLiked: liked,
    isDisliked: disliked,
    isReposted: reposted,
    isSaved,
    likeCount,
    dislikeCount,
    repostCount,
    myReaction,
    reactionCounts,
  } = useEngagement(item);
  const saveCount = usePostSaveCount(tokenId, !!isSaved);

  // Share counter = reposts + link copies. The floor is the copies made this
  // session; taking max() rather than adding a delta is what stops a copy
  // being counted twice once the refetched server total already contains it.
  const { data: linkCopyCount = 0 } = usePostLinkCopyCount(tokenId);
  const linkCopyFloor = useLinkCopyFloor(tokenId);
  const shareCount = repostCount + Math.max(linkCopyCount, linkCopyFloor);
  const trackLinkCopy = useTrackPostLinkCopy();

  // Opening the thumb tray must not rebuild the player and pager gestures.
  // Pause the chrome timer through a ref, then give it a full interval on close.
  const tray = useMessageMenu<{ tokenId: typeof tokenId }>();
  const closeTray = tray.close;
  const pickerOpen = useRef(false);
  const restartAutoHide = useRef<(() => void) | null>(null);
  const onTrayVisibility = useCallback((open: boolean) => {
    pickerOpen.current = open;
    setTrayOpen(open);
    restartAutoHide.current?.();
  }, []);
  useEffect(() => {
    if (!activeItem) closeTray();
  }, [activeItem, closeTray]);
  const [showReactionInfo, setShowReactionInfo] = useState(false);
  const [showComments, setShowComments] = useState(false);
  // Comments take 75%: at half height the sheet held barely two comments.
  const splitHeight = itemHeight * (scroller ? 0.59 : 0.75);
  // The comments sheet's slide offset, shared so the player shrinks and grows
  // in the same frames the sheet moves — opening, closing and following a
  // drag — instead of snapping to half height before the sheet has arrived
  // and back to full only after it has gone.
  const commentsSlide = useSharedValue(itemHeight);
  const playerStyle = useAnimatedStyle(() => {
    const shown = Math.min(splitHeight, Math.max(0, splitHeight - commentsSlide.value));
    return { height: Math.max(0, itemHeight - shown) };
  }, [itemHeight, splitHeight]);
  // A wide clip leaves the screen above and below it empty. What goes there
  // follows the theme: a plain stage with the video as a rounded card on
  // System, the picture's reflection on Osaka and Glass, and the picture's
  // own colours carried outward on every other theme.
  const watchInset = immersivePhone && videoUrl
    ? immersiveWatchTop(appTheme.theme, SCREEN_WIDTH, itemHeight, intrinsicSize.width, intrinsicSize.height, insets.top)
    : null;
  const watch = watchInset !== null;
  const watchTop = watchInset ?? 0;
  const watchBottom = watchTop + (watch ? SCREEN_WIDTH * intrinsicSize.height / intrinsicSize.width : 0);
  // The view, the two competing gestures and the handoff must use one rectangle.
  const viewerPicture = useCallback((width: number, height: number, iw: number, ih: number) => {
    'worklet';
    const rect = containedPicture(width, height, iw, ih);
    if (!watch) return rect;
    return { ...rect, top: middleTop(height, rect.height, insets.top) };
  }, [watch, insets.top]);
  const wideClip = watch || (!noVideo && intrinsicSize.height > 0 && intrinsicSize.width / intrinsicSize.height >= WIDE_CLIP_ASPECT);
  const wideStage = !wideClip ? null
    : watch || scroller || appTheme.theme === 'system' || appTheme.theme === 'minimal' ? 'clean' as const
    : appTheme.theme === 'osaka' || appTheme.theme === 'glass' ? 'floor' as const
    : 'glow' as const;
  const cleanStage = wideStage === 'clean';
  const fillsWide = !!wideStage && !cleanStage && !!WideVideoFill && !showComments;
  const storyboard = useMemo(() => toStoryboard(item.storyboard), [item.storyboard]);
  const restPicture = useMemo(
    () => viewerPicture(SCREEN_WIDTH, itemHeight, intrinsicSize.width, intrinsicSize.height),
    [SCREEN_WIDTH, itemHeight, intrinsicSize, viewerPicture],
  );
  // Two fingers zoom into the picture while they are down; it settles back
  // when they lift.
  const pinchScale = useSharedValue(1);
  const pinchX = useSharedValue(0);
  const pinchY = useSharedValue(0);
  const pinching = useSharedValue(false);
  const pinchFrom = useSharedValue({ x: 0, y: 0 });
  /**
   * At rest the picture box is the whole frame; the video view inside it is
   * boxed by videoBoxStyle from the rotation-corrected shape.
   *
   * While it is dragged down into the mini player it is boxed to the picture
   * itself. The frame carries a black fill (and the video surface its own
   * black letterbox) the full height of the screen. Scaled down with the
   * video while the viewer's backdrop fades out, those showed as solid bands
   * above and below the picture until the mini player covered them. Only a
   * landscape clip with a known size can be dragged, and at the moment the
   * box switches the backdrop is still black behind it, so the switch itself
   * draws nothing.
   */
  const growing = !!opening && !opening.done;
  const pictureStyle = useAnimatedStyle(() => {
    const shown = Math.min(splitHeight, Math.max(0, splitHeight - commentsSlide.value));
    const frameHeight = Math.max(0, itemHeight - shown);
    const drag = minimizeDrag(miniDragY.value, SCREEN_WIDTH, itemHeight);
    const picture = viewerPicture(SCREEN_WIDTH, frameHeight, intrinsicSize.width, intrinsicSize.height);
    const boxed = (drag.translateY > 0 || miniHandingOff.value) && intrinsicSize.width > 0 && picture.width > 0;
    if (!boxed) {
      return {
        // Hidden: an upright clip drawn to fill (see videoBoxStyle) is cut at the frame.
        position: 'absolute', left: 0, top: 0, width: SCREEN_WIDTH, height: frameHeight,
        // Growing out of a card, the sides cut here are still in view on the card.
        overflow: growing ? 'visible' : 'hidden', borderRadius: 0, opacity: 1,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
      };
    }
    const move = pictureBoxTranslate(SCREEN_WIDTH, frameHeight, picture, drag);
    return {
      position: 'absolute', left: picture.left, top: picture.top, width: picture.width, height: picture.height,
      overflow: 'hidden',
      // Rounds into the mini player's corners as it shrinks toward it.
      borderRadius: (MINI_RADIUS * drag.amount) / Math.max(0.01, drag.scale),
      opacity: miniHandoffFade.value,
      transform: [{ translateX: move.translateX }, { translateY: move.translateY }, { scale: drag.scale }],
    };
  }, [SCREEN_WIDTH, itemHeight, splitHeight, intrinsicSize, viewerPicture, growing]);
  /** The full frame inside the picture box, so the video stays where it was. */
  const pictureContentStyle = useAnimatedStyle(() => {
    const shown = Math.min(splitHeight, Math.max(0, splitHeight - commentsSlide.value));
    const frameHeight = Math.max(0, itemHeight - shown);
    const picture = viewerPicture(SCREEN_WIDTH, frameHeight, intrinsicSize.width, intrinsicSize.height);
    const boxed = (miniDragY.value > 0 || miniHandingOff.value) && intrinsicSize.width > 0 && picture.width > 0;
    return {
      position: 'absolute', width: SCREEN_WIDTH, height: frameHeight,
      left: boxed ? -picture.left : 0, top: boxed ? -picture.top : 0,
    };
  }, [SCREEN_WIDTH, itemHeight, splitHeight, intrinsicSize, viewerPicture]);
  // Clips narrower than this fill the screen. Scroller shows them whole, but on
  // iPhone a phone-shaped one reaches the top, behind the clock.
  const fillBelow = !scroller ? WIDE_CLIP_ASPECT : clockRoom > 0 ? 0.62 : 0;
  /**
   * The video view sits in the picture rect, not the whole frame. A clip
   * stored sideways with a rotate flag reports its stored wide size to the
   * native view, which squashed the upright picture into a 16:9 box. Sized
   * from the corrected shape and told to fill, it draws at its true aspect,
   * and any gap around it shows the blurred backdrop instead of a hard black
   * edge running through the buttons.
   */
  const videoBoxStyle = useAnimatedStyle(() => {
    const shown = Math.min(splitHeight, Math.max(0, splitHeight - commentsSlide.value));
    const frameHeight = Math.max(0, itemHeight - shown);
    // At rest an upright clip fills the whole screen edge to edge (cropped,
    // never letterboxed) unless Settings asks for the whole video; wide clips keep their stage, and the comments split
    // and the mini player drag show the whole picture again.
    const rest = shown <= 0 && miniDragY.value <= 0 && !miniHandingOff.value;
    const iw = intrinsicSize.width, ih = intrinsicSize.height;
    const fill = !shortsWhole && !watch && rest && iw > 0 && ih > 0 && iw / ih < fillBelow;
    const coverScale = fill ? Math.max(SCREEN_WIDTH / iw, frameHeight / ih) : 0;
    const picture = fill
      ? { width: iw * coverScale, height: ih * coverScale, left: (SCREEN_WIDTH - iw * coverScale) / 2, top: (frameHeight - ih * coverScale) / 2 }
      : viewerPicture(SCREEN_WIDTH, frameHeight, iw, ih);
    // The rounded card is for the full frame at rest: it squares off for the
    // comments split and for the drag into the mini player.
    const card = !watch && cleanStage && shown <= 0 && miniDragY.value <= 0 && !miniHandingOff.value && picture.width > CLEAN_STAGE_INSET * 4;
    const fit = card ? (picture.width - CLEAN_STAGE_INSET * 2) / picture.width : 1;
    return {
      position: 'absolute', left: picture.left, top: picture.top, width: picture.width, height: picture.height,
      overflow: card ? 'hidden' : 'visible',
      borderRadius: card ? CLEAN_STAGE_RADIUS / fit : 0,
      transform: [{ translateX: pinchX.value }, { translateY: pinchY.value }, { scale: fit * pinchScale.value }],
    };
  }, [SCREEN_WIDTH, itemHeight, splitHeight, intrinsicSize, cleanStage, fillBelow, viewerPicture, watch, shortsWhole]);
  const pictureKnown = intrinsicSize.width > 0 && intrinsicSize.height > 0;
  /** Where videoBoxStyle rests, for the clip to grow into. */
  const restClip = useMemo(() => {
    const { width: iw, height: ih } = intrinsicSize;
    if (!shortsWhole && !watch && iw > 0 && ih > 0 && iw / ih < fillBelow) {
      const cover = Math.max(SCREEN_WIDTH / iw, itemHeight / ih);
      return { width: iw * cover, height: ih * cover, left: (SCREEN_WIDTH - iw * cover) / 2, top: (itemHeight - ih * cover) / 2 };
    }
    const inset = !watch && cleanStage && restPicture.width > CLEAN_STAGE_INSET * 4 ? CLEAN_STAGE_INSET : 0;
    const height = restPicture.width > 0 ? restPicture.height * (1 - inset * 2 / restPicture.width) : 0;
    return { width: restPicture.width - inset * 2, height, left: restPicture.left + inset, top: restPicture.top + (restPicture.height - height) / 2 };
  }, [intrinsicSize, shortsWhole, watch, fillBelow, SCREEN_WIDTH, itemHeight, cleanStage, restPicture]);
  // A tiny poster is enough to blur, and cheap to decode for every row.
  const backdropSource = item.postType === 'short' ? getShortsThumbnailUrl(tokenId, 120) : thumbnail;
  const miniChromeStyle = useAnimatedStyle(() => ({ opacity: 1 - miniReveal.value }));
  // A parked offset is only "gone" relative to the size it was parked at; if
  // the item grows while comments are shut, push it clear so it can't read as
  // a sliver of open sheet. The sheet re-seats it at its own height on open.
  useEffect(() => {
    if (!showComments) commentsSlide.value = Number.MAX_SAFE_INTEGER;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemHeight]);

  useEffect(() => {
    if (!isActive) return;
    onCommentsVisibilityChange(showComments);
    return () => onCommentsVisibilityChange(false);
  }, [isActive, showComments, onCommentsVisibilityChange]);
  const [showShareToDm, setShowShareToDm] = useState(false);
  const { isSignedIn: viewerSignedIn } = useAuthState();
  const [isPlaying, setIsPlaying] = useState(true);
  const [isPausedByUser, setIsPausedByUser] = useState(false);
  useEffect(() => {
    if (activeItem) onPauseChange(isPausedByUser);
  }, [activeItem, isPausedByUser, onPauseChange]);
  const pausedByUserRef = useRef(isPausedByUser);
  pausedByUserRef.current = isPausedByUser;
  const itemNavigation = useNavigation();
  const [firstFrameRendered, setFirstFrameRendered] = useState(false);
  const [surfaceVersion, setSurfaceVersion] = useState(0);
  useEffect(() => {
    if (!ownsVideo) setFirstFrameRendered(false);
  }, [ownsVideo]);
  // Once the frame is committed, so the page never shows without its picture.
  const startOpening = opening?.start;
  useEffect(() => {
    if (!firstFrameRendered || !startOpening) return;
    const frame = requestAnimationFrame(startOpening);
    return () => cancelAnimationFrame(frame);
  }, [firstFrameRendered, startOpening]);
  // The still is often from later in the clip than its first frame, so a hard cut
  // read as the picture jumping sideways. On iPhone the clip melts in over it.
  const melts = Platform.OS === "ios";
  const pictureIn = useSharedValue(firstFrameRendered ? 1 : 0);
  const [stillGone, setStillGone] = useState(firstFrameRendered);
  useEffect(() => {
    if (!firstFrameRendered) { pictureIn.value = 0; setStillGone(false); return; }
    if (!melts) { pictureIn.value = 1; setStillGone(true); return; }
    pictureIn.value = withTiming(1, { duration: 160 });
    const timer = setTimeout(() => setStillGone(true), 180);
    return () => clearTimeout(timer);
  }, [firstFrameRendered, melts, pictureIn]);
  const pictureInStyle = useAnimatedStyle(() => ({ opacity: pictureIn.value }));
  const onCoverShown = opening && !opening.from.showing ? opening.start : undefined;
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const captionGlide = useTextGlide(setCaptionExpanded, [tokenId]);
  engagedRef.current = showComments || showShareToDm || showTipModal || captionExpanded;
  /** A hold on the right: the rate it plays at until let go (or unlocked). */
  const [holdRate, setHoldRate] = useState<number | null>(null);
  /** A hold on the left: how many times normal speed it runs backwards. */
  const [rewindRate, setRewindRate] = useState<number | null>(null);
  /** Dragged down during the hold, so it keeps going after the finger lifts. */
  const holdLockedRef = useRef(false);
  const lockedHoldRef = useRef<"speed" | "rewind" | null>(null);
  const [seekFlash, setSeekFlash] = useState<{ side: -1 | 1; total: number; run: number } | null>(null);
  const seekFlashOpacity = useRef(new Animated.Value(0)).current;
  /** Side and running total of a double-tap jump, so more taps keep adding. */
  const seekRunRef = useRef<{ side: -1 | 1; total: number } | null>(null);
  const [overlaysHidden, setOverlaysHidden] = useState(false);
  /** The same clear, reached by playing untouched for AUTO_HIDE_MS. Kept apart
   *  from `overlaysHidden` so a tap can undo it without also undoing a swipe
   *  the viewer meant, and so it can re-arm itself while a swipe must not. */
  const [autoHidden, setAutoHidden] = useState(false);

  /** Faded rather than unmounted, so the chrome does not re-layout on the way
   *  back in — web animates the same 250ms easeOut opacity. */
  const opened = !opening || opening.revealed;
  const chromeOpacity = useRef(new Animated.Value(opened ? 1 : 0)).current;
  /** Touch origin for the swipe-down, read on the UI thread by hidePan. */
  const panStart = useSharedValue({ x: 0, y: 0 });
  const overlayHeight = useSharedValue(0);
  const restorePanStart = useSharedValue({ x: 0, y: 0 });

  // Keep the playback clock out of layout and Fabric commits while paging.
  const progress = useRef(new Animated.Value(0)).current;
  const lineOnBar = scroller && (!!onFeedMenu || overBar);
  const scrubHeight = lineOnBar ? BAR_SCRUB_HEIGHT : SCRUB_HEIGHT;
  const trackWidth = Math.max(1, SCREEN_WIDTH - (lineOnBar ? 0 : EDGE * 2));
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 0, duration: 0, useNativeDriver: true, isInteraction: false,
    }).start();
    return () => progress.stopAnimation();
  }, [progress]);
  const durationRef = useRef(0);
  /** Where the clip begins inside the player: a photo short plays one part of its song. */
  const clipStartRef = useRef(0);
  const [scrubbing, setScrubbing] = useState(false);
  /** Where the finger is while scrubbing, for the frame preview above it. */
  const [scrubRatio, setScrubRatio] = useState(0);
  /** Read by the time listener, which is subscribed once per player. */
  const scrubbingRef = useRef(false);

  // Double-tap Like / triple-tap Love gesture and animation.
  const lastTapRef = useRef(0);
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The first tap pauses/resumes immediately. If tap two arrives, put that
   *  reversible toggle back before resolving Like/Love. */
  const singleTapToggledPlaybackRef = useRef(false);
  /** A single tap's pause, or its hiding of the buttons, waits
   *  PAUSE_TAP_DELAY_MS so a double tap (a like) never does either; tap two
   *  cancels it. */
  const pendingPauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelPendingPause = () => {
    if (!pendingPauseTimerRef.current) return false;
    clearTimeout(pendingPauseTimerRef.current);
    pendingPauseTimerRef.current = null;
    return true;
  };
  /** Chrome state from before a single tap hid/showed the buttons, so tap two
   *  of a double tap (a like) can put it back. */
  const singleTapChromeRef = useRef<{ overlaysHidden: boolean; autoHidden: boolean } | null>(null);
  const tapAnimProgress = useRef(new Animated.Value(0)).current;
  const [tapAnimReaction, setTapAnimReaction] = useState<TapBurstReaction | null>(null);
  const [tapAnimPos, setTapAnimPos] = useState({ x: 0, y: 0 });
  const [tapAnimRun, setTapAnimRun] = useState(0);
  const [tapAnimTilt, setTapAnimTilt] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const longPressActiveRef = useRef(false);
  const activeLongPressKindRef = useRef<"speed" | "rewind" | "tools" | null>(null);
  const wasPlayingBeforeLongPress = useRef(true);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const resetTapSequence = useCallback(() => {
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = null;
    if (pendingPauseTimerRef.current) clearTimeout(pendingPauseTimerRef.current);
    pendingPauseTimerRef.current = null;
    tapCountRef.current = 0;
    lastTapRef.current = 0;
    singleTapToggledPlaybackRef.current = false;
    singleTapChromeRef.current = null;
    seekRunRef.current = null;
  }, []);

  useEffect(() => () => {
    if (pendingPauseTimerRef.current) clearTimeout(pendingPauseTimerRef.current);
  }, []);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
      resetTapSequence();
      tapAnimProgress.stopAnimation();
    };
  }, [resetTapSequence, tapAnimProgress]);

  // Native play events can arrive after the pager has moved. Every path that
  // can start playback reads this ref so a recycled/inactive cell cannot bring
  // back audio from the short that just left the screen.
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  /** Playing ahead of becoming active because the pager is dragging it in. */
  const peekingRef = useRef(false);
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  // FlatList also retains its initial cells after they leave the window.
  // Keep those players empty, and let neighbours buffer only after settling.
  const { liteMode } = useDataSaver();
  const playerSource = miniEntry?.player === player || isActive || (isNearby && !liteMode) ? videoUrl || null : null;
  // Keep the previous clip buffered for a reversal. On iPhone only the next
  // clip needs a second video surface, and only while the viewer is in front.
  const warmView = warmPicture && isNearby && !liteMode && !isLowEndDevice();
  const viewMounted = !!player && ownsVideo && !noVideo && (isActive || warmView);
  const viewMountedRef = useRef(viewMounted);
  viewMountedRef.current = viewMounted;
  useEffect(() => {
    if (!viewMounted) setFirstFrameRendered(false);
  }, [viewMounted]);
  // The poster sits over the video until the native view says a frame is up,
  // and it says so once per view. A view that stayed mounted while its short
  // was set aside (swiped to a neighbour, a sheet or Control Center over the
  // app) already has its frame and never says it again, so the short played
  // on under its own poster: a still picture with the sound and progress bar
  // running, through pause, play and seeking. If the clock is moving while the
  // poster is still up, the picture is there: show it. On Android it may also be
  // going to another view of the same clip, so take the player back first.
  useEffect(() => {
    if (!viewMounted || !isActive || firstFrameRendered) return;
    let startAt: number | null = null;
    let takenBack = Platform.OS !== 'android';
    const timer = setInterval(() => {
      let at = 0;
      let playing = false;
      try { playing = player.playing; if (playing) at = toldPlace(player) ?? 0; } catch { return; }
      if (!playing) { startAt = null; return; }
      if (startAt == null) { startAt = at; return; }
      if (Math.abs(at - startAt) < 0.75) return;
      if (!takenBack && ownsPlayerRef.current() && !isPictureInPicturePlayer(player)) {
        takenBack = true;
        startAt = at;
        setSurfaceVersion(version => version + 1);
        return;
      }
      clearInterval(timer);
      if (Platform.OS === 'ios' && ownsPlayerRef.current() && !isPictureInPicturePlayer(player)) {
        setSurfaceVersion(version => version + 1);
      }
      setFirstFrameRendered(true);
      require('../libs/errorReporter').reportError('ShortsViewer', ['poster lifted without first frame event'], {
        level: 'info', metadata: { postId: tokenId },
      });
    }, 400);
    return () => clearInterval(timer);
  }, [viewMounted, isActive, firstFrameRendered, player, tokenId]);
  const mayRecover = () => isActiveRef.current && ownsPlayerRef.current() && itemNavigation.isFocused()
    && !pausedByUserRef.current && !videoSession.userPaused && !scrubbingRef.current
    && !longPressActiveRef.current && !isPictureInPicturePlayer(player)
    && !postMediaIsTransferring(videoSession) && canStartVideo(player);
  const { recovery, phase: playbackPhase, recoverFrozenClock } = usePlaybackRecovery(player, videoUrl, {
    component: 'ShortsViewer', postId: tokenId, lateStallHandover: true, recoverWhileVisible: mayRecover,
    allowed: () => ownsPlayerRef.current() && (isActiveRef.current && itemNavigation.isFocused() || isPictureInPicturePlayer(player)) && canStartVideo(player),
  });
  useShortFrameWatch(player, isActive && viewMounted && isPlaying && !isPausedByUser && !noVideo, {
    wanted: () => mayRecover() && recovery.wanted && !recovery.replacing,
    onFreeze: (repeated) => {
      if (repeated) recovery.fail('frozen-picture');
      else setSurfaceVersion(version => version + 1);
      require('../libs/errorReporter').reportError('ShortsViewer', [repeated ? 'frozen picture reload' : 'frozen picture reattached'], {
        level: 'info', metadata: { postId: tokenId },
      });
    },
  });
  const firstFrameRef = useRef(firstFrameRendered);
  firstFrameRef.current = firstFrameRendered;
  useStuckShortReport(noVideo || !ownsVideo ? null : player, isActive, {
    postId: tokenId, source: videoUrl,
    // Not "the app asked it to play": a Short the app forgot to ask is stuck too.
    wanted: () => !pausedByUserRef.current && !scrubbingRef.current && !longPressActiveRef.current && itemNavigation.isFocused(),
    onFreeze: recoverFrozenClock,
    onStuck: () => {
      noteActiveShortStuck();
      // A Short wanted on screen whose player reports "idle" holds no item at
      // all (it was emptied while the cell kept its source as loaded), so no
      // play or retry can ever start it. Give it its source again, once.
      if (!videoUrl || !ownsPlayerRef.current() || isPictureInPicturePlayer(player)) return;
      let idle = false;
      try { idle = player.status === "idle"; } catch { return; }
      if (!idle) return;
      replaceVideoSource(player, videoUrl, { immediate: true }).then(() => {
        if (isActiveRef.current && !pausedByUserRef.current && itemNavigation.isFocused()) playIfActive();
      }).catch(() => {});
      require('../libs/errorReporter').reportError('ShortsViewer', ['idle short reattached'], {
        level: 'info', metadata: { postId: tokenId },
      });
    },
    onMove: () => {
      noteActiveShortStarted(tokenId);
      if (recovery.wanted && recovery.phase !== 'playing' && !recovery.replacing) recovery.progress();
    },
    firstFrame: () => firstFrameRef.current,
    detail: () => ({
      asked: recovery.wanted, phase: recovery.phase, owns: ownsPlayerRef.current(), canStart: canStartVideo(player),
      peeking: peekingRef.current, viewMounted: viewMountedRef.current,
    }),
  });
  // On a phone that cannot load three Shorts at once, the neighbours wait
  // until this one moves (libs/shortsNeighbourGate). A Short with nothing to
  // load, or one that has failed, does not hold them up.
  useEffect(() => {
    if (!isActive) return;
    noteActiveShort(tokenId);
    if (!videoUrl || noVideo || playbackPhase === 'failed') noteActiveShortStarted(tokenId);
  }, [isActive, tokenId, videoUrl, noVideo, playbackPhase]);
  // A lapsed signature fails like a broken file; fetch a fresh one.
  const refetchShortAccess = shortAccess.refetch;
  useEffect(() => {
    if (playbackPhase === 'failed' && shortAccess.data?.private && isVideoAccessExpiring(shortAccess.data)) void refetchShortAccess();
  }, [playbackPhase, shortAccess.data, refetchShortAccess]);
  // A ladder that will not play is retired for the session. videoUrl then
  // resolves to the MP4, and the isActive effect below starts its player.
  useEffect(() => {
    if (playbackPhase === 'failed') markHlsFailed(videoUrl);
  }, [playbackPhase, videoUrl]);
  const stopPlayback = useCallback(() => {
    if (!ownsPlayerRef.current() || postMediaIsTransferring(videoSession) || isPictureInPicturePlayer(player)) return;
    recovery.stop();
    try {
      player.pause();
      // "Now playing" is not dropped here: doing it on every swipe switched
      // the phone's audio session to mixing and back as the next short
      // started (libs/backgroundVideoAudio lets it go once things are quiet).
      setPlayerProp(player, "staysActiveInBackground", false);
      if (!isActiveRef.current) setPlayerProp(player, "muted", true);
    } catch {}
    setIsPlaying(false);
  }, [player, recovery, videoSession]);

  const playIfActive = useCallback(() => {
    if (!ownsPlayerRef.current()) return false;
    if (!videoUrl) return false;
    if ((!isActiveRef.current && !isPictureInPicturePlayer(player)) || !canStartVideo(player)) {
      stopPlayback();
      return false;
    }
    try {
      videoSession.userPaused = false;
      recovery.start();
      setIsPlaying(true);
      return true;
    } catch {
      return false;
    }
  }, [player, stopPlayback, recovery, videoUrl, videoSession]);

  useSettledVideoSource(player, isPictureInPicturePlayer(player) ? videoUrl || null : playerSource, isActive, () => {
    // Android's replaceAsync resolves when prepare() is queued, before
    // playing becomes true. ExoPlayer keeps the active cell's play request
    // through buffering. Repeating it here races the first native start.
    if (Platform.OS === "android") return;
    if (recovery.wanted && !pausedByUserRef.current && itemNavigation.isFocused()) playIfActive();
  }, () => recovery.fail('source-rejected'), videoSession, true, warmView ? 0 : undefined);

  // A mini player or PiP can release the right to play after this cell has
  // already become visible. Retry only the start that was blocked by it.
  const startBlocked = useRef(false);
  const canPlayHere = canStartVideo(player);
  useEffect(() => {
    if (!ownsVideo || !isActive) { startBlocked.current = false; return; }
    if (!canPlayHere) { startBlocked.current = true; return; }
    if (!startBlocked.current) return;
    startBlocked.current = false;
    if (!pausedByUserRef.current && itemNavigation.isFocused() && !recovery.wanted) playIfActive();
  }, [canPlayHere, isActive, ownsVideo, player, itemNavigation, recovery, playIfActive]);

  useEffect(() => {
    if (!player || !ownsVideo || !ownsPlayerRef.current()) return;
    try {
      // Reading throws on a released player; the writes below only happen
      // when the value changes (see libs/playerProps).
      void player.playing;
      setPlayerProp(player, "staysActiveInBackground", isPictureInPicturePlayer(player));
      if (isPictureInPicturePlayer(player)) setPlayerProp(player, "showNowPlayingNotification", true);
    } catch {
      // Released between close and reopen: nothing to play on this one.
      return;
    }
    if (isActive) {
      peekingRef.current = false;
      requestFeedVideoFocus(stopPlayback);
      requestAudioFocus(stopPlayback);
      setPlayerProp(player, "muted", isMutedRef.current);
      if (pausedByUserRef.current || (miniEntry?.restoring && miniEntry.player === player && !player.playing)) {
        setIsPlaying(false);
        setIsPausedByUser(true);
      } else {
        // A short opened while another video floats in the mini player is a
        // new choice of what to watch: the mini player gives way. It used to
        // keep the only right to play, so the new short opened on a still
        // frame until a second tap (Requests board). Its own hand-off (this
        // player) and a mini player being restored are left alone.
        const floating = getInAppVideoMini();
        if (floating && floating.player !== player && !floating.restoring && !floating.onReady
          && itemNavigation.isFocused()) closeInAppVideoMini();
        playIfActive();
        setIsPausedByUser(false);
      }
    } else {
      if (!peekingRef.current) stopPlayback();
      if (!activeItem) setIsPausedByUser(false);
    }
    return () => {
      // Becoming the active short is no reason to stop the peek it is playing.
      if (!isActive && peekingRef.current) return;
      stopPlayback();
      releaseFeedVideoFocus(stopPlayback);
      releaseAudioFocus(stopPlayback);
    };
  }, [isActive, activeItem, player, playIfActive, stopPlayback, itemNavigation, ownsVideo]);

  // The pager's handle on this short while a drag is under way. Everything
  // here acts on the player directly: a drag frame must not re-render.
  const peekReadyRef = useRef(false);
  peekReadyRef.current = viewMounted && warmView && playbackAllowed && !noVideo && !!videoUrl;
  useEffect(() => {
    if (!registerPeek || noVideo) return;
    const key = peekKeyOf(item);
    const quiet = (fn: () => void) => { try { fn(); } catch {} };
    registerPeek(key, {
      start: () => {
        if (peekingRef.current || isActiveRef.current || !peekReadyRef.current) return;
        if (!ownsPlayerRef.current() || !canStartVideo(player) || !itemNavigation.isFocused()) return;
        quiet(() => {
          // Only a loaded player: play() before its source lands would start
          // it later, off screen.
          if (player.status !== "readyToPlay" || player.playing) return;
          peekingRef.current = true;
          setPlayerProp(player, "muted", true);
          player.play();
        });
      },
      stop: (rewind) => {
        if (!peekingRef.current) return;
        peekingRef.current = false;
        if (isActiveRef.current || !ownsPlayerRef.current() || isPictureInPicturePlayer(player)) return;
        quiet(() => {
          player.pause();
          // The next short starts from the top when it is reached for real;
          // one swiped back to keeps its spot.
          if (rewind) player.currentTime = 0;
        });
      },
      settled: (onScreen) => {
        quiet(() => {
          if (!ownsPlayerRef.current() || isPictureInPicturePlayer(player) || postMediaIsTransferring(videoSession)) return;
          if (onScreen && isActiveRef.current) {
            peekingRef.current = false;
            if (player.muted === isMutedRef.current) return;
            // Left quiet by a swipe that never handed the sound back: the
            // short played on with no sound until the next swipe.
            setPlayerProp(player, "muted", isMutedRef.current);
            require('../libs/errorReporter').reportError('ShortsViewer', ['short sound restored after swipe'], {
              level: 'info', metadata: { postId: item.tokenId ?? item.id, playing: player.playing },
            });
          } else if (!isActiveRef.current && (peekingRef.current || player.playing)) {
            peekingRef.current = false;
            setPlayerProp(player, "muted", true);
            player.pause();
          }
        });
      },
    });
    return () => registerPeek(key, null);
  }, [registerPeek, noVideo, item, player, itemNavigation, videoSession]);
  useEffect(() => () => {
    if (!peekingRef.current) return;
    peekingRef.current = false;
    try { player.pause(); } catch {}
  }, [player]);

  // The system pauses every player when the app goes to the background (lock
  // screen, another app, a notification) and nothing started it again, so the
  // short sat frozen on a frame until it was swiped away. Coming back resumes
  // the short being watched unless the viewer had paused it.
  useEffect(() => {
    if (!isActive) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || pausedByUserRef.current || !itemNavigation.isFocused()) return;
      try { if (!player.playing) playIfActive(); } catch {}
    });
    return () => sub.remove();
  }, [isActive, player, playIfActive, itemNavigation]);

  /**
   * The timeline clock. Only the short being watched runs one: expo-video's
   * Android time-update timer re-posts itself on the main looper and is not
   * stopped by release, so leaving it on for the preloaded neighbours would
   * leave a 4 Hz native timer per short behind for the life of the session.
   */
  useEffect(() => {
    if (!isActive || !ownsVideo) return;
    // A drag on the bar that was cut short by the swipe away (the gesture is
    // switched off under the finger) never said it had ended, and the bar
    // then ignored the clock for good.
    scrubbingRef.current = false;
    setScrubbing(false);
    try { player.timeUpdateEventInterval = 0.25; } catch { return; }
    let disposed = false;
    let heardAt = Date.now();
    const show = (currentTime: number) => {
      if (disposed) return;
      let total: number;
      try { total = player.duration; } catch { return; }
      if (!Number.isFinite(total) || total <= 0) return;
      // Its clock and bar run over that part, not the whole song.
      const part = soundPart(photoSongUrl, total);
      clipStartRef.current = part.start;
      durationRef.current = part.length;
      // A drag owns the bar until the finger lifts; the clock would otherwise
      // yank it back to wherever playback still is.
      if (scrubbingRef.current) { noteShortSeek(); return; }
      if (isActive && !photoSongUrl) {
        const restart = noteShortClock(String(tokenId), player, videoUrl || null, currentTime ?? 0, Date.now(), total);
        if (restart) {
          require('../libs/errorReporter').reportError('ShortsViewer', ['short restarted by itself'], {
            level: 'info', metadata: { postId: tokenId, ...restart, kind: /\.m3u8/i.test(videoUrl || '') ? 'hls' : 'mp4', status: player.status, owners: videoSession.claims.length },
          });
        }
      }
      // A photo short plays the part of the song its poster picked.
      const jump = photoSongUrl ? soundWindowCorrection(photoSongUrl, currentTime ?? 0) : null;
      if (jump != null) { try { player.currentTime = jump; } catch {} return; }
      progress.setValue(Math.max(0, Math.min(1, ((currentTime ?? 0) - part.start) / part.length)));
    };
    const sub = player.addListener("timeUpdate", ({ currentTime }: any) => {
      heardAt = Date.now();
      tellPlace(player, currentTime ?? 0);
      show(currentTime);
    });
    // The bar must not depend on the player's ticks alone: a short reached
    // while it was already playing (dragged in) could run with none arriving,
    // its bar parked at the start under a moving picture. Read the clock
    // directly whenever the ticks go quiet.
    // Twice in a row: after a busy moment the waiting ticks come in first.
    let quiet = 0;
    const fallback = setInterval(() => {
      quiet = Date.now() - heardAt < CLOCK_QUIET_MS ? 0 : quiet + 1;
      if (quiet < 2) return;
      try { if (player.playing) show(player.currentTime); } catch {}
    }, 300);
    return () => {
      disposed = true;
      clearInterval(fallback);
      try { sub.remove(); } catch { /* The player may already be released. */ }
      try { player.timeUpdateEventInterval = 0; } catch {}
      if (!isActiveRef.current) noteShortSeek();
    };
  }, [isActive, ownsVideo, player, progress, photoSongUrl, tokenId, videoUrl, videoSession]);

  const handleScrubStart = useCallback(() => {
    scrubbingRef.current = true;
    setScrubbing(true);
    // Scrubbing is attention, not neglect: whatever cleared the chrome, the
    // viewer is clearly looking at this short.
    setAutoHidden(false);
  }, []);

  const handleScrub = useCallback((ratio: number) => {
    progress.setValue(ratio);
    setScrubRatio(ratio);
  }, [progress]);

  const handleScrubCommit = useCallback((ratio: number) => {
    progress.setValue(ratio);
    const total = durationRef.current;
    if (total > 0) {
      try { player.currentTime = clipStartRef.current + ratio * total; } catch {}
    }
    scrubbingRef.current = false;
    setScrubbing(false);
  }, [player, progress]);

  const handleScrubCancel = useCallback(() => {
    scrubbingRef.current = false;
    setScrubbing(false);
  }, []);

  // The pager is a vertical list and the scrub is sideways, but a drag that
  // starts with any downward slant would otherwise turn into a page flick
  // half way along the bar.
  // The swipe back takes any rightward drag, and the scrubber's left end sits
  // where that drag starts, so a seek begun there turned into leaving. The
  // scrub outranks both copies of it.
  const edgeBackMediaRef = useRef<GestureType | undefined>(undefined);
  const edgeBackStackRef = useRef<GestureType | undefined>(undefined);
  const scrubBlocks = useMemo(() => [pagerGesture, edgeBackMediaRef, edgeBackStackRef], [pagerGesture]);

  const { onLayout: onScrubTrackLayout, gesture: scrubGesture, touchGuard: scrubTouchGuard } = useScrubGesture({
    onScrubStart: handleScrubStart,
    onScrub: handleScrub,
    onCommit: handleScrubCommit,
    onCancel: handleScrubCancel,
    enabled: isActive,
    // A deliberate target at the foot of the screen, so it takes the touch
    // straight away instead of waiting for travel.
    immediate: true,
    // It also lies where a thumb starts its swipe to the next short.
    yieldsVertical: true,
    blocks: scrubBlocks,
  });

  // The label and preview can outlive the native player during a swipe.
  // Only the active clock reads the player and publishes a duration.
  const getClipDuration = useCallback(() => durationRef.current, []);

  const line = useGlidingLine(progress, durationRef, scrubbingRef);
  const scrubFillStyle = {
    transform: [{ translateX: line.interpolate({ inputRange: [0, 1], outputRange: [-trackWidth, 0] }) }],
  };
  const scrubThumbStyle = {
    transform: [{ translateX: line.interpolate({ inputRange: [0, 1], outputRange: [0, trackWidth] }) }],
  };

  useEffect(() => {
    const sub = player.addListener("playingChange", ({ isPlaying: playing }) => {
      if (!ownsPlayerRef.current()) return;
      // iOS may finish an earlier native play request after the pager's pause.
      // Immediately reject that stale start instead of trusting event order.
      if (playing && ((!isActiveRef.current && !peekingRef.current && !isPictureInPicturePlayer(player)) || !canStartVideo(player))) {
        stopPlayback();
        return;
      }
      setIsPlaying(playing);
    });
    return () => sub.remove();
  }, [player, stopPlayback]);

  // A screen pushed over the viewer (quote, comments, a profile) keeps this
  // item mounted, and freezeOnBlur stops it re-rendering, so the effect above
  // never sees a change and the short keeps looping underneath. The
  // navigation emitter fires regardless of freeze, so pause on blur there and
  // resume on focus if this is still the active, unpaused item.
  useEffect(() => {
    if (!player) return;
    const onBlur = () => {
      if (!ownsPlayerRef.current() || postMediaIsTransferring(videoSession) || isPictureInPicturePlayer(player)) return;
      recovery.stop();
      try { player.pause(); } catch {}
    };
    const onFocus = () => {
      if (!isActive || isPausedByUser) return;
      playIfActive();
    };
    const unsubBlur = itemNavigation.addListener("blur", onBlur);
    const unsubFocus = itemNavigation.addListener("focus", onFocus);
    return () => {
      unsubBlur();
      unsubFocus();
    };
  }, [itemNavigation, player, isActive, isPausedByUser, playIfActive, recovery]);

  useEffect(() => {
    if (!ownsVideo || !isActive) return;
    setPlayerProp(player, "muted", isMuted);
  }, [player, isMuted, ownsVideo, isActive]);

  useEffect(() => {
    if (!player || !ownsVideo || !isActive) return;
    try { applyVideoVolume(player, volume); } catch {}
  }, [player, volume, ownsVideo, isActive]);

  // Hold-on-the-right temporarily overrides the chosen rate; releasing drops
  // back to it rather than hardcoding 1x.
  useEffect(() => {
    if (!player) return;
    // Only the short being watched, and only while it plays: on iOS setting
    // the rate starts a paused player, so writing it on every preloaded
    // neighbour as it mounted set them all playing off screen (sound
    // included) until the pager noticed and paused them again. play() picks
    // the last rate back up, and this runs again when playback starts.
    if (!isActive || !isPlaying || !ownsVideo) return;
    try { if (!player.playing) return; } catch { return; }
    setPlayerProp(player, "playbackRate", holdRate ?? playbackRate);
  }, [player, playbackRate, holdRate, isActive, isPlaying, ownsVideo]);

  // Players cannot run backwards, so a rewind pauses and steps the clock back.
  useEffect(() => {
    if (!player || rewindRate === null) return;
    recovery.stop();
    try { player.pause(); } catch {}
    const timer = setInterval(() => {
      try { player.currentTime = Math.max(0, (player.currentTime ?? 0) - rewindRate * REWIND_TICK_MS / 1000); } catch {}
    }, REWIND_TICK_MS);
    return () => clearInterval(timer);
  }, [player, rewindRate, recovery]);

  const togglePlayPauseRef = useRef(() => {});
  // keep ref current so timeout closures always call latest
  togglePlayPauseRef.current = () => {
    if (!player || longPressActiveRef.current) return;
    // The ref moves with the change, not on the next render: a fast second
    // tap (the undo inside a double tap) can land before React re-renders,
    // read "still playing", pause again and leave the Short paused.
    if (isPlayingRef.current) {
      videoSession.userPaused = true;
      recovery.stop();
      player.pause();
      isPlayingRef.current = false;
      setIsPlaying(false);
      setIsPausedByUser(true);
    } else {
      if (playIfActive()) {
        isPlayingRef.current = true;
        setIsPausedByUser(false);
      }
    }
  };

  /** Play or pause a slide's song; a muted one comes on instead of pausing. */
  const toggleSong = () => {
    const silent = isMuted || !volume;
    if (silent) onToggleSound();
    if (!silent || !isPlaying) togglePlayPauseRef.current();
  };
  const seekSong = useCallback((seconds: number) => {
    const total = durationRef.current;
    if (!(total > 0)) return;
    const to = Math.max(0, Math.min(total - 0.25, seconds));
    noteShortSeek();
    try { player.currentTime = clipStartRef.current + to; } catch { return; }
    progress.setValue(to / total);
  }, [player, progress]);

  /**
   * Cast, switch or toggle off a reaction on the current short.
   *
   * Counts track POLARITY, so swapping like → love moves neither — only
   * `reactionCounts`. See components/Home/FeedCard.tsx for the full reasoning.
   */
  const queryClient = useQueryClient();
  const handleReaction = useCallback((reaction: PostReaction) => {
    if (tokenId == null) return;
    requireAuth(() => {
      const generation = engagementGeneration();
      const wasLiked = liked;
      const wasDisliked = disliked;
      const wasReaction = heldReaction(myReaction, liked, disliked);
      const wasCounts = reactionCounts;
      const wasLikeCount = likeCount;
      const wasDislikeCount = dislikeCount;

      const isRemoving = wasReaction === reaction;
      const next: PostReaction | null = isRemoving ? null : reaction;

      const wasPositive = wasReaction ? isPositiveReaction(wasReaction) : false;
      const wasNegative = wasReaction ? !wasPositive : false;
      const nextPositive = next ? isPositiveReaction(next) : false;
      const nextNegative = next ? !nextPositive : false;

      // Weighted by the viewer's badge, the same as FeedCard — one reaction,
      // counted for what their tier makes it worth.
      const countsAt = (weight: number, target: PostReaction | null = next) => {
        const targetPositive = target ? isPositiveReaction(target) : false;
        const targetNegative = target ? !targetPositive : false;
        let nextLikeCount = wasLikeCount;
        let nextDislikeCount = wasDislikeCount;
        if (wasPositive && !targetPositive) nextLikeCount = Math.max(0, nextLikeCount - weight);
        if (!wasPositive && targetPositive) nextLikeCount += weight;
        // A dislike always shows as one, whatever badge cast it.
        if (wasNegative && !targetNegative) nextDislikeCount = Math.max(0, nextDislikeCount - 1);
        if (!wasNegative && targetNegative) nextDislikeCount += 1;
        return {
          isLiked: targetPositive,
          isDisliked: targetNegative,
          myReaction: target,
          likeCount: nextLikeCount,
          dislikeCount: nextDislikeCount,
          reactionCounts: applyReactionDelta(wasCounts, wasReaction, target, weight),
        };
      };

      // Every tap shows at once, before anything goes to the server.
      const optimistic = countsAt(voteWeight);
      applyEngagement(engagementKey, optimistic);
      // A disliked short leaves this viewer's feeds; undoing it brings it back.
      if (nextNegative && !wasNegative) hideDislikedPost(tokenId);
      else if (wasNegative && !nextNegative) restoreDislikedPost(tokenId);

      // One request at a time per post, shared with the feed cards. A tap made
      // while one is out is queued, not dropped (libs/voteQueue).
      if (voteLocked(engagementKey)) {
        queuedVotes.set(engagementKey, { want: next, fields: optimistic, generation });
        return;
      }
      queuedVotes.delete(engagementKey);
      const lockedAt = Date.now();
      votesInFlight.set(engagementKey, lockedAt);
      let settledHeld: PostReaction | null = next;
      let settledFields: ConfirmedVote = optimistic;
      let failed = false;

      const rollback = () => {
        if (generation !== engagementGeneration() || votesInFlight.get(engagementKey) !== lockedAt) return;
        failed = true;
        queuedVotes.delete(engagementKey);
        if (wasNegative) hideDislikedPost(tokenId);
        else restoreDislikedPost(tokenId);
        // Restore only the fields this handler owns, so a concurrent save or
        // repost that succeeded is not undone.
        revertEngagement(engagementKey, {
          isLiked: wasLiked,
          isDisliked: wasDisliked,
          myReaction: wasReaction,
          likeCount: wasLikeCount,
          dislikeCount: wasDislikeCount,
          reactionCounts: wasCounts,
        });
        toastError(t("feedCard.reactionFailed"));
      };

      const request = sendVote(tokenId, reaction, userAddress);

      // A 200 carrying `{ error }` resolves rather than throwing, so `.catch`
      // alone would record a failed vote as successful.
      request
        .then((res: any) => {
          if (generation !== engagementGeneration() || votesInFlight.get(engagementKey) !== lockedAt) return;
          if (isFailedResponse(res)) {
            rollback();
            return;
          }
          // Settle on the weight the server applied. An API that sends none is
          // left alone — absent means "older build", not "counted once".
          const raw = res?.weight ?? res?.result?.weight;
          const applied = typeof raw === "number" ? appliedEngagementWeight(raw) : voteWeight;
          // And on what the server now holds (see FeedCard).
          const truth = settledReaction(res, reaction);
          const target = truth === undefined ? next : truth;
          const confirmed = countsAt(applied, target);
          settledHeld = target;
          settledFields = confirmed;
          // A queued tap owns the heart now: keep its state up.
          if (queuedVotes.has(engagementKey)) {
            markReactionSettled(engagementKey);
            return;
          }
          if (applied !== voteWeight || target !== next) applyEngagement(engagementKey, confirmed);
          cacheConfirmedReaction(queryClient, engagementKey, confirmed, generation);
        })
        .catch(rollback)
        .finally(() => {
          if (votesInFlight.get(engagementKey) !== lockedAt) return;
          votesInFlight.delete(engagementKey);
          if (!failed) {
            flushQueuedVote(engagementKey, tokenId, userAddress, queryClient, settledHeld, settledFields,
              () => toastError(t("feedCard.reactionFailed")));
          }
        });
    });
  }, [queryClient, liked, disliked, myReaction, reactionCounts, likeCount, dislikeCount, engagementKey, tokenId, userAddress, requireAuth, voteWeight]);

  /**
   * Tapping a thumb casts whichever reaction it is WEARING — a short leading
   * with 🔥 reacts 🔥, not a 👍 the viewer never picked — and re-sending a
   * reaction you already hold is what toggles it off.
   */
  const heartTap = heartTapReaction(postHeart, myReaction, liked, disliked);
  const handleLike = useCallback(() => {
    handleReaction(heartTap ?? reactionForTap(true, heldReaction(myReaction, liked, disliked), reactionCounts));
  }, [handleReaction, heartTap, myReaction, liked, disliked, reactionCounts]);

  /**
   * The one glyph the thumb wears — and, on a tap, the reaction it casts or
   * takes back. Your own 👎 shows here: there is no thumbs-down any more.
   */
  const leadReaction = resolveLeadReaction(reactionCounts, myReaction);
  const thumbReaction = heartTap ?? resolveThumbReaction(reactionCounts, myReaction) ?? undefined;
  const thumbCount = resolveThumbCount(likeCount, dislikeCount, thumbReaction);
  // A 👍 or 👎 stays the plain thumb icon (turned down for a 👎), filled and
  // nodding when it is your own; any other reaction shows as its emoji.
  const thumbDown = thumbReaction === "dislike";
  const thumbGlyph = thumbDown || heartTap ? undefined : thumbReaction;
  const thumbMine = thumbDown ? disliked || myReaction === "dislike" : liked;

  const handleTip = useCallback(() => {
    if (!minterAddress) return;
    requireAuth(() => { setShowTipModal(true); });
  }, [minterAddress, requireAuth]);

  const handleComment = useCallback(() => {
    setShowComments(true);
  }, []);

  const [subtitleControls, setSubtitleControls] = useState<CaptionControls | null>(null);

  // The drawer uses the same handlers (and spending rules) as the visible rail.
  React.useImperativeHandle(scrollerActions, () => ({
    like: handleLike,
    comment: handleComment,
    share: () => setShowShareSheet(true),
    tip: showPurchaseOffer || TOKEN_SPENDING_ENABLED || RIFT_TIP_PURCHASES_AVAILABLE ? handleTip : undefined,
    subtitles: subtitleControls ? () => subtitleControls.openLanguages() : undefined,
  }), [handleLike, handleComment, handleTip, showPurchaseOffer, subtitleControls]);

  const routeName = useRoute().name;
  const handleUserPress = useCallback(() => {
    const id = username || item.minter || "";
    if (!id) return;
    // Shorts is already a native modal on iPhone. UIKit can refuse a second
    // window, leaving taps blocked until the profile sheet times out.
    if (Platform.OS === "ios" && routeName === ScreenNames.ShortsViewer) {
      if (navigation.isFocused()) navigation.navigate(ScreenNames.LiveAttendeeProfile, { identifier: id });
      return;
    }
    showUserProfile(id);
  }, [username, item.minter, navigation, routeName, showUserProfile]);

  const handleRepost = useCallback((next: boolean) => {
    if (tokenId == null) return;
    const run = () => {
      const wasReposted = reposted;
      const prevCount = repostCount;
      applyEngagement(engagementKey, {
        isReposted: next,
        repostCount: next ? prevCount + 1 : Math.max(0, prevCount - 1),
      });
      if (next) toastSuccess(t("toasts.reposted"));
      const rollback = () => {
        revertEngagement(engagementKey, { isReposted: wasReposted, repostCount: prevCount });
        toastError(next ? t("copy.7527dc6722fc", { defaultValue: "Couldn't repost" }) : t("copy.06f3a3e5ca20", { defaultValue: "Couldn't remove repost" }));
      };
      toggleRepost(Number(tokenId))
        .then((res) => {
          if (isFailedResponse(res)) {
            rollback();
            return;
          }
          // Server flag wins. Its own repostCount is not adopted — see the note
          // in FeedCard.handleUndoRepost about quotes being folded into it.
          if (typeof res?.reposted === "boolean" && res.reposted !== next) {
            applyEngagement(engagementKey, { isReposted: res.reposted, repostCount: prevCount });
          }
        })
        .catch(rollback);
    };
    // Signed in, flip on the tap: requireAuth's session check goes to the
    // network first, and the API client refreshes the token anyway.
    if (viewerSignedIn) run();
    else requireAuth(run);
  }, [tokenId, reposted, repostCount, engagementKey, requireAuth, t, viewerSignedIn]);

  const quoteId = quoteTargetId(tokenId, isPublicShort, (item as any).quotePolicy, isOwnShort);
  const handleQuote = useCallback(() => {
    if (quoteId == null) return;
    const go = () => {
      navigation.navigate(ScreenNames.Upload, {
        quotedTokenId: quoteId,
        quotedPost: item as any,
      });
    };
    if (viewerSignedIn) go();
    else requireAuth(go);
  }, [navigation, quoteId, item, requireAuth, viewerSignedIn]);

  const sharedPostUrl = tokenId == null ? undefined :
    (item as any).status === "signed" && (item as any).newPostId != null && !(item as any).articleSlug
      ? `https://riftn.com/newpost/${encodeURIComponent(String((item as any).newPostId))}`
      : ShareLinks.stream(tokenId, (item as any).articleSlug);
  const handleCopyLink = useCallback(() => {
    if (tokenId == null || !sharedPostUrl) return;
    copyToClipboard(sharedPostUrl);
    toastSuccess(t("postOptions.linkCopied"));
    // A copy is a share: it counts once per actor per post, next to reposts.
    trackLinkCopy(tokenId, userAddress, linkCopyCount);
  }, [tokenId, sharedPostUrl, trackLinkCopy, userAddress, linkCopyCount]);

  const commentCount = useCommentCount(tokenId, item.commentCount ?? 0);
  const tipCount = useSentTipTotal(tokenId, (item as any).totalTips || (item as any).tips || 0);
  // Signed-out viewers are already folded into totalViews by the API.
  const views = resolveViewCount(item);

  const showTapReactionAnimation = useCallback((
    reaction: TapBurstReaction,
    x: number,
    y: number,
  ) => {
    if (reduceMotion) return;
    setTapAnimReaction(reaction);
    setTapAnimTilt(reaction === "love" || reaction === "like" ? nextHeartTilt() : 0);
    setTapAnimPos({ x: x - TAP_HEART / 2, y: y - TAP_HEART / 2 - TAP_LIFT });
    setTapAnimRun((run) => run + 1);
  }, [reduceMotion]);

  // Start only after the burst has mounted. Starting a native-driver animation
  // in the same callback that first rendered its Animated.View left Android
  // with no attached native node, so the Like/Love state changed but no glyph
  // ever painted over the video.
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

  const commitTapReaction = useCallback((
    reaction: TapBurstReaction,
  ) => {
    // Tap gestures add or upgrade, never toggle an existing reaction off.
    // Only the triple tap's love replaces a positive reaction you already hold.
    if (myReaction === reaction) return;
    if (reaction !== "love" && liked) return;
    handleReaction(reaction);
  }, [handleReaction, liked, myReaction]);

  /**
   * Swipe down over the bottom stack to clear the chrome — web's
   * `handleOverlayGestureTouch*`. See the HIDE_SWIPE_MIN block above for why
   * this is a gesture-handler Pan and not a PanResponder.
   *
   * Manual activation, and never on touch-down, so the buttons underneath keep
   * their taps: the gesture only claims once the finger has clearly travelled
   * downwards.
   *
   * Unlike ImageFeedDrawer's contentPan — which stays in BEGAN on a
   * non-matching move and lets the native scroll take it — this one must fail
   * explicitly, because `blocksExternalGesture` holds the pager for exactly as
   * long as this gesture is undecided. Sitting in BEGAN would leave the pager
   * waiting until the finger lifted, and the bottom stack, which is where a
   * thumb rests, would stop paging altogether.
   */
  const hidePan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(isActive && !showComments && !overlaysHidden && !autoHidden)
        .manualActivation(true)
        .onTouchesDown((e, state) => {
          "worklet";
          const touch = e.allTouches[0];
          if (!touch || e.numberOfTouches !== 1 || touch.y < overlayHeight.value * 0.2) {
            state.fail();
            return;
          }
          panStart.value = { x: e.allTouches[0]?.x ?? 0, y: e.allTouches[0]?.y ?? 0 };
        })
        .onTouchesMove((e, state) => {
          "worklet";
          const t = e.allTouches[0];
          if (!t || e.numberOfTouches !== 1) { state.fail(); return; }
          const dy = t.y - panStart.value.y;
          const dx = Math.abs(t.x - panStart.value.x);
          // Anything that is not a downward drag belongs to the pager — hand
          // it back at once rather than making it wait on us.
          if (dy < -DRAG_RELEASE_MIN || dx > Math.abs(dy) + DRAG_RELEASE_MIN) {
            state.fail();
            return;
          }
          if (dy > DRAG_CLAIM_MIN && dy > dx) state.activate();
        })
        .onEnd((e, success) => {
          "worklet";
          // `onEnd` also runs for a cancelled gesture; only a real release
          // should clear the chrome.
          if (!success) return;
          if (e.translationY > HIDE_SWIPE_MIN && e.translationY > Math.abs(e.translationX)) {
            runOnJS(setOverlaysHidden)(true);
          }
        })
        // Makes the pager wait on this gesture instead of racing it. Without
        // it the list still wins on iOS, where a handler living inside the
        // scroll view cannot disable it on its own.
        //
        // It has to be the pager's *gesture*, never the FlatList's ref.
        // `convertToHandlerTag` resolves a relation by reading `.handlerTag`
        // off the target and answers -1 for anything without one, which
        // `extractValidHandlerTags` then filters out — so a plain RN
        // component ref is discarded in silence and the relation never
        // reaches native. Same reasoning as useHorizontalScrollGuard in
        // context/PagerGestureContext.tsx.
        .blocksExternalGesture(pagerGesture),
    [panStart, pagerGesture, overlayHeight, isActive, showComments, overlaysHidden, autoHidden],
  );

  /** Ends a hold's speed-up or rewind, including one left locked on. */
  const stopHold = useCallback((kind: "speed" | "rewind" | "tools" | null) => {
    holdLockedRef.current = false;
    lockedHoldRef.current = null;
    if (kind === "speed") setHoldRate(null);
    if (kind === "rewind") {
      setRewindRate(null);
      if (wasPlayingBeforeLongPress.current) playIfActive();
    }
  }, [playIfActive]);

  // Swiping on to another short drops a locked speed-up or rewind.
  useEffect(() => {
    if (isActive || !lockedHoldRef.current) return;
    stopHold(lockedHoldRef.current);
  }, [isActive, stopHold]);

  /** Double tap on the left or right: jump back or forward, more taps add more. */
  const jumpBy = useCallback((side: -1 | 1) => {
    const run = seekRunRef.current?.side === side ? seekRunRef.current : { side, total: 0 };
    run.total += SEEK_JUMP_SECONDS;
    seekRunRef.current = run;
    try {
      const total = durationRef.current || (player as any)?.duration || 0;
      const next = (player.currentTime ?? 0) - clipStartRef.current + side * SEEK_JUMP_SECONDS;
      noteShortSeek();
      player.currentTime = clipStartRef.current + Math.max(0, total > 0 ? Math.min(total - 0.25, next) : next);
    } catch {}
    setSeekFlash({ side, total: run.total, run: Date.now() });
    seekFlashOpacity.stopAnimation();
    seekFlashOpacity.setValue(1);
    Animated.timing(seekFlashOpacity, { toValue: 0, duration: 500, delay: 300, useNativeDriver: true }).start();
  }, [player, seekFlashOpacity]);

  const endSeekRunLater = useCallback(() => {
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      tapTimerRef.current = null;
      tapCountRef.current = 0;
      lastTapRef.current = 0;
      seekRunRef.current = null;
    }, TAP_GESTURE_WINDOW_MS);
  }, []);

  // Arbitrate before the native pager claims the upward flick. This remains
  // on the video while the caption is hidden, so there is always a way back.
  const restorePan = useMemo(() => Gesture.Pan()
    .enabled(isActive && !showComments && overlaysHidden)
    .manualActivation(true)
    .onTouchesDown((e, state) => {
      "worklet";
      const touch = e.allTouches[0];
      if (e.numberOfTouches !== 1 || !touch || touch.y <= itemHeight * RESTORE_ZONE_TOP || touch.y >= itemHeight * RESTORE_ZONE_BOTTOM) {
        state.fail();
        return;
      }
      restorePanStart.value = { x: touch.x, y: touch.y };
    })
    .onTouchesMove((e, state) => {
      "worklet";
      const touch = e.allTouches[0];
      if (!touch || e.numberOfTouches !== 1) {
        state.fail();
        return;
      }
      const dy = touch.y - restorePanStart.value.y;
      const dx = Math.abs(touch.x - restorePanStart.value.x);
      if (dy > DRAG_RELEASE_MIN || dx > Math.abs(dy) + DRAG_RELEASE_MIN) {
        state.fail();
        return;
      }
      if (dy < -DRAG_CLAIM_MIN && -dy > dx) state.activate();
    })
    .onEnd((e, success) => {
      "worklet";
      if (success && e.translationY < -HIDE_SWIPE_MIN && -e.translationY > Math.abs(e.translationX)) {
        runOnJS(setOverlaysHidden)(false);
        runOnJS(setAutoHidden)(false);
        runOnJS(resetTapSequence)();
      }
    })
    .simultaneousWithExternalGesture(pagerGesture),
  [isActive, showComments, overlaysHidden, autoHidden, itemHeight,
    restorePanStart, pagerGesture, resetTapSequence]);

  // Resolve the complete tap gesture before casting: double = Like, triple = Love.
  // On the left and right thirds a double tap jumps 10s instead.
  const handleScreenTap = useCallback((pageX: number, pageY: number) => {
    if (longPressActiveRef.current) return;
    // A tap while a speed-up or rewind is locked on only turns it off.
    if (lockedHoldRef.current) {
      stopHold(lockedHoldRef.current);
      resetTapSequence();
      return;
    }
    // A tap that dismisses the reaction tray is not also a play/pause.
    if (pickerOpen.current) {
      resetTapSequence();
      closeTray();
      return;
    }
    // The centre third plays/pauses. Anywhere else on the video clears every
    // button for an immersive view, and the next tap there brings them back.
    const inPauseZone =
      pageX >= SCREEN_WIDTH * PAUSE_ZONE_START && pageX <= SCREEN_WIDTH * PAUSE_ZONE_END &&
      pageY >= itemHeight * PAUSE_ZONE_START && pageY <= itemHeight * PAUSE_ZONE_END;
    const now = Date.now();
    const continuesGesture = continuesTapGesture(lastTapRef.current, now);

    if (!continuesGesture || tapCountRef.current === 0) {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      lastTapRef.current = now;
      tapCountRef.current = 1;
      // A pause, and hiding or showing the buttons, wait a moment so a second
      // tap (a like) can cancel them before anything on screen moves. Resuming
      // is instant, and tap two below silently reverses it.
      if (inPauseZone) {
        // The auto-clear was not asked for, so a pause tap also undoes it.
        if (autoHidden) setAutoHidden(false);
        singleTapChromeRef.current = null;
        // Resuming is instant. Pausing waits a moment: a second tap inside it
        // is a like, and the Short should never stop for a like.
        if (isPlayingRef.current) {
          cancelPendingPause();
          pendingPauseTimerRef.current = setTimeout(() => {
            pendingPauseTimerRef.current = null;
            singleTapToggledPlaybackRef.current = true;
            togglePlayPauseRef.current();
          }, PAUSE_TAP_DELAY_MS);
        } else {
          singleTapToggledPlaybackRef.current = true;
          togglePlayPauseRef.current();
        }
      } else {
        singleTapToggledPlaybackRef.current = false;
        cancelPendingPause();
        const hide = !(overlaysHidden || autoHidden);
        pendingPauseTimerRef.current = setTimeout(() => {
          pendingPauseTimerRef.current = null;
          // Still in the double-tap window: tap two puts this back.
          singleTapChromeRef.current = { overlaysHidden, autoHidden };
          setOverlaysHidden(hide);
          setAutoHidden(false);
          if (hide) setCaptionExpanded(false);
        }, PAUSE_TAP_DELAY_MS);
      }
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        if (tapCountRef.current !== 1) return;
        tapCountRef.current = 0;
        lastTapRef.current = 0;
        singleTapToggledPlaybackRef.current = false;
        singleTapChromeRef.current = null;
      }, TAP_GESTURE_WINDOW_MS);
      return;
    }

    lastTapRef.current = now;
    if (tapCountRef.current === 1) {
      tapCountRef.current = 2;
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      cancelPendingPause();
      if (singleTapToggledPlaybackRef.current) {
        singleTapToggledPlaybackRef.current = false;
        togglePlayPauseRef.current();
      }
      const chromeBefore = singleTapChromeRef.current;
      if (chromeBefore) {
        singleTapChromeRef.current = null;
        setOverlaysHidden(chromeBefore.overlaysHidden);
        setAutoHidden(chromeBefore.autoHidden);
      }
      // Low on the picture is where a thumb likes, so only the band above it jumps.
      const side = watch || inSideZone(pageY, itemHeight) ? seekSideAt(pageX, SCREEN_WIDTH) : 0;
      if (side !== 0) {
        jumpBy(side);
        endSeekRunLater();
        return;
      }
      // Feedback stays immediate. Only a reaction a third tap can still
      // upgrade waits for it, so the gesture never feels swallowed.
      const reaction = doubleTapReaction();
      const atOnce = castsOnSecondTap(reaction);
      showTapReactionAnimation(reaction, pageX, pageY);
      if (atOnce) commitTapReaction(reaction);
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        if (tapCountRef.current !== 2) return;
        tapCountRef.current = 0;
        lastTapRef.current = 0;
        if (!atOnce) commitTapReaction(reaction);
      }, TAP_REACTION_RESOLUTION_MS);
      return;
    }

    // Further taps during a jump keep jumping, toward the side tapped.
    if (seekRunRef.current) {
      jumpBy(seekSideAt(pageX, SCREEN_WIDTH) || seekRunRef.current.side);
      endSeekRunLater();
      return;
    }

    // Tap three cancels the pending Like request and replaces its thumb with a
    // single Love bloom. The animation state is shared, so nothing layers.
    resetTapSequence();
    if (castsOnSecondTap(doubleTapReaction())) return;
    showTapReactionAnimation("love", pageX, pageY);
    commitTapReaction("love");
  }, [commitTapReaction, closeTray, overlaysHidden, autoHidden, resetTapSequence, showTapReactionAnimation, itemHeight, watch, stopHold, jumpBy, endSeekRunLater]);

  // Long press — left rewinds, right speeds up, the middle clears the screen.
  const handleLongPressIn = useCallback((locationX: number, locationY = 0) => {
    // The viewer owns this hold, so the page menu stands down.
    blockQuickActions();
    resetTapSequence();
    if (lockedHoldRef.current) stopHold(lockedHoldRef.current);
    if (onFeedMenu) { onFeedMenu(); return; }
    longPressActiveRef.current = true;
    holdLockedRef.current = false;
    setOverlaysHidden(false);
    setAutoHidden(false);
    onRevealTools();
    const side = watch || inSideZone(locationY, itemHeight) ? holdSideAt(locationX, SCREEN_WIDTH) : "centre";

    if (side === "forward") {
      activeLongPressKindRef.current = "speed";
      setHoldRate(HOLD_BASE_RATE);
      onHoldActiveChange(true);
    } else if (side === "rewind") {
      activeLongPressKindRef.current = "rewind";
      wasPlayingBeforeLongPress.current = isPlayingRef.current;
      setRewindRate(HOLD_BASE_RATE);
      onHoldActiveChange(true);
    } else {
      activeLongPressKindRef.current = "tools";
      onHoldActiveChange(true);
    }
  }, [onFeedMenu, onRevealTools, resetTapSequence, stopHold, onHoldActiveChange, watch, itemHeight]);

  /** Dragging down during a speed hold locks it on, faster the further it goes. */
  const handleHoldMove = useCallback((dragDown: number) => {
    const kind = activeLongPressKindRef.current;
    if (kind !== "speed" && kind !== "rewind") return;
    const { rate, locked } = heldRate(dragDown);
    holdLockedRef.current = locked;
    if (kind === "speed") setHoldRate(rate);
    else setRewindRate(rate);
  }, []);

  const handleLongPressOut = useCallback(() => {
    longPressActiveRef.current = false;
    const kind = activeLongPressKindRef.current;
    activeLongPressKindRef.current = null;
    if (kind === null) return;
    onHoldActiveChange(false);

    if ((kind === "speed" || kind === "rewind") && holdLockedRef.current) {
      lockedHoldRef.current = kind;
      return;
    }
    // Clearing the override restores the viewer's chosen rate via the effect above.
    if (kind === "speed" || kind === "rewind") stopHold(kind);

  }, [stopHold, onHoldActiveChange]);

  /**
   * Native recognizers arbitrate with the FlatList's own native scroll gesture.
   * RN Pressable used to resolve some short vertical flicks as `onPress` after
   * the pager had already moved, pausing the clip and starving the second and
   * third taps before the Like/Love ladder could see them. Both recognizers
   * fail at the same 10px boundary used by feed cards, leaving the pager alone.
   */
  const chromeVisible = !showComments && !overlaysHidden && !autoHidden;
  /**
   * The auto-clear only fades the buttons. They keep taking taps, so Back,
   * mute or like work on the first tap instead of first fetching the chrome
   * back; a tap on the video itself still brings it back as before. Only a
   * deliberate clear (swipe down, a sheet) switches them off.
   */
  const chromeLive = !showComments && !overlaysHidden;

  /**
   * The strip the top buttons sit in, which the video must not take touches in
   * while they are showing.
   *
   * Gesture-handler hit-tests a view's real bounds, but the buttons' 44pt
   * reach comes from RN hitSlop, which only the JS responder honours. A tap
   * on the edge of Back therefore reached this screen's Tap as well, and when
   * a native gesture activates it cancels the JS responder: the Pressable
   * never saw its press, and the tap hid the buttons instead of going back.
   */

  const topChromeBand = onFeedMenu && scrollerBar.oneRow ? scrollerBar.rowTop + 44
    : (onFeedMenu ? barTop : insets.top) + EDGE + CHROME_SIZE + CHROME_HIT_SLOP.bottom + 4;

  // The drag down has already slid the viewer off the bottom. If the route
  // does not go (not focused at that moment, or the pop was refused), an
  // empty see-through viewer would stay over the page and take every touch,
  // so the page underneath looked fine and would not scroll.
  const leaveCheck = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (leaveCheck.current) clearTimeout(leaveCheck.current); }, []);
  const leaveViewer = useCallback(() => {
    if (navigation.isFocused() && navigation.canGoBack()) navigation.goBack();
    if (leaveCheck.current) clearTimeout(leaveCheck.current);
    leaveCheck.current = setTimeout(() => {
      leaveCheck.current = null;
      if (navigation.isFocused()) dismissY.value = withSpring(0, DISMISS_SPRING);
    }, 700);
  }, [navigation, dismissY]);

  /**
   * Swipe back by dragging right. The viewer is a transparent modal, so iOS
   * gives it no sideways pop, and Android only has the system gesture, which
   * button-navigation phones lack.
   * Sideways travel only: a vertical move fails it at once and the pager (or
   * the drag down into the mini player) keeps the flick, and it never claims a
   * tap. One per detector, since a gesture object can only be attached once.
   *
   * The whole viewer follows the finger on the UI thread, uncovering the
   * screen it was opened from, and on release springs either off to the right
   * (then pops) or back, carrying the flick's speed. A touch the system takes
   * back mid-drag ends unsuccessful and springs home rather than stranding
   * the page part-way.
   */
  const makeEdgeBack = useCallback((ref: React.MutableRefObject<GestureType | undefined>) => Gesture.Pan()
    .withRef(ref)
    .enabled(EDGE_BACK_ENABLED && !onFeedMenu && isActive && !showComments)
    .activeOffsetX(EDGE_BACK_CLAIM)
    .failOffsetX(-EDGE_BACK_FAIL_Y)
    .failOffsetY([-EDGE_BACK_FAIL_Y, EDGE_BACK_FAIL_Y])
    .maxPointers(1)
    .onStart(() => {
      'worklet';
      if (backLeaving.value) return;
      // Caught again while springing home: carry on from where it is.
      cancelAnimation(backDrag);
      backGrab.value = backDrag.value;
    })
    .onUpdate((event) => {
      'worklet';
      if (!backLeaving.value) backDrag.value = Math.max(0, backGrab.value + event.translationX);
    })
    .onEnd((event, success) => {
      'worklet';
      if (backLeaving.value) return;
      if (success && settlesSwipeBack(backDrag.value, event.velocityX, SCREEN_WIDTH)) {
        backLeaving.value = true;
        backDrag.value = withSpring(SCREEN_WIDTH, { ...SWIPE_BACK_SPRING, velocity: event.velocityX }, () => {
          runOnJS(onSwipeBackSettled)();
        });
      } else {
        backDrag.value = withSpring(0, { ...SWIPE_BACK_SPRING, velocity: event.velocityX });
      }
    }), [onFeedMenu, isActive, showComments, backDrag, backGrab, backLeaving, SCREEN_WIDTH, onSwipeBackSettled]);

  const minimizeFromDrag = useCallback(() => {
    const cancel = () => {
      miniHandingOff.value = false;
      miniHandoffFade.value = 1;
      miniDragY.value = withTiming(0, { duration: 180 });
      miniReveal.value = withTiming(0, { duration: 180 });
      if (navigation.isFocused()) onChromeVisibilityChange(chromeVisible);
    };
    if (!videoUrl || !ownsPlayerRef.current() || !frameRef.current) { cancel(); return; }
    // The frame is never transformed, so its window position is exact; where
    // the picture sits inside it comes from the same math that draws it.
    frameRef.current.measureInWindow((x, y, width, height) => {
      if (width <= 0 || height <= 0 || !navigation.isFocused() || !ownsPlayerRef.current()) { cancel(); return; }
      const picture = viewerPicture(width, height, intrinsicSize.width, intrinsicSize.height);
      const drawn = draggedPictureRect(width, height, picture, minimizeDrag(miniDragY.value, width, itemHeight));
      const opened = openInAppVideoMini({
        player, session: videoSession, url: videoUrl, item,
        restoreParams: captureViewerState(),
        thumbnail: typeof thumbnail === 'string' ? thumbnail : undefined,
        initialRect: { x: x + drawn.left, y: y + drawn.top, width: drawn.width, height: drawn.height },
        onCancel: cancel,
        onReady: () => { if (navigation.isFocused()) navigation.goBack(); },
      });
      if (!opened) { cancel(); return; }
      // The mini player now sits exactly over the picture and carries on from
      // there. What is left behind (the rest of the backdrop, and this picture,
      // which has just handed over its decoder) fades, so the route pops from
      // an empty screen instead of a dark one.
      miniReveal.value = withTiming(1, { duration: 160 });
      miniHandoffFade.value = withTiming(0, { duration: 120 });
    });
  }, [player, videoSession, videoUrl, item, thumbnail, navigation, miniHandingOff, miniHandoffFade, miniDragY, miniReveal, captureViewerState, onChromeVisibilityChange, chromeVisible, intrinsicSize, itemHeight, viewerPicture]);

  // Remembered so a landscape clip opens on the texture (and can be dragged
  // into the mini player) the next time it comes round.
  useEffect(() => {
    if (measuredSize.width > 0 && measuredSize.height > 0) rememberVideoAspect(tokenId, measuredSize.width / measuredSize.height);
  }, [measuredSize, tokenId]);

  // The viewer's own reaction plays when the short comes up or the reaction
  // changes, then holds its frame. Left looping, its animated image was
  // re-uploaded every other frame for as long as the short played: on a
  // Galaxy S24+ that alone kept a still short about half late frames.
  const [glyphLive, setGlyphLive] = useState(false);
  useEffect(() => {
    if (!isActive) { setGlyphLive(false); return; }
    setGlyphLive(true);
    const timer = setTimeout(() => setGlyphLive(false), 3000);
    return () => clearTimeout(timer);
  }, [isActive, myReaction]);

  // Immersive reserves the wide picture for drag-to-mini. Swipes outside
  // the picture and on portrait clips still belong to the pager.
  const canMinimize = (immersivePhone ? watch : isFirst) && isActive && ownsVideo && !pipPlayer && !noVideo && !showComments && !captionExpanded
    && !directSurface && intrinsicSize.width > 0 && intrinsicSize.height > 0 && intrinsicSize.width >= intrinsicSize.height;
  const minimizePan = useMemo(() => Gesture.Pan()
    .enabled(canMinimize)
    .manualActivation(true)
    .onTouchesDown((event, state) => {
      'worklet';
      const touch = event.allTouches[0];
      const picture = viewerPicture(SCREEN_WIDTH, itemHeight, intrinsicSize.width, intrinsicSize.height);
      if (event.numberOfTouches !== 1 || !touch || touch.y < topChromeBand
        || !startsOnVideoPicture(touch.x, touch.y, picture)) { state.fail(); return; }
      miniStart.value = { x: touch.x, y: touch.y };
      miniHandingOff.value = false;
    })
    .onTouchesMove((event, state) => {
      'worklet';
      const touch = event.allTouches[0];
      if (!touch || event.numberOfTouches !== 1) { state.fail(); return; }
      const dx = touch.x - miniStart.value.x;
      const dy = touch.y - miniStart.value.y;
      if (dy < -DRAG_RELEASE_MIN || Math.abs(dx) > Math.abs(dy) + DRAG_RELEASE_MIN) { state.fail(); return; }
      if (dy > DRAG_CLAIM_MIN && dy > Math.abs(dx)) state.activate();
    })
    .onStart(() => { 'worklet'; runOnJS(resetTapSequence)(); runOnJS(onChromeVisibilityChange)(false); })
    .onUpdate(event => {
      'worklet';
      miniDragY.value = Math.max(0, event.translationY);
      miniReveal.value = Math.min(1, miniDragY.value / Math.max(1, itemHeight * 0.35));
    })
    .onEnd((event, success) => {
      'worklet';
      if (success && commitsVideoMinimize(event.translationX, event.translationY)) {
        miniHandingOff.value = true;
        runOnJS(minimizeFromDrag)();
      }
    })
    .onFinalize(() => {
      'worklet';
      if (miniHandingOff.value) return;
      miniDragY.value = withTiming(0, { duration: 180 });
      miniReveal.value = withTiming(0, { duration: 180 });
      runOnJS(onChromeVisibilityChange)(chromeVisible);
    })
    .blocksExternalGesture(pagerGesture),
  [canMinimize, intrinsicSize, viewerPicture, SCREEN_WIDTH,
    itemHeight, topChromeBand, miniStart, miniHandingOff, miniDragY, miniReveal, minimizeFromDrag,
    onChromeVisibilityChange, chromeVisible, pagerGesture, resetTapSequence]);

  /**
   * Drag the first short down to leave, the opposite of swiping on to the
   * next one. The viewer follows the finger, springs back if let go early, and
   * leaves past a third of the screen or on a fling. A wide or square picture
   * keeps its drag-to-minimize; a drag beside it still leaves. The caption
   * stack keeps its own swipe down, which clears the buttons.
   */
  const dismissStart = useSharedValue({ x: 0, y: 0 });
  const dismissPan = useMemo(() => Gesture.Pan()
    .enabled(isFirst && isActive && !showComments && !captionExpanded && !pipPlayer)
    .manualActivation(true)
    .onTouchesDown((event, state) => {
      'worklet';
      const touch = event.allTouches[0];
      if (event.numberOfTouches !== 1 || !touch) { state.fail(); return; }
      if (touch.y < topChromeBand) { state.fail(); return; }
      const picture = viewerPicture(SCREEN_WIDTH, itemHeight, intrinsicSize.width, intrinsicSize.height);
      if (canMinimize && startsOnVideoPicture(touch.x, touch.y, picture)) { state.fail(); return; }
      dismissStart.value = { x: touch.x, y: touch.y };
    })
    .onTouchesMove((event, state) => {
      'worklet';
      const touch = event.allTouches[0];
      if (!touch || event.numberOfTouches !== 1) { state.fail(); return; }
      const dx = touch.x - dismissStart.value.x;
      const dy = touch.y - dismissStart.value.y;
      if (dy < -DRAG_RELEASE_MIN || Math.abs(dx) > Math.abs(dy) + DRAG_RELEASE_MIN) { state.fail(); return; }
      if (dy > DRAG_CLAIM_MIN && dy > Math.abs(dx)) state.activate();
    })
    .onStart(() => { 'worklet'; runOnJS(resetTapSequence)(); })
    .onUpdate(event => {
      'worklet';
      dismissY.value = Math.max(0, event.translationY - DRAG_CLAIM_MIN);
    })
    .onEnd((event, success) => {
      'worklet';
      if (success && commitsDismiss(dismissY.value, event.velocityY, itemHeight)) {
        dismissY.value = withTiming(itemHeight, { duration: DISMISS_OUT_MS }, done => { if (done) runOnJS(leaveViewer)(); });
      } else {
        dismissY.value = withSpring(0, DISMISS_SPRING);
      }
    })
    .blocksExternalGesture(pagerGesture),
  [isFirst, isActive, showComments, captionExpanded, pipPlayer, topChromeBand, SCREEN_WIDTH, itemHeight,
    intrinsicSize, viewerPicture, canMinimize, dismissStart, dismissY, leaveViewer, resetTapSequence, pagerGesture]);

  // The pager stands still while two fingers are on the picture, and the tap
  // that ends a pinch is not a tap on the video.
  const pinchedAt = useRef(0);
  const markPinch = useCallback((active: boolean) => {
    pinchedAt.current = Date.now();
    onHoldActiveChange(active);
  }, [onHoldActiveChange]);
  const pinch = useMemo(() => Gesture.Pinch()
    .enabled(isActive && !noVideo && !showComments)
    .simultaneousWithExternalGesture(pagerGesture)
    .onStart((event) => {
      'worklet';
      pinching.value = true;
      pinchFrom.value = { x: event.focalX, y: event.focalY };
      runOnJS(markPinch)(true);
    })
    .onUpdate((event) => {
      'worklet';
      if (!pinching.value) return;
      const scale = Math.min(PINCH_MAX_SCALE, Math.max(1, event.scale));
      const from = pinchFrom.value;
      // The point between the fingers stays under them, and the picture can
      // be carried around while it is held.
      pinchScale.value = scale;
      pinchX.value = (from.x - SCREEN_WIDTH / 2) * (1 - scale) + (event.focalX - from.x);
      pinchY.value = (from.y - itemHeight / 2) * (1 - scale) + (event.focalY - from.y);
    })
    .onFinalize(() => {
      'worklet';
      if (!pinching.value) return;
      pinching.value = false;
      pinchScale.value = withTiming(1, { duration: 220 });
      pinchX.value = withTiming(0, { duration: 220 });
      pinchY.value = withTiming(0, { duration: 220 });
      runOnJS(markPinch)(false);
    }),
  [isActive, noVideo, showComments, pagerGesture, SCREEN_WIDTH, itemHeight, markPinch, pinching, pinchFrom, pinchScale, pinchX, pinchY]);

  const makeScrollerHold = useCallback(() => Gesture.LongPress()
    .minDuration(400)
    .numberOfPointers(1)
    .maxDistance(MEDIA_TAP_SLOP_PX)
    .simultaneousWithExternalGesture(pagerGesture)
    .runOnJS(true)
    .onStart(() => handleLongPressIn(0)), [handleLongPressIn, pagerGesture]);

  /** Last touch on an audio slide's own controls, so it never also counts as a tap on the slide. */
  const stageTouchAt = useRef(0);
  const screenGesture = useMemo(() => {
    const mediaHitSlop = { top: chromeLive ? -topChromeBand : 0 };
    const tap = Gesture.Tap()
      .maxDistance(MEDIA_TAP_SLOP_PX)
      .hitSlop(mediaHitSlop)
      .simultaneousWithExternalGesture(pagerGesture)
      .runOnJS(true)
      .onEnd((event, success) => {
        if (success && Date.now() - pinchedAt.current > 350 && Date.now() - stageTouchAt.current > 700) handleScreenTap(event.x, event.y);
      });
    // A hold that keeps tracking the finger, so a drag down during it can lock
    // the speed. Moving before the hold lands fails it, leaving swipes alone.
    const hold = onFeedMenu ? makeScrollerHold() : Gesture.Pan()
      .activateAfterLongPress(400)
      .maxPointers(1)
      .hitSlop(mediaHitSlop)
      .simultaneousWithExternalGesture(pagerGesture)
      .runOnJS(true)
      .onStart((event) => handleLongPressIn(event.x, event.y))
      .onUpdate((event) => handleHoldMove(event.translationY))
      .onFinalize(() => handleLongPressOut());
    return Gesture.Simultaneous(pinch, Gesture.Race(makeEdgeBack(edgeBackMediaRef), minimizePan, dismissPan, restorePan, hold, tap));
  }, [onFeedMenu, makeScrollerHold, handleLongPressIn, handleHoldMove, handleLongPressOut, handleScreenTap, pagerGesture, minimizePan, dismissPan, restorePan, makeEdgeBack, chromeLive, topChromeBand, pinch]);

  const bottomStackGesture = useMemo(() => onFeedMenu
    ? Gesture.Race(makeScrollerHold(), hidePan)
    : Gesture.Race(makeEdgeBack(edgeBackStackRef), hidePan), [onFeedMenu, makeScrollerHold, makeEdgeBack, hidePan]);

  // The avatar and name open the creator's profile through gesture-handler
  // rather than a Pressable. On Android the stack above (and the video's own
  // tap under it) run their own hit test, and a JS-responder press there was
  // lost, so the tap did nothing. A native Tap on the row itself always wins.
  const creatorTap = useMemo(() => Gesture.Tap()
    .maxDistance(MEDIA_TAP_SLOP_PX)
    .simultaneousWithExternalGesture(pagerGesture)
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (success) handleUserPress();
    }), [handleUserPress, pagerGesture]);

  // Swiping to another short brings the chrome back with it, so a cleared
  // frame never carries over to the next one. The picture is left alone: a
  // neighbour keeps its view (and its frame) mounted, and that view only
  // reports its first frame once (see the poster check above).
  useEffect(() => {
    if (isActive) return;
    resetTapSequence();
    tapAnimProgress.stopAnimation();
    setTapAnimReaction(null);
    setOverlaysHidden(false);
    setAutoHidden(false);
    setCaptionExpanded(false);
  }, [isActive, resetTapSequence, tapAnimProgress]);

  /**
   * Clear the chrome once the short has played untouched for AUTO_HIDE_MS.
   *
   * Every condition here is a reason the viewer is *reading* rather than
   * watching, and each one both blocks the timer and restarts it when it
   * lifts: paused, caption open, a sheet up, the reaction tray out, or the
   * chrome already cleared some other way.
   */
  useEffect(() => {
    if (
      appTheme.theme === "immersive" || scroller || !isActive ||
      !isPlaying ||
      autoHidden ||
      overlaysHidden ||
      captionExpanded ||
      showComments ||
      showTipModal ||
      showShareSheet ||
      showShareToDm
    ) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (pickerOpen.current) return;
      timer = setTimeout(() => {
        // Still loading: nothing has been watched yet. Cleared now, the buttons
        // went away and came straight back as the clip began.
        if (videoUrl && !isMoving(player)) schedule(); else setAutoHidden(true);
      }, AUTO_HIDE_MS);
    };
    restartAutoHide.current = schedule;
    schedule();
    return () => {
      restartAutoHide.current = null;
      clearTimeout(timer);
    };
  }, [
    appTheme.theme, scroller, toolsVisible, isActive, isPlaying, autoHidden, overlaysHidden,
    captionExpanded, showComments, showTipModal, showShareSheet, showShareToDm, videoUrl, player,
  ]);

  // Pausing is a request to look at the frame, not to keep it clear — whatever
  // stopped playback (a tap, a sheet, losing focus) puts the chrome back. A
  // clip that waits for more of itself was not stopped by anyone.
  useEffect(() => {
    if (!isPlaying && (isPausedByUser || !isLoadingMore(player))) setAutoHidden(false);
  }, [isPlaying, isPausedByUser, player]);

  useEffect(() => {
    Animated.timing(chromeOpacity, {
      toValue: chromeVisible && opened ? 1 : 0,
      duration: 250,
      delay: opening && !opening.done ? OPEN_CHROME_DELAY_MS : 0,
      useNativeDriver: true,
    }).start();
  }, [chromeVisible, opened, chromeOpacity]);

  // Only the short being watched drives the screen-level chrome, and the
  // cleanup puts it back — otherwise swiping away mid-hold would strand the
  // top bar hidden.
  useEffect(() => {
    if (!isActive) return;
    onChromeVisibilityChange(chromeVisible);
    return () => onChromeVisibilityChange(true);
  }, [isActive, chromeVisible, onChromeVisibilityChange]);

  useEffect(() => {
    if (!isActive) return;
    onChromeLiveChange(chromeLive);
    return () => onChromeLiveChange(true);
  }, [isActive, chromeLive, onChromeLiveChange]);

  // A top-bar button pressed while the chrome was faded brings it back.
  useEffect(() => {
    if (isActive && chromeRevealTick > 0) setAutoHidden(false);
  }, [chromeRevealTick, isActive]);

  useEffect(() => {
    if (!activeItem) return;
    onWideChange(wideClip, watch);
    return () => onWideChange(false, false);
  }, [activeItem, wideClip, watch, onWideChange]);

  // Full screen is the wide player turned sideways, carrying on with the
  // same player from the same moment.
  const handingToFullscreen = useRef(false);
  const openFullscreen = useCallback((turned = false) => {
    if (!videoUrl || noVideo || !navigation.isFocused() || handingToFullscreen.current) return;
    let startTime = 0;
    try { startTime = player.currentTime ?? 0; } catch {}
    handingToFullscreen.current = true;
    preparePostMediaNavigation(videoUrl);
    navigation.navigate(ScreenNames.FullscreenVideo, {
      videoUrl,
      downloadUrl: signedShort ? undefined : getVideoUrl(tokenId),
      startTime,
      isMuted,
      thumbnail: typeof thumbnail === 'string' ? thumbnail : undefined,
      tokenId,
      isSignedIn: !!(viewer?.walletAddress || viewer?.address),
      storyboard: item.storyboard,
      landscape: true,
      turned,
    });
  }, [videoUrl, noVideo, navigation, player, signedShort, tokenId, isMuted, thumbnail, viewer, item.storyboard]);

  // Turning the phone sideways on a wide clip plays it full screen. The app
  // is held upright everywhere else, so the turn is only followed while a
  // wide clip is the one being watched.
  const openFullscreenRef = useRef(openFullscreen);
  openFullscreenRef.current = openFullscreen;
  const turnArmed = useRef(true);
  const [turnTick, setTurnTick] = useState(0);
  useEffect(() => {
    if (!activeItem) turnArmed.current = true;
  }, [activeItem]);
  useEffect(() => navigation.addListener('focus', () => {
    if (!handingToFullscreen.current) return;
    handingToFullscreen.current = false;
    // Closed by Back with the phone still sideways: following the turn again
    // now would reopen it, so this clip waits until it is swiped back to.
    turnArmed.current = takeFullscreenClosedUpright();
    setTurnTick((n) => n + 1);
  }), [navigation]);
  const followTurn = activeItem && isActive && wideClip && !showComments && !pipPlayer;
  useEffect(() => {
    if (!followTurn || !turnArmed.current) return;
    let sub: { remove(): void } | null = null;
    try {
      ScreenOrientation.unlockAsync().catch(() => {});
      sub = ScreenOrientation.addOrientationChangeListener((event) => {
        const now = event.orientationInfo.orientation;
        if (now === ScreenOrientation.Orientation.LANDSCAPE_LEFT || now === ScreenOrientation.Orientation.LANDSCAPE_RIGHT) {
          openFullscreenRef.current(true);
        }
      });
    } catch {}
    return () => {
      try { sub?.remove(); } catch {}
      // Full screen takes the turn over from here; anything else goes back upright.
      if (!handingToFullscreen.current) ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [followTurn, turnTick]);
  const fullscreenSeen = useRef(fullscreenTick);
  useEffect(() => {
    if (fullscreenSeen.current === fullscreenTick) return;
    fullscreenSeen.current = fullscreenTick;
    if (activeItem) openFullscreen();
  }, [fullscreenTick, activeItem, openFullscreen]);

  // Keep the rail separate so the empty space above a short caption still
  // takes normal media taps and vertical swipes.
  const hasPlaybackRow = !!videoUrl && !noVideo;
  // Over the app's bottom bar (Scroller, on Home and wherever else a Short
  // opens) there is no button row under the timeline: speed, sound, subtitles
  // and picture in picture are in the ⋯ menu. Subtitles still run.
  const playbackButtons = hasPlaybackRow && !onFeedMenu && !overBar;
  // The Scroller feed plays with a bare line: the dot and the time come back on
  // a pause, and the lens with its time while a finger is on the line.
  const cleanProgress = lineOnBar && !isPausedByUser;
  // Home's pager and Android's frame already clear navigation. The iPhone viewer
  // runs down to the glass, where the home line lay over the play buttons.
  const playbackInset = Platform.OS === "ios" && !onFeedMenu && !overBar ? Math.max(0, insets.bottom - 10) : 0;
  const scrubBottom = playbackButtons ? playbackInset + 44 : onFeedMenu || (overBar && hasPlaybackRow) ? 0 : playbackInset + EDGE + (toolsVisible ? TOOLS_HEIGHT : 0);
  // A photo's song finds its address late: its bar keeps its seat, or the caption and buttons jump up.
  const stackBottom = scrubBottom + (videoUrl || photoSongUrl ? scrubHeight : onFeedMenu ? 14 : 12)
    + (scroller && (onFeedMenu || overBar) ? 8 : 0);
  const watchFullscreenStyle = useAnimatedStyle(() => ({
    top: Math.min(watchBottom + 6, itemHeight - stackBottom - overlayHeight.value - 48),
  }), [watchBottom, itemHeight, stackBottom]);
  const [adjusting, setAdjusting] = useState(false);
  const speaker = useFeedVolumeResponder({
    onTap: onToggleSound,
    onHoldStart: () => { setAdjusting(true); return isMuted ? 0 : volume; },
    onVolume,
    onEnd: () => setAdjusting(false),
  });
  // Leave space for the header, creator and scrubber on short screens.
  const immersiveRail = appTheme.theme === "immersive";
  const railRight = immersiveRail ? immersiveRailRight(insets.right) : 8;
  const railGap = immersiveRail ? immersiveRailGap(itemHeight - stackBottom) : null;
  const side = preferSide && itemHeight - stackBottom >= (onFeedMenu ? 400 : 460);
  const caption = (
    <Pressable onPress={() => captionGlide.toggle(!captionExpanded)} hitSlop={8}>
      <TextGlide glide={captionGlide}>
      {shownTitle ? (
        <Text
          numberOfLines={captionExpanded ? undefined : 1}
          style={styles.captionTitle}
        >
          <BoldText text={shownTitle} heavy />
        </Text>
      ) : null}
      {shownDescription ? (
        <Text
          numberOfLines={captionExpanded ? undefined : 2}
          style={styles.captionBody}
        >
          <PostStyledText text={shownDescription} />
        </Text>
      ) : null}
      </TextGlide>
      {/* Web shows the affordance on a long description; the title
          is clamped to one line here, so a long one earns it too —
          otherwise a clamped caption offers no hint it opens. */}
      {shownDescription.length > 80 || shownTitle.length > 40 ? (
        <Text style={styles.captionMore}>
          {captionExpanded ? _copy("copy.4fdd3b6201a2", { defaultValue: "less" }) : _copy("copy.187897ce0afc", { defaultValue: "more" })}
        </Text>
      ) : null}
    </Pressable>
  );

  const heartCell = (
    <>
      <View style={side ? { position: "relative" } : { flex: 1 }}>
        <MessageMenuHost key={String(tokenId)} menu={tray} onVisibilityChange={onTrayVisibility}>
          {(held, close) => (
            <ReactionPicker
              open={!!held && held.tokenId === tokenId}
              current={myReaction}
              counts={reactionCounts}
              onSelect={(reaction) => { close(); handleReaction(reaction); }}
              onClose={close}
              align={side ? "right" : "left"}
              onShowInfo={isOwnShort && tokenId != null ? () => setShowReactionInfo(true) : undefined}
            />
          )}
        </MessageMenuHost>
        <ActionButton
          side={side}
          icon={scroller || heartTap ? "Heart" : thumbDown ? "ThumbsDown" : "ThumbsUp"}
          iconNode={scroller || heartTap ? <HeartIcon liked={thumbMine} size={side ? RAIL_ICON : scroller ? 25 : 20} color={ICON_COLOR} /> : undefined}
          glyph={thumbGlyph}
          glyphAnimated={!!thumbGlyph && thumbGlyph === myReaction}
          glyphPlaying={glyphLive}
          nod={thumbMine && !heartTap ? (thumbDown ? "down" : "up") : undefined}
          active={thumbMine}
          label={formatCompactNumber(thumbCount)}
          onPress={() => { if (pickerOpen.current) { closeTray(); return; } handleLike(); }}
          onLongPress={() => tray.open({ tokenId })}
          pagerGesture={pagerGesture}
          accessibilityLabel={
            myReaction
              ? _copy("copy.a3156ed263d2", { defaultValue: "{{value1}}: hold to change your reaction", value1: reactionMeta(myReaction).label })
              : _copy("copy.12b91b0ac5dd", { defaultValue: "{{value1}}: hold to react", value1: reactionMeta(heartTap ?? leadReaction ?? "like").label })
          }
        />
      </View>
    </>
  );
  const commentCell = (
    <>
      <ActionButton
        side={side}
        icon="MessageSquare"
        label={formatCompactNumber(commentCount)}
        onPress={handleComment}
        onLongPress={onFeedMenu}
        pagerGesture={pagerGesture}
        accessibilityLabel={t("settings.comments")}
      />
    </>
  );
  const shareCell = (
    <>
      <ActionButton
        side={side}
        icon="Share2"
        iconNode={shareIconStyle === "distribute" ? <DistributeIcon size={side ? RAIL_ICON : 20} color={ICON_COLOR} strokeWidth={reposted ? 2.6 : 1.8} /> : undefined}
        active={reposted}
        label={formatCompactNumber(shareCount)}
        onPress={() => setShowShareSheet(true)}
        onLongPress={onFeedMenu}
        pagerGesture={pagerGesture}
        accessibilityLabel={t("postOptions.share")}
      />
    </>
  );
  const tipCell = (
    <>
      {(showPurchaseOffer || TOKEN_SPENDING_ENABLED || RIFT_TIP_PURCHASES_AVAILABLE) && (
      <ActionButton
        side={side}
        icon="Gem"
        iconRef={tipIcon}
        iconNode={postGift ? <TipGemIcon tipped gift={postGift} burstKey={tipBurst} size={side ? RAIL_ICON : 20} color={ICON_COLOR} /> : undefined}
        label={formatCompactNumber(tipCount)}
        onPress={handleTip}
        onLongPress={onFeedMenu}
        pagerGesture={pagerGesture}
        accessibilityLabel={t("comments.tip")}
      />
      )}
    </>
  );
  const saveCell = (
    <>
      <ActionButton side={side} icon="Bookmark" label={formatCompactNumber(saveCount)} active={isSaved} onPress={onSave} onLongPress={onFeedMenu} pagerGesture={pagerGesture}
        accessibilityLabel={isSaved ? t("postOptions.removeBookmark", "Remove bookmark") : t("postOptions.bookmark", "Bookmark")} />
    </>
  );
  const viewsCell = (
    <>
      {/* The view count takes the old three-dot seat; the dots live top
          right. Scroller's home feed keeps its count by the name. */}
      {(side || !onFeedMenu) && (
        <ActionButton side={side} icon="Eye" label={formatCompactNumber(views)} pagerGesture={pagerGesture}
          onPress={() => navigation.navigate(ScreenNames.PostInfo, { tokenId: String(tokenId) })}
          onLongPress={onFeedMenu} accessibilityLabel={t("postInfo.title", "Post info")} />
      )}
    </>
  );
  // Side rail: heart at the top down to views. Row under the caption
  // (owner 12-18): tips far left, heart far right with messages beside it.
  const actionButtons = (
    <>
      {immersiveRail ? <>{heartCell}{commentCell}{shareCell}{saveCell}{tipCell}{viewsCell}</>
        : side ? <>{heartCell}{commentCell}{shareCell}{tipCell}{saveCell}{viewsCell}</>
        : <>{tipCell}{saveCell}{shareCell}{viewsCell}{commentCell}{heartCell}</>}
      {scroller && !!photoSongUrl && !photoMedia?.audioPost && isActive && (
        <Pressable accessibilityRole="button"
          accessibilityLabel={isMuted || !volume || !isPlaying ? t("audioPost.play") : t("audioPost.pause")}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          onPress={event => {
            event.stopPropagation();
            toggleSong();
          }}>
          <PhotoBars playing={isPlaying && !isMuted && volume > 0} accent={appTheme.colors.accent} progress={progress} />
        </Pressable>
      )}
    </>
  );

  // Kept, only unseen, while a surface plays: the surface goes the moment the
  // short is paged away, and a poster that has to be drawn first comes too late.
  const posterUp = !firstFrameRendered || !viewMounted || (melts && !stillGone);
  const poster = (
    <Reanimated.View style={[pictureKnown ? videoBoxStyle : StyleSheet.absoluteFill, !posterUp && styles.unseen]} pointerEvents="none">
      {opening?.from.picture && pictureKnown ? <TappedPicture from={opening.from} width={restClip.width} onShown={onCoverShown} /> : null}
      <Image source={thumbnail} autoplay={false} style={StyleSheet.absoluteFill} contentFit={pictureKnown ? "cover" : "contain"} transition={0} pointerEvents="none" onDisplay={onCoverShown} />
    </Reanimated.View>
  );

  return (
    <View ref={frameRef} collapsable={false} style={{ width: SCREEN_WIDTH, height: itemHeight }}>
      <OpeningStage opening={opening} clip={restClip} width={SCREEN_WIDTH} height={itemHeight}>
      <GestureDetector gesture={screenGesture}>
        <Reanimated.View
          style={[styles.playerFrame, showComments && { backgroundColor: "#000" }, cleanStage ? { backgroundColor: "#000" } : photoMedia && (photoShown || photoMedia.audioPost) && { backgroundColor: photoBackdrop }, playerStyle]}
        >
        <Reanimated.View style={pictureStyle}>
        <Reanimated.View style={pictureContentStyle}>
        {/* A clip that doesn't fill the screen sits on a blurred, dimmed copy
            of its own poster, so its edges blend out rather than cutting a
            hard line across the caption and action row. */}
        {!surfaceActive || !isNearby ? null : cleanStage ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }]} pointerEvents="none" />
        ) : fillsWide || (!noVideo && backdropSource) ? (
          <View style={[StyleSheet.absoluteFill, fillsWide && { backgroundColor: "#000" }]} pointerEvents="none">
            {/* The glow of a wide clip needs its own download and arrives late,
                so the small poster stays under it and the bars never go black. */}
            {!noVideo && backdropSource && !(fillsWide && wideStage === 'floor') ? <>
              <BlurSafeImage source={backdropSource} autoplay={false} startSize={{ width: SCREEN_WIDTH, height: itemHeight }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={30} transition={0} />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.35)" }]} />
            </> : null}
            {fillsWide && wideStage ? (
              <WideVideoFill
                look={wideStage}
                width={SCREEN_WIDTH}
                height={itemHeight}
                picture={restPicture}
                poster={typeof thumbnail === 'string' ? thumbnail : undefined}
                storyboard={storyboard}
                player={player}
                live={isActive && isPlaying}
              />
            ) : null}
          </View>
        ) : null}
        {/* useVideoPlayer never returns null, so a thumbnail-instead-of-player
            branch could never render and the short was a black frame until its
            first frame (or forever on a load failure). Draw the thumbnail under
            the VideoView and drop it once a frame has painted. */}
        {noVideo ? null : thumbnail && (!firstFrameRendered || (melts && !stillGone)) ? (
          // One element whether or not the picture size is known yet: it sits
          // where the video will once the size arrives. Two branches swapped
          // the Image out at that moment, and the poster went black while the
          // new one decoded, which read as an extra step in opening a Short.
          directSurface ? null : poster
        ) : pictureKnown && backdropSource ? null : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }]} pointerEvents="none" />
        )}
        {/* Leaving the app from Shorts never starts PiP; the PiP button still does. */}
        {viewMounted ? (
          <Reanimated.View style={[videoBoxStyle, melts && pictureInStyle]} pointerEvents="none">
            <PersistentVideoView
              ref={isActive ? activeVideoRef : undefined}
              allowsPictureInPicture
              startsPictureInPictureAutomatically={false}
              player={player}
              style={[StyleSheet.absoluteFill, { opacity: firstFrameRendered ? 1 : 0 }]}
              contentFit={pictureKnown ? "fill" : "contain"}
              nativeControls={false}
              key={`${directSurface ? "surface" : "texture"}-${surfaceVersion}`}
              surfaceType={directSurface ? "surfaceView" : "textureView"}
              pointerEvents="none"
              onFirstFrameRender={() => { setFirstFrameRendered(true); finishInAppMiniRestore(player); }}
            />
          </Reanimated.View>
        ) : null}
        {/* A SurfaceView shows through everything drawn under it, so its
            poster has to sit on top until the first frame is up. */}
        {directSurface && !noVideo && thumbnail ? poster : null}
        </Reanimated.View>
        </Reanimated.View>
        {reelStill && (
          <ReelStillSlide
            still={shownStill ?? reelStill}
            width={SCREEN_WIDTH}
            sideRail={side}
            top={onFeedMenu ? menuTop + 104 : undefined}
            foot={onFeedMenu && side ? stackBottom + 84 : undefined}
            height={itemHeight}
            isActive={isActive}
            bgId={reelBgId}
            showBg={showPostBg}
            onOpenPost={openPostPage}
            item={item}
            onOpenLocked={onOpenLocked}
          />
        )}
        {photoMedia?.audioPost && <ShortsAudioStage id={String(tokenId)} cover={photoMedia.thumbnail} artist={displayName} width={SCREEN_WIDTH}
          top={onFeedMenu ? menuTop + 96 : topChromeBand} bottom={stackBottom} stackHeight={overlayHeight} active={isActive}
          sounding={isPlaying && !isMuted && volume > 0} progress={progress} getDuration={getClipDuration} onSeek={seekSong} onToggle={toggleSong} touchAt={stageTouchAt} pagerGesture={pagerGesture} />}
        {photoMedia && !photoMedia.audioPost && <ShortsPhotoPager images={photoMedia.imageUrls} active={isActive} overPicture={!!thumbnailOverride} onShown={() => setPhotoShown(true)} galleryKey={String(tokenId)} width={SCREEN_WIDTH} height={itemHeight} pagerGesture={pagerGesture} counterTop={onFeedMenu ? menuTop + 108 : topChromeBand + 4} />}
        {showLockCard && (
          <ReelLockCard
            subscribers={subLocked}
            line={subLocked
              ? (subQuote ? `${t("feedCard.subscribeFrom")} ${formatSubscriberTokens(subQuote.tokens)} ${tokenLabel()}` : username ? t("feedCard.subscribeTo", { name: username }) : t("feedCard.subscribeToCreator"))
              : undefined}
            onPress={subLocked
              ? () => { const id = username || minterAddress; if (id) showUserProfile(id, DIGITAL_PURCHASES_ENABLED ? { source: "subscription-gate" } : undefined); }
              : openPostPage}
          />
        )}
        {playbackPhase === 'failed' && isActive && <Pressable accessibilityRole="button"
          accessibilityLabel={t('common.retry')} style={{ position: 'absolute', top: 140 + (onFeedMenu ? barTop : 0), alignSelf: 'center', minHeight: 44, justifyContent: 'center', borderRadius: 10, paddingHorizontal: 16, backgroundColor: 'rgba(0,0,0,0.7)' }}
          onPress={() => {
            setIsPausedByUser(false);
            playIfActive();
          }}><Text style={{ color: '#fff' }}>{t('common.retry')}</Text></Pressable>}
        </Reanimated.View>
      </GestureDetector>
      </OpeningStage>
      {watch && isActive && opened && chromeVisible && !showComments && !captionExpanded && !pipPlayer && (
        <View pointerEvents="box-none" style={{ position: "absolute", top: insets.top + EDGE, left: 68, right: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {canMinimize ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("liveViewer.minimise")}
              style={[styles.backButton, styles.watchControl]} onPress={() => {
                if (miniHandingOff.value) return;
                miniHandingOff.value = true;
                minimizeFromDrag();
              }}>
              <KeepDarkScope><Icon name="ChevronDown" size={24} color="#fff" /></KeepDarkScope>
            </Pressable>
          ) : <View />}
        </View>
      )}
      {/* Right under the picture. A long caption pushes it up over the
          picture instead of hiding it. */}
      {watch && isActive && opened && chromeVisible && !showComments && !captionExpanded && !pipPlayer && (
        <Reanimated.View pointerEvents="box-none" style={[styles.watchFullscreen, watchFullscreenStyle]}>
          <Pressable accessibilityRole="button" onPress={() => openFullscreen()} style={styles.watchFullscreenTap}>
            {/* Over the video, so the white label stays white on a light tone. */}
            <KeepDarkScope>
              <View style={styles.watchFullscreenPill}>
                <Icon name="Maximize2" size={16} color="#fff" />
                <Text style={styles.watchFullscreenLabel}>{t("player.fullscreen")}</Text>
              </View>
            </KeepDarkScope>
          </Pressable>
        </Reanimated.View>
      )}


      {tapAnimReaction && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: tapAnimPos.x,
            top: tapAnimPos.y,
            width: TAP_HEART,
            height: TAP_HEART,
            zIndex: 100,
          }}
        >
          <Animated.View
            style={{
              position: "absolute",
              width: TAP_HEART,
              height: TAP_HEART,
              alignItems: "center",
              justifyContent: "center",
              opacity: tapAnimProgress.interpolate({
                inputRange: [0, 0.18, 0.68, 1],
                // The overlay is mounted in response to the tap. Beginning at
                // zero let the video compositor consume its entrance before a
                // visible frame reached the screen.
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
              <Text style={{ fontSize: 100, lineHeight: TAP_HEART }}>{reactionMeta(tapAnimReaction).emoji}</Text>
            ) : (
              <TwoHearts size={tapAnimReaction === "love" ? TAP_HEART : 116} tilt={tapAnimTilt} color={tapAnimReaction === "love" ? "#F43F5E" : "#0EA5E9"} />
            )}
          </Animated.View>

          {tapAnimReaction === "love" && LOVE_BLOOM.map((spark, index) => (
            <Animated.View
              key={index}
              style={{
                position: "absolute",
                left: TAP_HEART / 2 - spark.size / 2,
                top: TAP_HEART / 2 - spark.size / 2,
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

      {/* A hold's speed-up shows nothing: the picture speeding up is the
          feedback. A double-tap jump shows a soft count on its side. */}
      {seekFlash && (
        <Animated.View
          key={seekFlash.run}
          pointerEvents="none"
          style={[styles.seekFlash, seekFlash.side < 0 ? { left: SCREEN_WIDTH * 0.1 } : { right: SCREEN_WIDTH * 0.1 }, { top: itemHeight / 2 - 16, opacity: seekFlashOpacity }]}
        >
          <Text style={styles.seekFlashText}>{seekFlash.side < 0 ? "−" : "+"}{seekFlash.total}s</Text>
        </Animated.View>
      )}

      {!!videoUrl && isActive && isPausedByUser && !showComments && (
        <View style={[styles.pauseOverlay, watch ? { top: watchTop, bottom: itemHeight - watchBottom } : null]} pointerEvents="none">
          <View style={styles.pausePlay}>
            <ChromeFill top radius={32} />
            <View style={styles.pausePlayGlyph}><Icon name="Play" size={32} color="#fff" fill="#fff" /></View>
          </View>
        </View>
      )}

      {/* The timeline, in its own row between the action row and the player's
          buttons. Along the floor of the screen it sat inside the strip iOS
          keeps for its home gesture, so a drag there switched apps instead of
          seeking. Up here it is a finger tall, and grows a glass lens. */}
      <Animated.View
        style={[styles.scrubTrack, { bottom: scrubBottom, opacity: videoUrl ? chromeOpacity : 0 }]}
        pointerEvents={videoUrl && chromeVisible && isActive ? "auto" : "none"}
      >
        {/* Drawn over the picture or the always-dark stage, so it keeps its
            white in System Light. */}
        <KeepDarkScope>
        <GestureDetector gesture={scrubGesture}>
          <View
            style={[styles.scrubHitArea, lineOnBar && styles.scrubHitAreaOnBar]}
            onLayout={onScrubTrackLayout}
            {...scrubTouchGuard}
            accessibilityRole="adjustable"
          >
            <View style={[styles.scrubLine, scrubbing && styles.scrubLineActive, lineOnBar && styles.scrubLineOnBar]}>
              <Animated.View
                style={[styles.scrubFill, scrubbing && styles.scrubFillActive, scroller && { backgroundColor: appTheme.colors.accent }, scrubFillStyle]}
              />
            </View>
            <Animated.View style={[styles.scrubThumbSlot, lineOnBar && (scrubbing ? styles.scrubLensSlotOnBar : styles.scrubThumbSlotOnBar), scrubThumbStyle]} pointerEvents="none">
              {scrubbing ? (
                // The lens: the line under the finger, drawn larger inside glass.
                <Reanimated.View entering={ZoomIn.duration(160)} style={styles.scrubLens}>
                  <View style={styles.scrubLensLine}>
                    <View style={styles.scrubLensPlayed} />
                  </View>
                  <LinearGradient
                    colors={["rgba(255,255,255,0.5)", "rgba(255,255,255,0)", "rgba(255,255,255,0.14)"]}
                    locations={[0, 0.45, 1]}
                    style={StyleSheet.absoluteFill}
                  />
                </Reanimated.View>
              ) : !cleanProgress ? (
                <Reanimated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} style={styles.scrubThumb} />
              ) : null}
            </Animated.View>
          </View>
        </GestureDetector>
        </KeepDarkScope>
        {/* The frame under the finger, with its time, floated over the lens.
            Without a storyboard it is just the time. */}
        <View style={styles.scrubPreviewLayer} pointerEvents="none">
          <StoryboardPreview
            storyboard={storyboard}
            fraction={scrubRatio}
            duration={getClipDuration()}
            trackWidth={trackWidth}
            visible={scrubbing}
            bottom={lineOnBar ? 48 : SCRUB_HEIGHT / 2 + 24}
            timeOnly
            showTotal
          />
          {!playbackButtons && videoUrl && !scrubbing && !cleanProgress && <ShortsTimeLabel progress={progress} getDuration={getClipDuration} />}
        </View>
      </Animated.View>
      {hasPlaybackRow && isActive && ownsVideo && Number(tokenId) > 0 && !pipPlayer && (
        <ShortSubtitles key={String(tokenId)} tokenId={tokenId} player={player} progress={progress} duration={getClipDuration}
          enabled={!!subtitleControls?.enabled} onControls={setSubtitleControls}
          bottomOffset={chromeVisible ? stackBottom + (preferSide ? 110 : 160) : 26} />
      )}

      {/* Faded, not unmounted: the swipe-down clear and the restore tap both
          animate this, and keeping it mounted means nothing re-lays-out on the
          way back. pointerEvents goes with it so a cleared frame cannot be
          tapped through an invisible avatar. */}
      <Reanimated.View style={[StyleSheet.absoluteFill, miniChromeStyle]} pointerEvents="box-none">
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: chromeOpacity }]}
        pointerEvents={chromeLive ? "box-none" : "none"}
        // A button pressed while faded also brings the rest of the chrome back.
        onTouchStart={autoHidden ? () => setAutoHidden(false) : undefined}
      >
        {playbackButtons && isActive && (
          <View testID="shorts-playback" className="dark-surface"
            onTouchStart={() => restartAutoHide.current?.()}
            style={[styles.playbackRow, { bottom: playbackInset }]}
            pointerEvents={chromeVisible && !scrubbing ? "box-none" : "none"}>
            <Pressable style={styles.playbackButton} accessibilityRole="button"
              accessibilityLabel={isPlaying ? t("audioPost.pause") : t("audioPost.play")}
              onPress={() => togglePlayPauseRef.current()}>
              <Icon name={isPlaying ? "Pause" : "Play"} color="#fff" size={20} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <ShortsTimeLabel progress={progress} getDuration={getClipDuration} remaining />
            </View>
            <Pressable style={styles.playbackButton} onPress={onCycleSpeed}
              accessibilityRole="button" accessibilityLabel={t("player.playbackSpeed")}
              accessibilityValue={{ text: formatRate(playbackRate) }}>
              <Text style={styles.playbackRate}>{formatRate(playbackRate)}</Text>
            </Pressable>
            <View style={styles.playbackButton} accessible accessibilityRole="button"
              onAccessibilityTap={onToggleSound}
              accessibilityLabel={isMuted || !volume ? _copy("copy.ce4ee4efc5e3", { defaultValue: "Unmute" }) : _copy("copy.8dd6857baf02", { defaultValue: "Mute" })}
              {...speaker.panHandlers}>
              <Icon name={isMuted || !volume ? "VolumeX" : "Volume2"} size={20} color="#fff" />
              {adjusting && <View style={styles.volumeTrack} pointerEvents="none">
                <ChromeFill top />
                <View style={styles.volumeTrackInner}>
                  <View style={[styles.volumeFill, { height: `${Math.round((isMuted ? 0 : volume) * 100)}%` }]} />
                </View>
              </View>}
            </View>
            {Number(tokenId) > 0 && (
              <Pressable style={styles.playbackButton} accessibilityRole="button" accessibilityLabel={t("subtitles.title")}
                disabled={!subtitleControls} accessibilityState={{ selected: subtitleControls?.enabled, busy: subtitleControls?.loading }}
                onPress={() => subtitleControls?.openLanguages()}>
                {/* White like the buttons beside it; a small dot marks it on. */}
                <Icon name="Captions" size={20} color="#fff" />
                {subtitleControls?.enabled && <View style={styles.captionOnDot} pointerEvents="none" />}
              </Pressable>
            )}
            {wideClip && <Pressable style={styles.playbackButton} onPress={() => openFullscreen()}
              accessibilityRole="button" accessibilityLabel={t("player.enterFullscreen")}>
              <Icon name="Maximize2" size={20} color="#fff" />
            </Pressable>}
            <PictureInPictureButton videoRef={activeVideoRef} plain size={CHROME_SIZE} />
          </View>
        )}
        {/* An open caption dims the video so it reads properly, as on web. A
            tap on the dimmed video closes it again. */}
        {captionExpanded && (
          <Reanimated.View
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(200)}
            style={[StyleSheet.absoluteFill, styles.captionDim]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => captionGlide.toggle(false)}
              accessibilityRole="button"
              accessibilityLabel={_copy("copy.4fdd3b6201a2", { defaultValue: "less" })}
            />
          </Reanimated.View>
        )}

        {/* Legibility gradient behind the bottom stack, as on web. */}
        <LinearGradient
          colors={["transparent", "rgba(0,0,0,0.45)", "rgba(0,0,0,0.85)"]}
          style={[styles.bottomGradient, onFeedMenu && { height: "42%", maxHeight: 340 }]}
          pointerEvents="none"
        />

        {/* Creator info + caption, with the action row as the bottommost
            element.

            The stack takes touches rather than being box-none, which is both
            what web does (`pointer-events-auto` on its caption and action row,
            `none` only on the wrapper) and what the swipe-down needs. On
            Android gesture-handler runs its own hit test, and under BOX_NONE
            it records a view's handlers only if some descendant was itself a
            valid target — background-less Views never are, and an Icon is SVG
            rather than child Views, so the handler would only ever be reached
            through the text leaves. Empty pixels between the icons, which is
            most of the row, would silently not start the gesture.

            The trade is explicit: these pixels can start the swipe or fall
            through to the video, not both. Web makes the same one. */}
        <GestureDetector gesture={bottomStackGesture}>
          <View
            onLayout={(e) => {
              const height = e.nativeEvent.layout.height;
              overlayHeight.value = height;
            }}
            style={[
              styles.bottomStack,
              { bottom: stackBottom, right: side ? (immersiveRail ? railRight + 60 : EDGE + 56) : EDGE },
            ]}
          >
            <View style={[styles.captionBlock, onFeedMenu && styles.scrollerCaption]}>
              {/* The view count sits beside the creator, outside the tap that
                  opens their profile: it is a count, not a button. Tapping it
                  opened the profile over the viewer, which on iPhone could
                  leave the screen stuck while that window was refused. */}
              <View style={styles.creatorRow}>
              <GestureDetector gesture={creatorTap}>
              <View
                style={styles.creatorTapArea}
                accessible
                accessibilityRole="button"
                accessibilityLabel={displayName}
                onAccessibilityTap={handleUserPress}
              >
                {/* The shared Avatar, not a bare expo-image: it guards the
                    "default-avatar" sentinel, falls back to the initial on a
                    load error, and carries a recyclingKey so a reused cell never
                    shows the previous creator's face. Web's equivalent is the
                    Avatar/AvatarFallback pair at w-12 h-12 rounded-xl. */}
                {!side && <Avatar
                  uri={avatarUrl}
                  name={displayName}
                  // An animated avatar decoded every frame on each mounted
                  // short; only the one being watched plays it.
                  animate={isActive}
                  size={48}
                />}
                <View style={styles.creatorText}>
                  <View style={styles.creatorNameRow}>
                    <Text numberOfLines={1} style={[styles.creatorName, styles.creatorNameText]}>
                      {scroller && !onFeedMenu && username ? `@${username}` : displayName}
                    </Text>
                    <NameBadge address={minterAddress} badge={badgeImg} size={16} lineHeight={20} />
                  </View>
                  {(!scroller || (onFeedMenu && displayName !== username)) && username ? (
                    <Text numberOfLines={1} style={styles.creatorHandle}>
                      @{username}{postAge ? ` · ${postAge}` : ""}
                    </Text>
                  ) : postAge ? (
                    <Text numberOfLines={1} style={styles.creatorHandle}>{postAge}</Text>
                  ) : null}
                </View>
              </View>
              </GestureDetector>
                {canFollow && (
                  // Drawn over the video, so light themes must not turn it into dark ink.
                  <KeepDarkScope>
                    <Pressable accessibilityRole="button" accessibilityLabel={t("follow.follow")}
                      onPress={followCreator} onLongPress={onFeedMenu} hitSlop={5} style={styles.creatorFollow}>
                      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.creatorFollowText}>{t("follow.follow")}</Text>
                    </Pressable>
                  </KeepDarkScope>
                )}
                {!side && onFeedMenu && <View style={styles.viewCount}>
                    <Icon name="Eye" size={16} color={ICON_COLOR} strokeWidth={1.8} />
                    <Text style={styles.actionCount} numberOfLines={1}>{formatCompactNumber(views)}</Text>
                  </View>}
              </View>

              {photoMedia?.sound ? <Text numberOfLines={1} style={styles.captionBody}>♫ {photoMedia.sound}</Text> : null}
              {shownTitle || shownDescription ? (
                onFeedMenu && captionExpanded ? (
                  <ScrollView nestedScrollEnabled style={{ maxHeight: itemHeight * 0.48 }}>{caption}</ScrollView>
                ) : caption
              ) : null}
              {showTranslate || translateSeat ? (
                <View style={[styles.captionTranslate, !showTranslate && { opacity: 0 }]}
                  pointerEvents={showTranslate ? "auto" : "none"}
                  accessibilityElementsHidden={!showTranslate}
                  importantForAccessibility={showTranslate ? "auto" : "no-hide-descendants"}>
                  <TranslateButton
                    isTranslated={isTranslated}
                    isLoading={translating}
                    detectedLanguage={item.detectedLanguage}
                    onTranslate={handleTranslate}
                    onShowOriginal={handleShowOriginal}
                    inline
                  />
                </View>
              ) : null}
              {/* "Duet with @x", "3 reactions" and the rest, as web's Shorts viewer. */}
              <RemixCredits tokenId={tokenId} overlay enabled={!noVideo && isActive} />
            </View>
            {!side && (
              <View testID="shorts-actions" className="dark-surface"
                pointerEvents={scrubbing || autoHidden ? "none" : "box-none"}
                style={[styles.actionRow, scrubbing && { opacity: 0 }]}>
                {actionButtons}
              </View>
            )}
          </View>
        </GestureDetector>

        {side && (
          <View testID="shorts-actions" className="dark-surface"
            pointerEvents={scrubbing || autoHidden ? "none" : "box-none"}
            style={[styles.actionBar, {
              bottom: stackBottom, right: railRight,
              gap: railGap ?? (scroller ? 4 : Math.min(15, Math.max(2, (itemHeight - stackBottom - (onFeedMenu ? 400 : 460)) / 8))),
            }, scrubbing && { opacity: 0 }]}>
            <View style={{ alignItems: "center", marginBottom: 10 }}>
              <Pressable onPress={handleUserPress} onLongPress={onFeedMenu} delayLongPress={400} accessibilityRole="button" accessibilityLabel={displayName}
                style={{ borderRadius: 22, borderWidth: 2, borderColor: "#fff", overflow: "hidden" }}>
                <Avatar uri={avatarUrl} name={displayName} animate={isActive} size={scroller ? 40 : 38} />
              </Pressable>
            </View>
            {actionButtons}
          </View>
        )}

      </Animated.View>
      </Reanimated.View>

      {showShareSheet && tokenId != null && (
        <ShareSheet
          visible={showShareSheet}
          onClose={() => setShowShareSheet(false)}
          isReposted={reposted}
          onRepost={() => handleRepost(true)}
          onUndoRepost={() => handleRepost(false)}
          onQuote={handleQuote}
          canQuote={quoteId != null}
          canRepost={isPublicShort}
          onCopyLink={handleCopyLink}
          screenshotTokenId={!subLocked && !otherLocked && canScreenshotPost({ ...item, tokenId }) ? tokenId : undefined}
          // As on a feed post: send this short straight into a conversation.
          onSendToDm={viewerSignedIn && isPublicShort ? () => setShowShareToDm(true) : undefined}
          // Same first row as the ⋯ menu: put this short on a Moment.
          onShareToMoment={isPublicShort && canShareToMoment(item) && /^\d+$/.test(String(tokenId))
            ? () => requireAuth(() => {
                if (!navigation.isFocused()) return;
                const start = () => openPostMoment(Number(tokenId), item);
                if (!navigation.canGoBack()) return start();
                // The native transparent viewer can cover the global Moments
                // host on iOS. Remove it before presenting the composer.
                stopPlayback();
                let done = false;
                const finish = () => {
                  if (done) return;
                  done = true;
                  clearTimeout(timer);
                  unsubscribe();
                  start();
                };
                const unsubscribe = navigation.addListener("transitionEnd", (event: { data: { closing: boolean } }) => {
                  if (event.data.closing) finish();
                });
                const timer = setTimeout(finish, 450);
                navigation.goBack();
              })
            : undefined}
          embedTokenId={isPublicShort ? tokenId : undefined}
          shareUrl={sharedPostUrl}
        />
      )}

      {showShareToDm && tokenId != null && (
        <ShareToDmSheet
          visible={showShareToDm}
          onClose={() => setShowShareToDm(false)}
          url={sharedPostUrl!}
          postTitle={title || undefined}
        />
      )}

      {tokenId != null && (
        <CommentBottomSheet
          visible={showComments}
          inlineHeight={splitHeight}
          inlineMost={itemHeight - insets.top - topGestureGap(insets.top)}
          inlineUnder={onFeedMenu || overBar ? TAB_BAR_PILL_HEIGHT : 0}
          slideOffset={commentsSlide}
          onClose={() => setShowComments(false)}
          tokenId={tokenId}
          commentsDisabled={!!(item as any).commentsDisabled}
          replyPolicy={(item as any).replyPolicy}
          forKids={!!(item as any).forKids}
          postCreator={{ address: minterAddress, displayName, username }}
          placeholder={t("comments.shortsPlaceholder", { defaultValue: "Say something…" })}
        />
      )}

      {showReactionInfo && tokenId != null && (
        <ReactionInfoSheet
          visible={showReactionInfo}
          onClose={() => setShowReactionInfo(false)}
          tokenId={tokenId}
        />
      )}

      {minterAddress ? (
        <GlassTipSheet
          visible={showTipModal}
          onClose={() => setShowTipModal(false)}
          toAddress={minterAddress}
          tokenId={Number(tokenId) || 0}
          recipientName={displayName}
          recipientAvatar={avatarUrl}
          tipContext="content"
        />
      ) : null}
    </View>
  );
});

// Shorts already holds wide videos, so there is no Videos tab beside it.
const homeTypes = [
  ["all", "filters.all"], ["short", "feed.shorts"],
  ["feed-images", "filters.images"], ["feed-simple", "filters.text"], ["feed-audio", "creator.navAudio"],
] as const;
type HomeType = typeof homeTypes[number][0];
type ScrollerPanel = "post" | "filters" | null;
type HomeMode = {
  openLive: () => void;
  selectType: (type: HomeType) => void;
  following: boolean;
  setFollowing: (next: boolean) => void;
  postType: HomeType;
  openMenu: () => void;
  setPanel: (panel: ScrollerPanel) => void;
  /** Pull down on the first slide: start again without the posts that were just on top. */
  refresh: (seenIds: string[]) => void;
  /** Posts a refresh moved past, kept out of this visit's Home feed. */
  skipIds: ReadonlySet<string>;
  /** The viewer tells Home when a live room is on screen (the header steps aside). */
  onLiveSlide: (live: boolean) => void;
  /** The current post's options, held by the viewer for the header's long presses. */
  postOptions: React.MutableRefObject<(() => void) | null>;
  /** Starts the feed again from its first slide, held by the viewer for the Home button. */
  reload: React.MutableRefObject<(() => void) | null>;
};

/** Size of the Scroller top tabs. */
const HOME_TAB_FONT = 17;
const HOLD_MS = 450;

/**
 * One sideways row: LIVE, Following, For You, then the post types. The whole
 * row scrolls and the picked tab glides to the middle. Activity opens only on
 * a second tap of Following, or a press and hold on it.
 */
function HomeCategories({ home, activityOpen, toggleActivity }: {
  home: HomeMode; activityOpen: boolean; toggleActivity: () => void;
}) {
  const { t } = useCopy();
  const { requireAuth } = useAuthActions();
  const rail = useRef<ScrollView>(null);
  const [rowWidth, setRowWidth] = useState(0);
  const spots = useRef<Record<string, { x: number; width: number }>>({});
  const current = home.following ? "following" : home.postType;
  const placed = useRef(false);
  const center = useCallback(() => {
    const spot = spots.current[current];
    if (!spot || !rowWidth) return;
    rail.current?.scrollTo({ x: Math.max(0, spot.x + spot.width / 2 - rowWidth / 2), animated: placed.current });
    placed.current = true;
  }, [current, rowWidth]);
  useEffect(center, [center]);
  const tab = (key: string, label: string, selected: boolean, press: () => void, hold?: () => void) => (
    <Pressable key={key} accessibilityRole="tab"
      accessibilityState={{ selected, expanded: key === "following" && selected ? activityOpen : undefined }}
      accessibilityHint={key === "following" ? t("nav.activity", "Activity") : undefined}
      onPress={press} onLongPress={hold ?? home.openMenu} delayLongPress={hold ? HOLD_MS : 400}
      onLayout={e => {
        const { x, width } = e.nativeEvent.layout;
        spots.current[key] = { x, width };
        if (key === current) center();
      }}
      style={railStyles.tab}>
      <Text numberOfLines={1} style={[railStyles.label, selected && railStyles.current]}>{label}</Text>
      {selected && <View pointerEvents="none" style={railStyles.line} />}
    </Pressable>
  );
  const openFollowing = () => requireAuth(() => home.setFollowing(true));
  return (
    <View style={railStyles.row}>
      <FadeEdgeRow scrollRef={rail} onRowWidth={setRowWidth} fadeWidth={CHIP_FADE}
        contentContainerStyle={[railStyles.track, { minWidth: rowWidth }]}>
        <Pressable onPress={home.openLive} onLongPress={home.openMenu} accessibilityRole="button"
          accessibilityLabel={t("liveShorts.live")} style={railStyles.live}>
          <View style={railStyles.liveBadge}>
            <Text style={railStyles.liveText}>{t("liveShorts.live")}</Text>
          </View>
        </Pressable>
        {tab("following", t("filters.following"), home.following,
          home.following ? toggleActivity : openFollowing,
          () => requireAuth(() => { if (!home.following) home.setFollowing(true); toggleActivity(); }))}
        {tab("all", t("filters.forYou", "For You"), !home.following && home.postType === "all", () => home.setFollowing(false))}
        {homeTypes.slice(1).map(([type, key]) =>
          tab(type, t(key), !home.following && home.postType === type, () => home.selectType(type)))}
      </FadeEdgeRow>
    </View>
  );
}

/**
 * The Scroller Home header. It sits above the feed, outside the viewer, so a
 * tab switch never rebuilds it: only the slides underneath change.
 */
export function ScrollerHomeHeader({ home, hidden }: { home: HomeMode; hidden: boolean }) {
  const { t } = useCopy();
  const navigation = useNavigation<any>();
  const { isLight } = useAppTheme();
  const { oneRow, rowTop, contentTop: barTop } = useScrollerBar();
  const [activityOpen, setActivityOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const LogoMenu: typeof import("../components/Profile/ScrollerProfileDrawer").default | null =
    menuOpen ? require("../components/Profile/ScrollerProfileDrawer").default : null;
  useEffect(() => {
    if (!home.following) setActivityOpen(false);
  }, [home.following]);
  const toggleActivity = useCallback(() => setActivityOpen(open => !open), []);
  const openOptions = () => home.postOptions.current?.();
  if (hidden) return null;
  const filters = (
    <Pressable onPress={home.openMenu} onLongPress={openOptions} accessibilityRole="button"
      accessibilityLabel={t("quickActions.title")} style={railStyles.shortcut}>
      <View style={railStyles.shade}><Icon name="Settings" size={20} color="#fff" /></View>
    </Pressable>
  );
  const search = (
    <Pressable onLongPress={openOptions} delayLongPress={400} onPress={() => navigation.navigate(ScreenNames.Explore)}
      accessibilityRole="button" accessibilityLabel={t("nav.explore")} style={railStyles.shortcut}>
      <View style={railStyles.shade}><Icon name="Search" size={20} color="#fff" /></View>
    </Pressable>
  );
  const tabs = <HomeCategories home={home} activityOpen={activityOpen} toggleActivity={toggleActivity} />;
  return (
    <>
      {home.following && activityOpen && (
        <View style={{ position: "absolute", top: barTop + EDGE + 92, left: 10, right: 10, paddingHorizontal: 6,
          zIndex: 24, borderRadius: 16, backgroundColor: isLight ? "#fffffff0" : "#101014df" }}>
          <StoryShelf />
        </View>
      )}
      {LogoMenu && <LogoMenu onClose={() => setMenuOpen(false)} />}
      <View className="dark-surface" style={[railStyles.bar, { top: rowTop }, oneRow && railStyles.oneRow]} pointerEvents="box-none">
        {oneRow ? <>{filters}{tabs}{search}</> : (
          <View style={railStyles.header} pointerEvents="box-none">
            <View style={railStyles.toolbar} pointerEvents="box-none">
              {filters}
              <Pressable onPress={() => setMenuOpen(true)} onLongPress={openOptions} delayLongPress={400} accessibilityRole="button"
                accessibilityLabel={t("profileDrawer.profileMenu")} accessibilityState={{ expanded: menuOpen }} style={railStyles.shortcut}>
                <View style={railStyles.shade}>
                  <Image source={require("../assets/web-icons/dehub-mark.png")} contentFit="contain" style={{ width: 22, height: 22 }} pointerEvents="none" />
                </View>
              </Pressable>
              {search}
            </View>
            <View style={railStyles.feeds} pointerEvents="box-none">{tabs}</View>
          </View>
        )}
      </View>
    </>
  );
}

const railStyles = StyleSheet.create({
  bar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 25, paddingTop: EDGE, paddingHorizontal: EDGE, paddingBottom: 10, flexDirection: "row" },
  header: { flex: 1, minWidth: 0 },
  oneRow: { paddingTop: 0, paddingHorizontal: 8 },
  toolbar: { flexDirection: "row", height: 44, alignItems: "center", justifyContent: "space-between" },
  shortcut: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  // The tabs' soft shadow, so the white icons hold on a white post. The padding
  // leaves it room: a filter is clipped to the view it sits on.
  shade: {
    padding: 8,
    ...(Platform.OS === "ios"
      ? { shadowColor: "#000", shadowOpacity: 0.75, shadowRadius: 2.5, shadowOffset: { width: 0, height: 1 } }
      : { filter: "drop-shadow(0px 1px 2px rgba(0,0,0,0.8))" }),
  },
  feeds: { flexDirection: "row", height: 44, width: "100%", maxWidth: 440, alignSelf: "center", alignItems: "center" },
  row: { flex: 1, minWidth: 0, height: 44 },
  track: { alignItems: "center", justifyContent: "center", gap: 18, paddingHorizontal: 8 },
  tab: { alignItems: "center", justifyContent: "center", height: 44 },
  live: { minWidth: 40, height: 44, alignItems: "center", justifyContent: "center" },
  liveBadge: { borderColor: "#fff", borderWidth: 2, borderRadius: 6, paddingHorizontal: 3, paddingVertical: 2, backgroundColor: "#0003" },
  liveText: { ...TEXT_SHADOW, fontSize: 10, fontWeight: "900", color: "#fff" },
  label: { ...TEXT_SHADOW, fontSize: HOME_TAB_FONT, fontWeight: "500", color: "rgba(255,255,255,0.68)" },
  current: { fontWeight: "700", color: "#fff" },
  line: { position: "absolute", bottom: 2, width: 26, height: 2, borderRadius: 1, backgroundColor: "#fff" },
});

export function ScrollerHome() {
  const { t } = useCopy();
  const { colors } = useAppTheme();
  const { openDrawer } = useDrawerActions();
  const clockRoom = useClockRoom();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [panel, setPanel] = useState<ScrollerPanel>(null);
  const [following, setFriends] = useState(false);
  const [postType, setType] = useState<HomeType>("all");
  const [liveOpen, setLiveOpen] = useState(false);
  const [round, setRound] = useState(0);
  const skipIds = useRef(new Set<string>()).current;
  const refresh = useCallback((seenIds: string[]) => {
    seenIds.forEach(id => skipIds.add(id));
    setRound(n => n + 1);
  }, [skipIds]);
  const openLive = useCallback(() => { setPanel(null); setLiveOpen(true); }, []);
  const { homeSwipeCreate } = useAppPrefs();
  const closeLive = useCallback(() => setLiveOpen(false), []);
  const selectType = useCallback((type: HomeType) => {
    setFriends(false);
    setType(type);
    setPanel(null);
  }, []);
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const friends = following && isSignedIn;
  const openMenu = useCallback(() => setPanel("filters"), []);
  const setFollowing = useCallback((next: boolean) => {
    setType("all");
    setFriends(next);
    setPanel(null);
  }, []);
  const [liveSlide, setLiveSlide] = useState(false);
  const postOptions = useRef<(() => void) | null>(null);
  const reload = useRef<(() => void) | null>(null);
  // Home pressed while already here: put any panel or live list away and start
  // the feed again with new posts on top.
  useEffect(() => navigation.addListener("tabPress", (event: unknown) => {
    if (tabPressIntentOf(event) === "navigate") return;
    setPanel(null);
    setLiveOpen(false);
    reload.current?.();
  }), [navigation]);
  const mode = useMemo(() => ({ following: friends, setFollowing, postType, openMenu, setPanel, openLive, selectType, refresh, skipIds, onLiveSlide: setLiveSlide, postOptions, reload }),
    [friends, setFollowing, postType, openMenu, openLive, selectType, refresh, skipIds]);
  // Tabs in row order: Following, For You, then the post types. A new tab's
  // slides come in from the side it sits on; a sideways flick on the slides
  // moves one tab over.
  const at = friends ? 0 : 1 + homeTypes.findIndex(([type]) => type === postType);
  const lastAt = useRef(at);
  const enterFrom = at === lastAt.current ? null : at > lastAt.current ? "right" : "left";
  useEffect(() => { lastAt.current = at; }, [at]);
  const goTo = useCallback((to: number) => {
    if (to === -1) {
      requireAuth(() => navigation.navigate(ScreenNames.Upload, { live: true }));
      return;
    }
    if (to === 0) { requireAuth(() => setFollowing(true)); return; }
    selectType(homeTypes[to - 1][0]);
  }, [navigation, requireAuth, setFollowing, selectType]);
  const { height: screenHeight } = useUprightWindow();
  // The bottom band holds the timeline and caption: a drag there scrubs.
  const flickFloor = screenHeight - 170;
  const flick = useMemo(() => Gesture.Pan()
    .onTouchesDown((e, manager) => {
      if (e.allTouches[0] && e.allTouches[0].absoluteY > flickFloor) manager.fail();
    })
    .activeOffsetX([-28, 28])
    .failOffsetY([-14, 14])
    .onEnd(e => {
      if (Math.abs(e.translationX) < 64 && Math.abs(e.velocityX) < 600) return;
      const to = at + (e.translationX < 0 ? 1 : -1);
      if (e.translationX > 0 && at <= 1 && homeSwipeCreate && isSignedIn && !panel && !liveOpen) {
        runOnJS(goTo)(-1);
        return;
      }
      if (to < 0 || to > homeTypes.length - 1) return;
      runOnJS(goTo)(to);
    }), [at, goTo, flickFloor, homeSwipeCreate, isSignedIn, panel, liveOpen]);
  const focused = useIsFocused();
  const parentActive = useFeedSurfaceActive();
  const requested = route.params?.feedTab;
  const filtersRequested = route.params?.openFeedFilters;
  useEffect(() => {
    if (!focused || (!requested && !filtersRequested)) return;
    setLiveOpen(requested === "live" && !filtersRequested);
    const wanted = requested === "video" ? "short" : requested;
    const match = homeTypes.find(([type]) => type === wanted);
    if (match) { setFriends(false); setType(match[0]); }
    setPanel(filtersRequested || (!match && requested !== "live") ? "filters" : null);
    navigation.setParams({ feedTab: undefined, openFeedFilters: undefined });
  }, [requested, filtersRequested, focused, navigation]);
  const choice = (key: string, selected: boolean, press: () => void) => (
    <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected }} onPress={press}
      style={{ minWidth: "29%", flexGrow: 1, minHeight: 46, paddingHorizontal: 12, justifyContent: "center",
        borderRadius: 12, backgroundColor: selected ? colors.accent : "#29292c" }}>
      <Text style={{ textAlign: "center", fontWeight: "700", color: selected ? "#000" : "#fff" }}>{t(key)}</Text>
    </Pressable>
  );
  const filters = panel ? (
    <View style={{ gap: 14, padding: 16 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {choice("filters.forYou", !friends, () => setFollowing(false))}
        {choice("filters.following", friends, () => { setPanel(null); requireAuth(() => setFollowing(true)); })}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {homeTypes.map(([type, label]) => choice(label, postType === type, () => { setType(type); setPanel(null); }))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {choice("nav.explore", false, () => { setPanel(null); navigation.navigate(ScreenNames.Explore); })}
        {choice("nav.bookmarks", false, () => { setPanel(null); requireAuth(() => navigation.navigate(ScreenNames.SavedPosts)); })}
        {choice("nav.settings", false, () => { setPanel(null); requireAuth(() => navigation.navigate(ScreenNames.AccountSettings)); })}
      </View>
      {choice("player.moreOptions", false, () => { setPanel(null); openDrawer(); })}
    </View>
  ) : null;
  return (
    <FeedPlaybackActiveContext.Provider value={focused && parentActive && panel !== "filters"}>
      {liveOpen ? <ScrollerLive onClose={closeLive} active={focused && parentActive} /> : (
        <View style={{ flex: 1, marginTop: -clockRoom }}>
          <GestureDetector gesture={flick}>
            <Reanimated.View key={String(friends) + postType + round} style={{ flex: 1 }}
              entering={enterFrom === "right" ? SlideInRight.duration(280) : enterFrom === "left" ? SlideInLeft.duration(280) : undefined}>
              <ShortsViewerScreen home={mode} panel={focused ? panel : null} filters={filters} />
            </Reanimated.View>
          </GestureDetector>
          <ScrollerHomeHeader home={mode} hidden={liveSlide} />
        </View>
      )}
    </FeedPlaybackActiveContext.Provider>
  );
}

/**
 * The reader's saved Shorts layout, kept after the first read. Read from
 * storage on every open, a reader who picked the side rail saw the bottom row
 * for the first frames and then the rail, one more jump while a Short opened.
 */
let savedShortsLayout: "side" | "bottom" | null = null;
let savedShortsLayoutRead = false;
function readShortsLayout(): Promise<"side" | "bottom" | null> {
  if (savedShortsLayoutRead) return Promise.resolve(savedShortsLayout);
  return AsyncStorage.getItem(SHORTS_LAYOUT).then(value => {
    savedShortsLayoutRead = true;
    if (value === "side" || value === "bottom") savedShortsLayout = value;
    return savedShortsLayout;
  }, () => null);
}
let savedImmersiveSide: boolean | null = null;
function readImmersiveSide(): Promise<boolean> {
  if (savedImmersiveSide !== null) return Promise.resolve(savedImmersiveSide);
  return AsyncStorage.getItem(IMMERSIVE_SHORTS_LAYOUT).then(value => (savedImmersiveSide ??= value !== "bottom"), () => true);
}
// Warm it before the first Short is opened.
void readShortsLayout();
void readImmersiveSide();

const ShortsViewerScreen = ({ home, panel, filters }: {
  home?: HomeMode;
  panel?: ScrollerPanel;
  filters?: React.ReactNode;
}) => {
  const { theme } = useAppTheme();
  const [position, setPosition] = useState<"side" | "bottom" | null>(savedShortsLayout);
  const [immersiveSide, setImmersiveSide] = useState(savedImmersiveSide ?? true);
  const preferSide = theme === "immersive" ? immersiveSide : position ? position === "side" : theme === "scroller";
  useEffect(() => {
    let mounted = true;
    void readShortsLayout().then(value => {
      if (mounted && value) setPosition(current => current ?? value);
    });
    void readImmersiveSide().then(value => { if (mounted) setImmersiveSide(value); });
    return () => { mounted = false; };
  }, []);
  const toggleLayout = () => {
    const next = preferSide ? "bottom" : "side";
    if (theme === "immersive") {
      savedImmersiveSide = !immersiveSide;
      setImmersiveSide(savedImmersiveSide);
      void AsyncStorage.setItem(IMMERSIVE_SHORTS_LAYOUT, next).catch(() => {});
      return;
    }
    setPosition(next);
    savedShortsLayout = next;
    savedShortsLayoutRead = true;
    void AsyncStorage.setItem(SHORTS_LAYOUT, next).catch(() => {});
  };
  const { t: _copy } = _useCopy();
  const downloadVideo = useVideoDownload();
  const mediaInsets = useSafeAreaInsets();
  const clockRoom = useClockRoom();
  const { t } = useCopy();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const kidsMode = useKidsModeLock();
  const homeParams = useMemo(() => home && ({
    feedParams: { reel: true, followingOnly: home.following, sortBy: home.following ? "createdAt" : "score" },
  }), [home]);
  const {
    initialItemKey,
    initialIndex: routeIndex = 0,
    initialItems = [],
    initialThumbnail,
    initialPage,
    feedParams = {},
  } = homeParams || (route?.params as any) || {};

  const [initialIndex] = useState(() => {
    if (initialItemKey == null) return routeIndex;
    const index = (initialItems as UnifiedFeedItem[]).findIndex((item) => peekKeyOf(item) === initialItemKey);
    return index >= 0 ? index : routeIndex;
  });

  // When entering from FeedCard with a single item, start at page 0
  // so the first loadMore fetches page 1 (the full first page of shorts).
  const isFromFeed = initialItems.length <= 1;

  const publicPost = useHomePostFilter();
  const [loadedItems, setItems] = useState<UnifiedFeedItem[]>(initialItems);
  const items = useMemo(() => home && !home.following ? loadedItems.filter(publicPost) : loadedItems,
    [loadedItems, home, publicPost]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  // Starts the scroll that stuck-Short reports are counted in.
  useEffect(() => { noteShortsViewerOpened(); }, []);
  // The sound session is set up once for the viewer, not once per short.
  // Redoing it as each short landed re-routed the phone's audio under a clip
  // that was already playing, which froze it for a beat on every swipe.
  const viewerPlaybackAllowed = useFeedPlaybackAllowed();
  // The Short that has just landed loads and starts alone; its neighbours get
  // a source once it moves (or after a short wait). Creating the next
  // player, its decoder and its surface in the same moments as the landed
  // clip's first frames held that first frame back and dropped frames right
  // after every swipe. Phones that already struggle wait longer.
  const releasedShortKey = useReleasedShortKey();
  const activeShortKey = items[activeIndex] ? (items[activeIndex].tokenId ?? items[activeIndex].id) : null;
  const [waitedShortKey, setWaitedShortKey] = useState<unknown>(null);
  useEffect(() => {
    const timer = setTimeout(() => setWaitedShortKey(activeShortKey), isLeanShortsPhone() ? 8000 : NEIGHBOUR_WAIT_MS);
    return () => clearTimeout(timer);
  }, [activeShortKey]);
  const neighbourBase = viewerPlaybackAllowed && !isThermallyConstrained();
  const prefetchNearby = neighbourBase && activeShortKey != null &&
    (releasedShortKey === activeShortKey || waitedShortKey === activeShortKey);
  // A neighbour that already holds a source keeps it while it stays beside
  // the Short on screen: the clip just swiped away stays buffered for a swipe
  // back instead of being dropped and rebuilt behind the wait above.
  const warmKeysRef = useRef(new Set<string>());
  useEffect(() => {
    const keep = new Set<string>();
    for (let i = activeIndex - 1; i <= activeIndex + 1; i++) {
      const item = items[i];
      if (!item) continue;
      const key = String(item.tokenId ?? item.id ?? i);
      if (warmKeysRef.current.has(key)) keep.add(key);
    }
    warmKeysRef.current = keep;
  }, [activeIndex, items]);
  // libs/backgroundVideoAudio takes it once a short plays with sound and holds
  // it across swipes; a muted viewer leaves other apps' music playing.
  // The viewer is opaque black, so a live theme scene behind it (a WebGL
  // page under the navigator) was drawing every frame for nobody. Pause it
  // while the viewer is in front; it carries on from where it was.
  useEffect(() => {
    const hide = () => setThemeBackdropVisible(false);
    const show = () => setThemeBackdropVisible(true);
    if (navigation.isFocused?.()) hide();
    const offFocus = navigation.addListener("focus", hide);
    const offBlur = navigation.addListener("blur", show);
    return () => { offFocus(); offBlur(); show(); };
  }, [navigation]);
  const [page, setPage] = useState(initialPage ?? (isFromFeed ? 0 : 1));
  const viewerRestore = useRef({ initialIndex: activeIndex, initialItems: items, initialPage: page, feedParams });
  viewerRestore.current = { initialIndex: activeIndex, initialItems: items, initialPage: page, feedParams };
  const captureViewerState = useCallback(() => viewerRestore.current, []);

  // Lives among the shorts, as on web: on the main Shorts feed only (not a
  // profile, a search or Following), open and safe streams, one slide in six.
  // Placed once, after the short the viewer opened on, so nothing under the
  // viewer moves; later pages are shorts only.
  const liveSlidesAllowed = (!home || home.postType === "all") && !feedParams.minter && !feedParams.profileFeed && !feedParams.search && !feedParams.followingOnly && !feedParams.brainrot && !feedParams.playlist
    && !initialItems.some((it: any) => isLiveSlide(it));
  const { data: liveRows } = useQuery({
    queryKey: ["dehub-live-streams", 200, "recent"],
    queryFn: () => getLiveVideos({ unit: 200, sortMode: "recent" }),
    enabled: liveSlidesAllowed,
    staleTime: 60_000,
    retry: false,
  });
  const liveCandidates = useMemo(() => {
    const rows: any[] = Array.isArray(liveRows) ? liveRows : Array.isArray((liveRows as any)?.result) ? (liveRows as any).result : [];
    return rows.filter(isVerticalFeedLive).slice(0, LIVE_SLIDE_MAX + 2);
  }, [liveRows]);
  // Streams whose creator turned the vertical view off stay out of Shorts.
  const verticalOff = useVerticalOptOuts(liveCandidates.map((row) => String(row._id || row.streamId)), liveSlidesAllowed);
  const liveSlidesPlaced = useRef(false);
  useEffect(() => {
    if (!liveSlidesAllowed || liveSlidesPlaced.current || !liveRows || !verticalOff) return;
    const slides = liveCandidates.filter((row) => !verticalOff.includes(String(row._id || row.streamId))).slice(0, LIVE_SLIDE_MAX).map(toLiveSlide);
    if (!slides.length) { liveSlidesPlaced.current = true; return; }
    if (items.length < activeIndex + LIVE_SLIDE_EVERY + 1) return;
    liveSlidesPlaced.current = true;
    setItems((prev) => interleaveLive(prev, slides, activeIndex) as UnifiedFeedItem[]);
  }, [liveSlidesAllowed, liveRows, liveCandidates, verticalOff, items.length, activeIndex]);
  const endReachedRef = useRef(false);
  // A profile tab's list starts with the posts before the tapped one; skip
  // those until it turns up.
  const profilePastRef = useRef(false);
  const loadFailedAt = useRef(0);
  const [loadRetry, setLoadRetry] = useState(0);
  const fetchingRef = useRef(false);
  const shuffleSeedRef = useRef<string | undefined>(feedParams.shuffleSeed);
  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = useUprightWindow();
  const [containerHeight, setContainerHeight] = useState(SCREEN_HEIGHT);
  const miniReveal = useSharedValue(0);
  // A drag down on the first short pulls the whole viewer off the bottom.
  const dismissY = useSharedValue(0);
  const [holdActive, setHoldActive] = useState(false);
  const [toolsVisible, setToolsVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const revealTools = useCallback(() => setToolsVisible(true), []);
  useEffect(() => { setToolsVisible(false); }, [activeIndex]);
  // Opened from a card in the feed: the clip grows out of that card's picture,
  // with the page it lies on still showing around it, instead of a black page
  // sliding up with the cover on it.
  const [openFrom] = useState<OpenFrom | null>(() => (!home && isOpenFrom(route.params?.from) ? route.params.from : null));
  const [openDone, setOpenDone] = useState(!openFrom);
  const [openRevealed, setOpenRevealed] = useState(!openFrom);
  const openDoneRef = useRef(openDone);
  openDoneRef.current = openDone;
  const openStarted = useRef(false);
  const openBlend = useSharedValue(false);
  const pageRef = useRef<View>(null);
  const grow = useSharedValue(openFrom ? -1 : 1);
  const openBox = useSharedValue<OpenFrom>(openFrom ?? { x: 0, y: 0, width: 1, height: 1, aspect: 1, fit: "cover", radius: 0, showing: false });
  const finishOpening = useCallback(() => {
    releaseOpeningVideo();
    setOpenDone(true);
    // Closing keeps the usual way out.
    navigation.setParams({ from: undefined });
  }, [navigation]);
  const startOpening = useCallback((onCover = false) => {
    if (!openFrom || openStarted.current || !pageRef.current) return;
    openStarted.current = true;
    setOpenRevealed(true);
    pageRef.current.measureInWindow((x, y) => {
      openBox.value = { ...openFrom, x: openFrom.x - (x || 0), y: openFrom.y - (y || 0) };
      openBlend.value = onCover;
      grow.value = 0;
      grow.value = withTiming(1, { duration: OPEN_MS, easing: ReEasing.bezier(0.2, 0, 0, 1) }, () => runOnJS(finishOpening)());
    });
  }, [openFrom, openBox, openBlend, grow, finishOpening]);
  useEffect(() => {
    if (!openFrom) return;
    const wait = openFrom.showing ? OPEN_WAIT_MS : openFrom.picture ? OPEN_TILE_WAIT_MS : OPEN_COVER_WAIT_MS;
    const timer = setTimeout(() => startOpening(openFrom.showing), wait);
    return () => { clearTimeout(timer); releaseOpeningVideo(); };
  }, [openFrom, startOpening]);
  const opening = useMemo<Opening | undefined>(() => openFrom
    ? { from: openFrom, box: openBox, blend: openBlend, grow, revealed: openRevealed, done: openDone, start: () => startOpening(!!openFrom.picture) } : undefined,
  [openFrom, openBox, openBlend, grow, openRevealed, openDone, startOpening]);
  const viewerBackdrop = useAnimatedStyle(() => ({
    opacity: Math.max(0, grow.value) * (1 - Math.max(miniReveal.value, 0.7 * Math.min(1, dismissY.value / Math.max(1, SCREEN_HEIGHT)))),
  }), [SCREEN_HEIGHT]);
  // The edge back (see makeEdgeBack in ShortItem). This screen draws its own,
  // so the screen-wide release-to-go-back one stands down.
  useOwnEdgeSwipe(EDGE_BACK_ENABLED);
  const backDrag = useSharedValue(0);
  const backLeaving = useSharedValue(false);
  const backPageStyle = useAnimatedStyle(() => {
    const down = Math.min(1, dismissY.value / Math.max(1, SCREEN_HEIGHT));
    return {
      transform: [{ translateX: backDrag.value }, { translateY: dismissY.value }, { scale: 1 - down * 0.08 }],
      borderRadius: Math.min(28, down * 160),
      overflow: 'hidden',
    };
  }, [SCREEN_HEIGHT]);
  // The viewer is a transparent modal, so the screen it was opened from is
  // already underneath. It shows through dimmed and brightens as the page
  // leaves, as under the iOS pop.
  const backScrimStyle = useAnimatedStyle(() => ({
    opacity: backDrag.value > 0 ? 0.3 * (1 - swipeBackProgress(backDrag.value, SCREEN_WIDTH)) : 0,
  }));
  const { bottom: buttonsInset } = useSafeAreaInsets();
  const underButtonsStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, grow.value) * (1 - Math.max(miniReveal.value, 0.7 * Math.min(1, dismissY.value / Math.max(1, SCREEN_HEIGHT)))),
    transform: [{ translateX: backDrag.value }],
  }), [SCREEN_HEIGHT]);
  // The bottom bar leaves with the page: aside on a back swipe, down on a drag
  // to close, and out of sight while the video shrinks into the mini player.
  const barStyle = useAnimatedStyle(() => ({
    opacity: 1 - miniReveal.value,
    transform: [{ translateX: backDrag.value }, { translateY: dismissY.value }],
  }));
  const backReturnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (backReturnTimer.current) clearTimeout(backReturnTimer.current); }, []);
  const onSwipeBackSettled = useCallback(() => {
    if (home) return;
    if (backReturnTimer.current) return;
    if (navigation.isFocused() && navigation.canGoBack()) navigation.goBack();
    // A refused removal (an OS picture-in-picture window holds the route) must
    // not leave the page parked off screen.
    backReturnTimer.current = setTimeout(() => {
      backReturnTimer.current = null;
      if (!navigation.isFocused()) return;
      backLeaving.value = false;
      backDrag.value = withSpring(0, SWIPE_BACK_SPRING);
    }, 700);
  }, [home, navigation, backDrag, backLeaving]);
  const [hasMeasuredViewport, setHasMeasuredViewport] = useState(false);
  // The tapped picture stays under the pager until the short has had time to
  // put up its own poster or first frame.
  const [openCover, setOpenCover] = useState(!openFrom);
  const { matureWarning, shortsWhole } = useAppPrefs();
  // The shape the short itself will take, so it doesn't jump when it arrives.
  const coverAspect = shownAspect(initialItems[initialIndex]);
  const [opensOnPhoto] = useState(() => {
    const first = initialItems[initialIndex];
    const photo = first && !reelStillOf(first) ? shortsPhotoMedia(first, true) : undefined;
    return !!photo && !photo.audioPost;
  });
  const coverFills = !!coverAspect && coverAspect < WIDE_CLIP_ASPECT && !shortsWhole && theme !== 'scroller';
  useEffect(() => {
    const timer = setTimeout(() => setOpenCover(false), 2500);
    return () => clearTimeout(timer);
  }, []);
  const [viewportHeight, setViewportHeight] = useState(SCREEN_HEIGHT);
  const [noMoreShorts, setNoMoreShorts] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // True until the first page resolves when the viewer opened without items.
  const [initialLoading, setInitialLoading] = useState(initialItems.length === 0);

  // Opened by swiping up out of a fullscreen video: the feed is the brainrot
  // mix (libs/brainrotFeed) rather than one sorted list. Created once, so the
  // clips it has already dealt never move.
  const { isSignedIn } = useAuthState();
  const brainrotRef = useRef<ReturnType<typeof createBrainrotSource<UnifiedFeedItem>> | null>(null);
  if (feedParams.brainrot && !brainrotRef.current) {
    // Joins the lists a video card already started loading (warmShortsFeed),
    // so the next clips are usually here before the first swipe.
    brainrotRef.current = createBrainrotSource<UnifiedFeedItem>({
      seed: Date.now() % 2147483647,
      fromId: feedParams.fromId,
      ...shortsFeedFetchers(isSignedIn),
    });
  }

  // Viewer-level playback chrome — mute and speed persist across shorts, as on
  // web, rather than resetting with every slide.
  const isMuted = useMediaMuted();
  // The phone's volume keys move everything at once. Holding the speaker and
  // dragging sets this short's own level, and it is remembered the same way
  // the playback rate is. Same gesture as the feed player.
  const [volume, setVolume] = useState(() => getVolume());
  const [volumeAdjusting, setVolumeAdjusting] = useState(false);
  const volumeRef = useRef(volume);

  const applyVolume = useCallback((next: number) => {
    const level = Math.max(0, Math.min(1, next));
    volumeRef.current = level;
    setVolume(level);
    persistVolume(level);
    setMutedState(level === 0);
  }, []);

  const volumePanResponder = useFeedVolumeResponder({
    onHoldStart: () => {
      setVolumeAdjusting(true);
      return isMuted ? 0 : volumeRef.current;
    },
    onVolume: applyVolume,
    onTap: () => setMutedState(!getCachedMuted()),
    onEnd: () => setVolumeAdjusting(false),
  });
  const toggleSound = useCallback(() => {
    if (volumeRef.current === 0) applyVolume(0.8);
    else setMutedState(!getCachedMuted());
  }, [applyVolume]);
  const [playbackRate, setPlaybackRate] = useState<number>(() => getPlaybackRateFor(initialItems[initialIndex]?.minter || initialItems[initialIndex]?.minterUser?.address));
  const [standaloneOptions, setStandaloneOptions] = useState(false);
  const showOptionsMenu = home ? !!panel : standaloneOptions;
  const scrollerActions = useRef<ScrollerActions>(null);
  // Scroller keeps the app's bottom bar under a Short wherever it was opened.
  const overBar = !home && theme === "scroller";
  const openOptions = useCallback(() => {
    if (home) {
      blockQuickActions();
      home.setPanel("post");
    } else setStandaloneOptions(true);
  }, [home]);
  const closeOptions = useCallback(() => {
    if (home) home.setPanel(null);
    else setStandaloneOptions(false);
  }, [home]);
  useEffect(() => {
    if (!home) return;
    const held = home.postOptions;
    held.current = openOptions;
    return () => { if (held.current === openOptions) held.current = null; };
  }, [home, openOptions]);
  const restartHome = useCallback(() => {
    home?.refresh(itemsRef.current.slice(0, 10).filter(i => !isLiveSlide(i)).map(i => String(i.tokenId ?? i.id)));
  }, [home]);
  useEffect(() => {
    if (!home) return;
    const held = home.reload;
    held.current = restartHome;
    return () => { if (held.current === restartHome) held.current = null; };
  }, [home, restartHome]);
  const [showBoost, setShowBoost] = useState(false);
  // Clearing a short's chrome — by the
  // swipe-down — is reported up so the top bar goes with it.
  const [chromeVisible, setChromeVisible] = useState(true);
  useEffect(() => { if (!chromeVisible) setToolsVisible(false); }, [chromeVisible]);
  const [chromeLive, setChromeLive] = useState(true);
  const [chromeRevealTick, setChromeRevealTick] = useState(0);
  const revealChrome = useCallback(() => setChromeRevealTick((n) => n + 1), []);
  const [fullscreenTick, setFullscreenTick] = useState(0);
  // For the loop switch in the options menu.
  const isLoopingNow = useMediaLooping();
  const [activeWide, setActiveWide] = useState(false);
  const [activeWatch, setActiveWatch] = useState(false);
  const handleWideChange = useCallback((wide: boolean, watch: boolean) => {
    setActiveWide(wide);
    setActiveWatch(watch);
  }, []);
  const [commentsVisible, setCommentsVisible] = useState(false);
  const topChromeOpacity = useRef(new Animated.Value(openRevealed ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(topChromeOpacity, {
      toValue: chromeVisible && openRevealed ? 1 : 0,
      duration: 250,
      delay: openFrom && !openDoneRef.current ? OPEN_CHROME_DELAY_MS : 0,
      useNativeDriver: true,
    }).start();
  }, [chromeVisible, openRevealed, openFrom, topChromeOpacity]);

  // Follow / visibility overrides keyed by creator address and token, so an
  // action taken in the options menu sticks while the viewer stays open.
  const [followOverrides, setFollowOverrides] = useState<Record<string, boolean>>({});
  const [hiddenOverrides, setHiddenOverrides] = useState<Record<string, boolean>>({});

  const activeItem = items[activeIndex];
  const activeTokenId = activeItem?.tokenId ?? activeItem?.id;
  // Post Info, same page the feed card's Info button opens. Profile grids
  // open posts here, so without it there was no way in from a profile.
  const handleInfoPress = useCallback(() => {
    if (activeTokenId == null || !activeItem) return;
    seedPostDetail(activeTokenId, activeItem);
    warmRequest(`info:${activeTokenId}`, () => getNFT(activeTokenId));
    navigation.navigate(ScreenNames.PostInfo, { tokenId: String(activeTokenId) });
  }, [navigation, activeTokenId, activeItem]);
  const activeEngagement = useEngagement(activeItem);
  const activeMinter = activeItem?.minter || activeItem?.minterUser?.address || "";
  const activeUsername = activeItem?.minterUser?.username || activeItem?.minterUsername || "";
  const activeDisplayName =
    activeItem?.minterUser?.displayName ||
    activeItem?.minterDisplayName ||
    activeUsername ||
    "";
  const userAddress = user?.address || user?.walletAddress || "";
  const isOwnerOfActive = !!(
    (activeItem as any)?.isOwner ||
    (userAddress && activeMinter && userAddress.toLowerCase() === activeMinter.toLowerCase())
  );
  // Boost, as on the feed card: the owner boosts their own post, and anyone
  // holding Deep Current can gift one to somebody else's.
  const { data: superpowerStatus } = useSuperpowers();
  const canGiftBoost = !!superpowerStatus?.powers.some(
    p => p.key === 'deep_current' && p.unlocked && p.available,
  );
  const canBoostActive = TOKEN_SPENDING_ENABLED && isSignedIn && activeTokenId != null && !!activeItem && !isLiveSlide(activeItem);
  const activeIsFollowing =
    followOverrides[activeMinter.toLowerCase()] ?? !!(activeItem as any)?.isFollowing;
  const activeIsHidden =
    hiddenOverrides[String(activeTokenId)] ?? !!(activeItem as any)?.isHidden;

  const handleContainerLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h <= 0) return;
    // Full screen turns the whole window sideways while this screen waits
    // underneath it. Its pages keep their upright size, so the pager is on
    // the same short when the viewer comes back.
    if (e.nativeEvent.layout.width > h) return;
    setHasMeasuredViewport(true);
    setViewportHeight(h);
    // Pager offsets hold still while someone types under a short.
    if (!commentsVisible) setContainerHeight(h);
  }, [commentsVisible]);

  /**
   * Fill in a caller that handed us only a tokenId.
   *
   * NotificationScreen navigates here with `[{ tokenId, postType: 'short' }]`
   * and nothing else (NotificationScreen.tsx:744-753). The video still plays,
   * because its URL is derived from the tokenId alone — but the avatar, the
   * creator name, the title, the description and every count come from the
   * payload, so that short renders as a playing video with no author and no
   * text at all. `loadMore` only ever appends, so nothing else ever fixes it:
   * swipe once and the fetched shorts are complete, which is why it looks
   * intermittent.
   *
   * Hydrating here rather than in the caller covers every future thin caller
   * too. The existing fields win over the fetched ones so anything the caller
   * did know stays authoritative.
   */
  useEffect(() => {
    const seed = items[0];
    if (!seed || items.length !== 1) return;
    if (seed.minterUser || seed.minterAvatarUrl || seed.name) return;
    const id = seed.tokenId ?? seed.id;
    if (id == null) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await getNFT(id);
        const payload = (res?.result || res) as any;
        if (cancelled || !payload || typeof payload !== "object") return;
        setItems((prev) =>
          prev.map((it, i) =>
            i === 0
              ? {
                  ...payload,
                  // `/nft_info/:id` answers `mintername`, not `minterUsername`
                  // — without this the username fallback rung is dead on a
                  // hydrated item.
                  minterUsername: payload.minterUsername || payload.mintername,
                  ...it,
                }
              : it,
          ),
        );
      } catch {
        // The video still plays; leaving the husk beats blanking the screen.
      }
    })();
    return () => {
      cancelled = true;
    };
    // Once, on mount — a later append must not retrigger it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onwardPage = useRef<number | null>(null);
  const loadMore = useCallback(async () => {
    if (endReachedRef.current || fetchingRef.current) return;
    // Play all on a playlist: exactly the videos it was handed, nothing after.
    if (feedParams.playlist) {
      endReachedRef.current = true;
      setNoMoreShorts(true);
      return;
    }
    fetchingRef.current = true;
    setLoadFailed(false);
    // The list it was opened on has run out: a shorter one (Random, a topic, a
    // search, someone's videos) carries on into the newest Shorts.
    const listEnded = () => {
      if (onwardPage.current === null && shortsGoOn(feedParams, !!home)) {
        onwardPage.current = 0;
        setLoadRetry((n) => n + 1);
        return;
      }
      endReachedRef.current = true;
      setNoMoreShorts(true);
    };
    try {
      if (onwardPage.current !== null) {
        const res = await getShortsFeed({ page: onwardPage.current + 1, limit: 20, sortBy: "createdAt" });
        onwardPage.current += 1;
        const known = new Set(itemsRef.current.map((i) => String(i.tokenId ?? i.id)));
        const unique = res.result.filter((i) => !known.has(String(i.tokenId ?? i.id)));
        if (unique.length) {
          itemsRef.current = [...itemsRef.current, ...unique];
          setItems((prev) => [...prev, ...unique]);
        }
        if (!res.pagination?.hasMore) listEnded();
        else if (!unique.length) setLoadRetry((n) => n + 1);
        return;
      }
      if (brainrotRef.current) {
        const { items: next, done } = await brainrotRef.current.next();
        if (done) {
          listEnded();
        }
        setItems((prev) => {
          const existingIds = new Set(prev.map((i) => String(i.tokenId ?? i.id)));
          const unique = next.filter((i) => !existingIds.has(String(i.tokenId ?? i.id)));
          return unique.length ? [...prev, ...unique] : prev;
        });
        return;
      }
      // Opened from a profile tab: that tab's videos, in its order, after the
      // one tapped.
      if (feedParams.profileFeed) {
        let nextPage = page;
        for (let attempt = 0; attempt < 4; attempt++) {
          nextPage += 1;
          const res = await getUnifiedFeed(profileFeedParams(feedParams.profileFeed, nextPage, 20));
          let batch: UnifiedFeedItem[] = res.result || [];
          if (!profilePastRef.current) {
            const at = batch.findIndex((i) => String(i.tokenId ?? i.id) === String(feedParams.fromId));
            if (at >= 0) profilePastRef.current = true;
            batch = at >= 0 ? batch.slice(at + 1) : [];
          }
          const known = new Set(itemsRef.current.map((i) => String(i.tokenId ?? i.id)));
          // The reel takes every kind of post; the Shorts continuation only videos.
          // Older videos carry no postType at all, so a video file counts too.
          const unique = batch.filter((i) => (feedParams.reel ? isReelSlide(i as any) : isReelVideo(i as any) && i.postType !== "short" && i.contentRating !== "mature" && canOpenPostVideoViewer(i as any)) && !known.has(String(i.tokenId ?? i.id)));
          if (unique.length) {
            itemsRef.current = [...itemsRef.current, ...unique];
            setItems((prev) => {
              const existingIds = new Set(prev.map((i) => String(i.tokenId ?? i.id)));
              const fresh = unique.filter((i) => !existingIds.has(String(i.tokenId ?? i.id)));
              return fresh.length ? [...prev, ...fresh] : prev;
            });
          }
          // Out of pages, or the tapped video never turned up in the first few.
          if (!res.pagination?.hasMore || (!profilePastRef.current && nextPage >= 5)) {
            listEnded();
            break;
          }
          if (unique.length) break;
        }
        setPage(nextPage);
        return;
      }
      // A page can bring nothing new (everything on it is already playing,
      // e.g. the Home row's shorts sit at the top of the same ranking). The
      // list's content then never changes, onEndReached never fires again and
      // the viewer just stopped. Keep paging until something new arrives.
      let nextPage = page;
      for (let attempt = 0; attempt < 4; attempt++) {
        nextPage += 1;
        // Opened from the Shorts search: keep paging through the matches.
        const res: { result: UnifiedFeedItem[]; pagination?: { hasMore?: boolean }; shuffleSeed?: string } = home
          ? await getUnifiedFeed({
              sortBy: home.following ? "createdAt" : "score", followingOnly: home.following || undefined,
              postType: home.postType, status: "all", page: nextPage, limit: 20,
            })
          : feedParams.search
          ? await getUnifiedFeed({ ...feedParams, page: nextPage, limit: 20 })
          : await getShortsFeed({
            page: nextPage,
            limit: 20,
            sortBy: feedParams.sortBy || "createdAt" as const,
            shuffleSeed: shuffleSeedRef.current,
            category: feedParams.category,
            minter: feedParams.minter,
            followingOnly: feedParams.followingOnly,
          });
        const newItems = home ? (res.result || []).filter(row =>
          isReelSlide(row as any) && !isAuthorBlocked(row.minterUser?.address || row.minter || row.owner)
            && !home.skipIds.has(String(row.tokenId ?? row.id))
        ) : res.result || [];

        if (res.shuffleSeed && !shuffleSeedRef.current) {
          shuffleSeedRef.current = res.shuffleSeed;
        }

        const known = new Set(itemsRef.current.map((i) => String(i.tokenId ?? i.id)));
        // Deduplicate by tokenId/id to avoid showing the same short twice
        const unique = newItems.filter((i) => !known.has(String(i.tokenId ?? i.id)));
        if (unique.length) {
          itemsRef.current = [...itemsRef.current, ...unique];
          setItems((prev) => {
            const existingIds = new Set(prev.map((i) => String(i.tokenId ?? i.id)));
            const fresh = unique.filter((i) => !existingIds.has(String(i.tokenId ?? i.id)));
            return fresh.length ? [...prev, ...fresh] : prev;
          });
        }
        if (!res.pagination?.hasMore) {
          listEnded();
          break;
        }
        if (unique.length && (!home || home.following || unique.some(publicPost))) break;
      }
      setPage(nextPage);
    } catch (_err) {
      // A failed page used to be silent and final: nothing changed, so the
      // list never asked again. Try again shortly.
      loadFailedAt.current = Date.now();
      setLoadFailed(true);
      setLoadRetry((n) => n + 1);
    } finally {
      fetchingRef.current = false;
      setInitialLoading(false);
    }
  }, [page, feedParams, home, publicPost]);

  // Ask by position too, not only from onEndReached: that fires once per
  // content size, so a failed or empty page left the viewer stuck at the end.
  useEffect(() => {
    if (!openDone || endReachedRef.current || items.length === 0 || activeIndex < items.length - 4) return;
    const wait = loadFailedAt.current ? Math.max(0, 3000 - (Date.now() - loadFailedAt.current)) : 0;
    const timer = setTimeout(() => { loadMore(); }, wait);
    return () => clearTimeout(timer);
  }, [openDone, activeIndex, items.length, loadMore, page, loadRetry]);

  // The brainrot feed opens empty: start dealing at once rather than waiting
  // for the list to measure itself and ask. Any other viewer opened with
  // nothing does the same: an empty list never reaches its end, so it never
  // asked, and the viewer sat on its loading wheel.
  useEffect(() => {
    if (brainrotRef.current || initialItems.length === 0) loadMore();
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);
  // Android Back closes the viewer. Left to the navigator, a press it could
  // not act on fell through to the system and closed the whole app (reported
  // on a locked clip opened from a profile).
  const handleHardwareBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate(ScreenNames.Root as never);
  }, [navigation]);
  useBackPress(handleHardwareBack, !home);

  // The speed shown is the creator's own: swiping onto someone else picks up
  // theirs, and a tap here is remembered for them, the same as the full
  // player. Before, a tap only lasted until the viewer closed, so a creator
  // pinned at 2x elsewhere came back at 2x every time.
  useEffect(() => {
    if (activeMinter) setPlaybackRate(getPlaybackRateFor(activeMinter));
  }, [activeMinter]);

  const handleCycleSpeed = useCallback(() => {
    const next = nextPlaybackRate(PLAYBACK_RATES, playbackRate);
    setPlaybackRate(next);
    persistPlaybackRate(next, activeMinter || null);
  }, [playbackRate, activeMinter]);

  const savingPosts = useRef(new Set<string>());
  const handleToggleSave = useCallback(() => {
    if (activeTokenId == null) return;
    requireAuth(() => {
      const generation = engagementGeneration();
      const requestKey = generation + ':' + userAddress + ':' + activeTokenId;
      if (savingPosts.current.has(requestKey)) return;
      savingPosts.current.add(requestKey);
      const key = engagementKeyOf(activeItem);
      const wasSaved = activeEngagement.isSaved;
      applyEngagement(key, { isSaved: !wasSaved });
      const rollback = () => {
        if (generation !== engagementGeneration()) return;
        revertEngagement(key, { isSaved: wasSaved });
        toastError(t("feedCard.saveFailed"));
      };
      savePost(Number(activeTokenId), !wasSaved)
        .then((res) => {
          if (generation !== engagementGeneration()) return;
          if (isFailedResponse(res)) {
            rollback();
            return;
          }
          toastSuccess(wasSaved ? t("copy.d92d932c8687", { defaultValue: "Removed from saved" }) : t("copy.b5c120b316c2", { defaultValue: "Saved" }));
        })
        .catch(rollback)
        .finally(() => savingPosts.current.delete(requestKey));
    });
  }, [activeItem, activeTokenId, activeEngagement.isSaved, userAddress, requireAuth, t]);

  const handleFollowChange = useCallback((following: boolean) => {
    if (!activeMinter) return;
    setFollowOverrides((prev) => ({ ...prev, [activeMinter.toLowerCase()]: following }));
  }, [activeMinter]);

  const handleVisibilityChange = useCallback((hidden: boolean) => {
    setHiddenOverrides((prev) => ({ ...prev, [String(activeTokenId)]: hidden }));
  }, [activeTokenId]);

  const handleEditSuccess = useCallback((data: { name?: string; description?: string; category?: string[] }) => {
    setItems((prev) => prev.map((it) => (
      (it.tokenId ?? it.id) === activeTokenId
        ? {
            ...it,
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.category !== undefined ? { category: data.category } : {}),
          }
        : it
    )));
  }, [activeTokenId]);

  const handleDeleteSuccess = useCallback(() => {
    closeOptions();
    setItems((prev) => {
      const next = prev.filter((it) => (it.tokenId ?? it.id) !== activeTokenId);
      if (!home && next.length === 0) navigation.goBack();
      return next;
    });
  }, [activeTokenId, navigation, home, closeOptions]);

  // Blocking someone — from the options menu or from their profile — takes
  // every short of theirs out of the pager at once, the way a delete does.
  const blockedVersion = useBlockedAuthorsVersion();
  useEffect(() => {
    if (!blockedVersion) return;
    const prev = itemsRef.current;
    const next = prev.filter((it) => isLiveSlide(it) || !isAuthorBlocked(it.minterUser?.address || it.minter || it.owner));
    if (next.length === prev.length) return;
    closeOptions();
    if (!home && next.length === 0) { navigation.goBack(); return; }
    setItems(next);
  }, [blockedVersion, navigation, home, closeOptions]);

  // A mute does the same on the feeds, but not on the creator's own shorts or
  // a list the viewer asked for: a mute never hides those.
  const mutedVersion = useMutedAuthorsVersion();
  const muteApplies = !feedParams.minter && !feedParams.profileFeed && !feedParams.search && !feedParams.playlist;
  const muteSeen = useRef(mutedVersion);
  useEffect(() => {
    if (muteSeen.current === mutedVersion) return;
    muteSeen.current = mutedVersion;
    if (!muteApplies) return;
    const prev = itemsRef.current;
    const next = prev.filter((it) => isLiveSlide(it) || !isPostAuthorMuted(it));
    if (next.length === prev.length) return;
    closeOptions();
    if (!home && next.length === 0) { navigation.goBack(); return; }
    setItems(next);
  }, [mutedVersion, muteApplies, navigation, home, closeOptions]);

  // Android keeps the incoming frame paused. iOS can preview it silently.
  // Only the committed page takes audio focus.
  const peekHandles = useRef(new Map<string, ShortPeek>()).current;
  const registerPeek = useCallback((key: string, handle: ShortPeek | null) => {
    if (handle) peekHandles.set(key, handle);
    else peekHandles.delete(key);
  }, [peekHandles]);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const pagerPhase = useRef<"idle" | "drag" | "momentum">("idle");
  const peekRef = useRef<{ index: number; key: string } | null>(null);
  const settleCheckRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const peekKeyAt = useCallback((index: number) => {
    const item = itemsRef.current[index];
    return item && !isLiveSlide(item) ? peekKeyOf(item) : null;
  }, []);
  const stopPeek = useCallback(() => {
    const peek = peekRef.current;
    peekRef.current = null;
    if (!peek) return;
    const active = activeIndexRef.current;
    peekHandles.get(peek.key)?.stop(peek.index > active);
  }, [peekHandles]);
  const updatePeek = useCallback((offset: number) => {
    const height = containerHeight;
    if (!(height > 0) || pagerPhase.current === "idle") return;
    const active = activeIndexRef.current;
    const delta = offset - active * height;
    const threshold = Platform.OS === "ios" ? height * 0.15 : PEEK_START_PT;
    const dir = delta > threshold ? 1 : delta < -threshold ? -1 : 0;
    if (!dir) { stopPeek(); return; }
    const index = active + dir;
    const key = peekKeyAt(index);
    if (peekRef.current && (peekRef.current.index !== index || peekRef.current.key !== key)) stopPeek();
    if (!key) return;
    if (!peekRef.current) peekRef.current = { index, key };
    peekHandles.get(key)?.start();
  }, [containerHeight, peekHandles, peekKeyAt, stopPeek]);
  const commitPage = useCallback((index: number) => {
    pagerPhase.current = "idle";
    // Landing on the peeking short: it becomes active and simply keeps going.
    if (peekRef.current?.index === index) peekRef.current = null;
    else stopPeek();
    setActiveIndex(index);
    // Once the landing has rendered, put the sound right: the short on screen
    // follows the viewer's mute setting, the ones beside it are quiet.
    clearTimeout(settleCheckRef.current);
    settleCheckRef.current = setTimeout(() => {
      if (pagerPhase.current !== "idle") return;
      const onScreen = peekKeyAt(activeIndexRef.current);
      peekHandles.forEach((handle, key) => handle.settled(key === onScreen));
    }, 450);
  }, [stopPeek, peekHandles, peekKeyAt]);
  useEffect(() => () => clearTimeout(settleCheckRef.current), []);
  useEffect(() => stopPeek, [stopPeek]);

  const { begin: beginPaging, momentum: momentumPaging, endDrag: endPagingDrag, settle: settlePaging, settleNative, candidate: pagerCandidate, observe: observePaging, hasPaged } = useSettledPagerIndex(commitPage, containerHeight, items.length, updatePeek);
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems.length > 0 && viewableItems[0].index != null) {
      pagerCandidate(viewableItems[0].index);
    }
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60, minimumViewTime: 120 }).current;

  const listRef = useRef<FlatList>(null);
  const pagerOffsetRef = useRef(0);
  /**
   * The pager, as something a gesture relation can actually name.
   *
   * A relation resolves through `.handlerTag`, which only gesture-handler's
   * own objects and its wrapped components carry — a bare FlatList ref
   * resolves to -1 and is dropped without a warning. Wrapping the list in a
   * Native gesture gives each short's swipe-down a real handler to block, so
   * the pager waits for that gesture to fail instead of racing it. Same shape
   * as useHorizontalScrollGuard in context/PagerGestureContext.tsx, from the
   * other side of the relation.
   */
  // Posts leaving the list must not slide another one under the viewer.
  const anchoredItems = useRef(items);
  React.useLayoutEffect(() => {
    const before = anchoredItems.current;
    anchoredItems.current = items;
    if (before === items || !before.length || !items.length) return;
    const index = activeIndexRef.current;
    const next = pagerAnchor(before, items, index, peekKeyOf);
    if (next === index) return;
    activeIndexRef.current = next;
    setActiveIndex(next);
    const offset = next * containerHeight;
    pagerOffsetRef.current = offset;
    listRef.current?.scrollToOffset({ offset, animated: false });
  }, [items, containerHeight]);
  const resnapRef = useRef<() => void>(() => {});
  const pagerTouchedRef = useRef(false);
  const pagerGesture = useMemo(() => Gesture.Native()
    .runOnJS(true)
    .onBegin(() => { pagerTouchedRef.current = true; })
    // Also runs when another gesture (a hold, a swipe-back) takes the touch
    // over mid-swipe: exactly the case that leaves the pager between shorts.
    .onFinalize(() => { pagerTouchedRef.current = false; resnapRef.current(); }), []);

  const renderFooter = useCallback(() => {
    if (!noMoreShorts || items.length === 0) return null;
    return (
      <View
        style={{
          width: SCREEN_WIDTH,
          height: containerHeight * 0.4,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="Film" size={48} color="rgba(255,255,255,0.3)" />
        <Text className="text-white/50 text-sm mt-3 font-medium">
          {t("player.allCaughtUp")}
        </Text>
      </View>
    );
  }, [home, noMoreShorts, items.length, containerHeight, t]);

  const renderEmpty = useCallback(() => {
    if (initialLoading) return null;
    // Empty or filtered pages can fill the four-page batch without
    // exhausting the source. An empty pager has no swipe to ask again.
    if (!loadFailed && !noMoreShorts && !feedParams.playlist) {
      return (
        <View style={{ width: SCREEN_WIDTH, height: containerHeight, alignItems: "center", justifyContent: "center" }}>
          {home && <Pressable style={StyleSheet.absoluteFill} accessible={false}
            onLongPress={home.openMenu} delayLongPress={400} />}
          <Pressable
            accessibilityRole="button"
            className="rounded-[10px] bg-white/15 px-5 py-3"
            onPress={() => {
              if (fetchingRef.current || endReachedRef.current) return;
              setInitialLoading(true);
              void loadMore();
            }}
          >
            <Text className="text-white font-medium">{t("common.loadMore")}</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View
        style={{
          width: SCREEN_WIDTH,
          height: containerHeight,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {home && <Pressable style={StyleSheet.absoluteFill} accessible={false}
          onLongPress={home.openMenu} delayLongPress={400} />}
        {loadFailed ? (
          <KeepDarkScope><LoadErrorState compact onRetry={() => { setInitialLoading(true); void loadMore(); }} /></KeepDarkScope>
        ) : (
          <>
            <Icon name="Film" size={48} color="rgba(255,255,255,0.3)" />
            <Text className="text-white/50 text-sm mt-3 font-medium">
              {t("player.allCaughtUp")}
            </Text>
            {home && <Text className="text-white/60 text-xs mt-1">
              {t(home.following ? "feed.followingEmpty" : "feed.noPostsYet")}
            </Text>}
          </>
        )}
      </View>
    );
  }, [home, initialLoading, loadFailed, noMoreShorts, feedParams.playlist, loadMore, SCREEN_WIDTH, containerHeight, t]);

  const footerReturnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelFooterReturn = useCallback(() => {
    if (footerReturnTimer.current) clearTimeout(footerReturnTimer.current);
    footerReturnTimer.current = null;
  }, []);
  useEffect(() => cancelFooterReturn, [cancelFooterReturn]);

  const handleScrollEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = e.nativeEvent.contentOffset.y;
    if (!settleNative(offsetY)) return;
    cancelFooterReturn();
    if (!noMoreShorts || !listRef.current || items.length === 0) return;
    // Only snap back if user scrolled past the last real item (into footer)
    const lastItemEnd = items.length * containerHeight;
    if (offsetY < lastItemEnd) return;

    const lastIndex = items.length - 1;
    footerReturnTimer.current = setTimeout(() => {
      footerReturnTimer.current = null;
      listRef.current?.scrollToOffset({
        offset: lastIndex * containerHeight,
        animated: true,
      });
    }, 1500);
  }, [noMoreShorts, items.length, containerHeight, settleNative, cancelFooterReturn]);

  /**
   * Put the pager back on a whole short once it has come to rest between two.
   *
   * Android only snaps a paging list on a clean finger-up. A swipe that
   * another gesture took over (holding for 2x, the swipe-back, the dismiss
   * drag), or that froze when the hold turned scrolling off, gets a cancel
   * instead, and the list stays wherever the finger was: half of one short,
   * half of the next, with no momentum or end event to commit either.
   */
  const openingResnapHeight = useRef(0);
  const resnapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commentsVisibleRef = useRef(commentsVisible);
  commentsVisibleRef.current = commentsVisible;

  React.useLayoutEffect(() => {
    pagerPhase.current = "idle";
    stopPeek();
    cancelFooterReturn();
    if (resnapTimer.current) clearTimeout(resnapTimer.current);
    openingResnapHeight.current = 0;
    // On iPhone the page grows by the clock's strip just after it opens, which
    // left the tapped short that much too low with the one before it on top.
    if (!hasPaged.current && !pagerTouchedRef.current && activeIndexRef.current > 0) {
      listRef.current?.scrollToOffset({ offset: activeIndexRef.current * containerHeight, animated: false });
    }
  }, [containerHeight, hasPaged, stopPeek, cancelFooterReturn]);

  const resnapPager = useCallback(() => {
    if (resnapTimer.current) clearTimeout(resnapTimer.current);
    const check = () => {
      resnapTimer.current = null;
      if (pagerTouchedRef.current || commentsVisibleRef.current) return;
      const height = containerHeight;
      const count = items.length;
      if (!(height > 0) || count === 0) return;
      const offset = pagerOffsetRef.current;
      // During layout, keep the selected page as the source of the offset.
      // An intermediate offset can point to an earlier short on iOS.
      if (!hasPaged.current) {
        const target = activeIndexRef.current * height;
        if (!hasMeasuredViewport || Math.abs(offset - target) <= 1 || openingResnapHeight.current === height) return;
        openingResnapHeight.current = height;
        listRef.current?.scrollToOffset({ offset: target, animated: false });
        return;
      }
      // Past the last short is the footer, which handleScrollEnd returns from.
      if (offset > (count - 1) * height + 1) return;
      const index = Math.max(0, Math.min(count - 1, Math.round(offset / height)));
      if (Math.abs(offset - index * height) <= 1) {
        // An interrupted gesture can land exactly on a page without sending
        // either end event. Retire the preview and commit that page too.
        if (pagerPhase.current !== "idle") settlePaging(offset);
        return;
      }
      listRef.current?.scrollToOffset({ offset: index * height, animated: true });
      settlePaging(index * height);
    };
    // The list's own scroll reports wait behind busy JavaScript, so the first
    // look can see where the swipe was, not where it is, and drag a landed
    // page back. Let them in (each one restarts this) before acting.
    resnapTimer.current = setTimeout(() => {
      resnapTimer.current = setTimeout(check, 50);
    }, pagerPhase.current === "momentum" ? PAGER_RESNAP_MOVING_MS : PAGER_RESNAP_QUIET_MS);
  }, [containerHeight, items.length, hasMeasuredViewport, hasPaged, settlePaging]);
  resnapRef.current = resnapPager;

  // A short ended with loop off: page on to the next one, as a swipe would.
  // Not while comments or the options menu are open over it.
  const showOptionsMenuRef = useRef(showOptionsMenu);
  showOptionsMenuRef.current = showOptionsMenu;
  const handlePlayToEnd = useCallback((endedId: string) => {
    const active = itemsRef.current[activeIndexRef.current];
    if (!active || String(active.tokenId ?? active.id) !== endedId) return;
    if (commentsVisibleRef.current || showOptionsMenuRef.current || pagerTouchedRef.current || pagerPhase.current !== "idle" || getIsLooping()) return;
    const next = activeIndexRef.current + 1;
    const height = containerHeight;
    if (!(height > 0) || next >= itemsRef.current.length) return;
    listRef.current?.scrollToOffset({ offset: next * height, animated: true });
    settlePaging(next * height);
  }, [containerHeight, settlePaging]);
  useEffect(() => () => { if (resnapTimer.current) clearTimeout(resnapTimer.current); }, []);
  // A hold or the comments sheet turned scrolling off; the pager may be mid-way.
  useEffect(() => {
    if (!holdActive && !commentsVisible) resnapPager();
  }, [holdActive, commentsVisible, resnapPager]);

  // Pull down on the first Scroller post. Android's own refresh control wraps
  // the list in another native view, so adding it on the first post and taking
  // it away on the second rebuilt the whole pager at the top: the first swipe
  // landed, jumped back and had to be made again. This never touches the list.
  const pull = useSharedValue(0);
  const pullRefresh = useMemo(() => Gesture.Pan()
    .enabled(Platform.OS === "android" && !!home && activeIndex === 0 && !commentsVisible && !holdActive && !showOptionsMenu)
    .maxPointers(1)
    // The caption at the bottom has its own swipe down.
    .onTouchesDown((e, manager) => {
      'worklet';
      if (e.allTouches[0] && e.allTouches[0].y > containerHeight * 0.6) manager.fail();
    })
    .activeOffsetY(16)
    .failOffsetY(-8)
    .failOffsetX([-24, 24])
    .simultaneousWithExternalGesture(pagerGesture)
    .onUpdate((e) => {
      'worklet';
      pull.value = Math.max(0, e.translationY);
    })
    .onEnd((e, success) => {
      'worklet';
      if (success && e.translationY > PULL_REFRESH_PT) runOnJS(restartHome)();
    })
    .onFinalize(() => {
      'worklet';
      pull.value = withTiming(0, { duration: 180 });
    }), [home, activeIndex, commentsVisible, holdActive, showOptionsMenu, containerHeight, pagerGesture, restartHome, pull]);
  const pullStyle = useAnimatedStyle(() => {
    const share = Math.min(1, pull.value / PULL_REFRESH_PT);
    return { opacity: share, transform: [{ translateY: share * 64 - 44 }, { rotate: `${share * 270}deg` }] };
  });

  const activeVideoRef = useRef<VideoView>(null);

  // Warned clips wait behind their warning until the person opens it; one
  // already opened on a card plays straight away.
  // Kept by post, not by row: a row fetched again must not go back under its cover.
  const { showMatureContent } = useMatureContent();
  const showMature = showMatureContent && !matureWarning;
  const [openMature, setOpenMature] = useState(openedMature);
  const revealMature = useCallback((id: string) => {
    markMatureOpened(id);
    setOpenMature(prev => new Set(prev).add(id));
  }, []);
  // Every kind opens right here, a paid one on its lock. Hidden posts and
  // blocked authors stay covered.
  const canOpenMature = useCallback((item: UnifiedFeedItem) => {
    const id = item.tokenId ?? item.id;
    return MATURE_CONTENT_ENABLED && !kidsMode && id != null && id !== "" && !isWithheldPost(item)
      && !hiddenOverrides[String(id)] && !isAuthorBlocked(item.minterUser?.address || item.minter || item.owner);
  }, [kidsMode, hiddenOverrides]);
  const isMatureCovered = useCallback((item: UnifiedFeedItem) => item.contentRating === "mature"
    && !(canOpenMature(item) && (showMature || openMature.has(String(item.tokenId ?? item.id)))), [canOpenMature, showMature, openMature]);
  /** Put a post that was just paid for or verified in its lock's place. */
  const openLocked = useCallback<OpenLocked>(async (row, how) => {
    const id = String(row.tokenId ?? row.id);
    // A payment can land a moment before the post says so.
    for (let tries = how === "unlocked" ? 3 : 1; tries > 0; tries--) {
      const payload = await getNFT(id).then(res => (res?.result || res) as any).catch(() => null);
      if (payload && typeof payload === "object") {
        setItems(prev => prev.map(it => isLiveSlide(it) || String(it.tokenId ?? it.id) !== id ? it : {
          ...it, ...payload,
          minterUsername: payload.minterUsername || payload.mintername || it.minterUsername,
          ...(how === "unlocked" ? { isUnlocked: true, isLocked: false } : {}),
        }));
        return;
      }
      if (tries > 1) await new Promise(done => setTimeout(done, 1500));
    }
    if (how === "unlocked") toastError(t("common.retry"));
  }, [t]);
  const [revealedWarnings, setRevealedWarnings] = useState<ReadonlySet<string>>(() => new Set());
  const revealWarning = useCallback((id: string) => {
    markContentWarningSeen(id);
    setRevealedWarnings((prev) => new Set(prev).add(id));
  }, []);

  const activeWarning = !!home && showOptionsMenu && !!String(activeItem?.spoilerText ?? "").trim()
    && !revealedWarnings.has(String(activeTokenId)) && !isContentWarningSeen(String(activeTokenId));
  const hasPost = !!activeItem && !isLiveSlide(activeItem) && !isMatureCovered(activeItem) && !activeWarning;
  const scrollerVideo = !!home && showOptionsMenu && hasPost && isReelVideo(activeItem) && !reelStillOf(activeItem);
  const videoControls = !!activeItem && !isLiveSlide(activeItem) && isReelVideo(activeItem) && !reelStillOf(activeItem);
  const liveOnScreen = !!activeItem && isLiveSlide(activeItem);
  const reportLive = home?.onLiveSlide;
  useEffect(() => { reportLive?.(liveOnScreen); }, [reportLive, liveOnScreen]);
  const leaveInlineRoom = useCallback(() => {
    const current = activeIndexRef.current;
    const target = current + 1 < itemsRef.current.length ? current + 1 : Math.max(0, current - 1);
    const offset = target * containerHeight;
    listRef.current?.scrollToOffset({ offset, animated: true });
    settlePaging(offset);
  }, [containerHeight, settlePaging]);

  const scrollerSoundtrack = !!home && showOptionsMenu && hasPost && !reelStillOf(activeItem)
    && !!shortsPhotoMedia(activeItem, true)?.soundtrackUrl;

  const postTools = () => (
    <>
      {/* The owner's Boost bolt, beside options as on the feed card. */}
      {canBoostActive && isOwnerOfActive && (
        <ChromeTouchTarget>
          <Pressable
            onPress={() => setShowBoost(true)}
            className="dark-surface"
            style={styles.topButton}
            hitSlop={CHROME_HIT_SLOP}
            accessibilityLabel={t("feedCard.boostPost")}
            testID="viewer-boost"
          >
            <ChromeFill top />
            <Icon name="Zap" size={20} color="#fff" />
          </Pressable>
        </ChromeTouchTarget>
      )}
      {activeTokenId != null && (
        <ChromeTouchTarget>
          <Pressable
            onPress={handleInfoPress}
            className="dark-surface"
            style={styles.topButton}
            hitSlop={CHROME_HIT_SLOP}
            accessibilityLabel={t("postInfo.title", "Post info")}
            testID="viewer-post-info"
          >
            <ChromeFill top />
            <Icon name="Info" size={20} color="#fff" />
          </Pressable>
        </ChromeTouchTarget>
      )}
    </>
  );
  const renderItem = useCallback(
    ({ item, index }: { item: UnifiedFeedItem; index: number }) => {
      if (isLiveSlide(item)) {
        // The room decides for itself when to close, so its own sheets can open over it.
        if (home && !item.replay) {
          return <ScrollerRoom room={{ streamId: item.streamId, tokenId: item.tokenId, poster: item.thumbnail }}
            active={index === activeIndex} height={containerHeight} onClose={leaveInlineRoom} />;
        }
        return <LiveShortSlide onFeedMenu={home?.openMenu} slide={item} isActive={viewerPlaybackAllowed && index === activeIndex} height={containerHeight} />;
      }
      const postId = item.tokenId ?? item.id;
      const inline = canOpenMature(item);
      if (isMatureCovered(item)) {
        return (
          <View className="dark-surface" style={[styles.matureSlide, { height: containerHeight }]}>
            <MatureContentGate
              actionLabel={t("contentWarning.show")}
              canReveal={inline}
              onReveal={() => { if (inline) revealMature(String(postId)); }}
            />
          </View>
        );
      }
      const warning = String((item as any).spoilerText ?? "").trim();
      const id = String(item.tokenId ?? item.id ?? "");
      if (warning && !revealedWarnings.has(id) && !isContentWarningSeen(id)) {
        const still = (item as any).postType === "short" ? getShortsThumbnailUrl(item.tokenId) : resolveThumbnail(item);
        return (
          <WarningShortSlide
            text={warning}
            thumbnail={still && still !== DEFAULT_BANNER_SENTINEL ? still : undefined}
            height={containerHeight}
            onReveal={() => revealWarning(id)}
          />
        );
      }
      const warmKey = String(item.tokenId ?? item.id ?? index);
      const nearby = index === activeIndex || (neighbourBase && Math.abs(index - activeIndex) === 1 &&
        (prefetchNearby || warmKeysRef.current.has(warmKey)));
      if (nearby) warmKeysRef.current.add(warmKey);
      return (
      <ShortItem
        item={item}
        onOpenLocked={openLocked}
        registerPeek={registerPeek}
        thumbnailOverride={index === initialIndex ? initialThumbnail : undefined}
        opening={index === initialIndex ? opening : undefined}
        isActive={index === activeIndex}
        isNearby={nearby}
        warmPicture={Platform.OS !== "ios" || index >= activeIndex}
        activeVideoRef={activeVideoRef}
        itemHeight={containerHeight}
        miniReveal={miniReveal}
        backDrag={backDrag}
        backLeaving={backLeaving}
        onSwipeBackSettled={onSwipeBackSettled}
        dismissY={dismissY}
        isFirst={!home && index === 0}
        onHoldActiveChange={setHoldActive}
        captureViewerState={captureViewerState}
        isMuted={isMuted}
        onToggleSound={toggleSound}
        volume={volume}
        playbackRate={playbackRate}
        onCycleSpeed={handleCycleSpeed}
        onVolume={applyVolume}
        pagerGesture={pagerGesture}
        onChromeVisibilityChange={setChromeVisible}
        onChromeLiveChange={setChromeLive}
        chromeRevealTick={index === activeIndex ? chromeRevealTick : 0}
        fullscreenTick={fullscreenTick}
        onWideChange={handleWideChange}
        onCommentsVisibilityChange={setCommentsVisible}
        preferSide={preferSide}
        optionsMenuOpen={index === activeIndex && showOptionsMenu}
        onSave={handleToggleSave}
        onMore={openOptions}
        toolsVisible={toolsVisible && !preferSide}
        onRevealTools={revealTools}
        onFeedMenu={home ? openOptions : undefined}
        overBar={overBar}
        scrollerActions={(home || overBar) && index === activeIndex ? scrollerActions : undefined}
        onPauseChange={setPaused}
        reelBgId={feedParams.reelBgId}
        onPlayToEnd={index === activeIndex ? handlePlayToEnd : undefined}
      />
      );
    },
    [handleCycleSpeed, applyVolume, leaveInlineRoom, toggleSound, preferSide, viewerPlaybackAllowed, home, overBar, handleToggleSave, openOptions, revealTools, toolsVisible, kidsMode, navigation, t, activeIndex, prefetchNearby, neighbourBase, showOptionsMenu, containerHeight, miniReveal, backDrag, backLeaving, onSwipeBackSettled, dismissY, captureViewerState, isMuted, volume, playbackRate, pagerGesture, setChromeVisible, chromeRevealTick, fullscreenTick, handleWideChange, initialIndex, initialThumbnail, opening, feedParams.reelBgId, canOpenMature, isMatureCovered, revealMature, openLocked, revealedWarnings, revealWarning, registerPeek, handlePlayToEnd],
  );

  // Nothing under the first clip until it fills the screen: the next one showed
  // below it over the feed, and building it held up the opening.
  const pagerItems = useMemo(() => (openDone ? items : items.slice(0, initialIndex + 1)), [items, openDone, initialIndex]);

  const keyExtractor = useCallback(
    (item: UnifiedFeedItem, index: number) => String(item.tokenId ?? item.id ?? index),
    [],
  );

  const getItemLayout = useCallback((_: any, index: number) => ({
    length: containerHeight,
    offset: containerHeight * index,
    index,
  }), [containerHeight]);

  return (
    <View ref={pageRef} collapsable={false} style={[styles.container, (home || overBar) && { paddingBottom: TAB_BAR_PILL_HEIGHT }]}>
      <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }, backScrimStyle]} />
      {/* Behind Android's buttons: the scenery showed there in a bright strip under the video. */}
      {Platform.OS === "android" && !home && buttonsInset > 0 ? (
        <Reanimated.View pointerEvents="none" style={[styles.underButtons, { bottom: -buttonsInset, height: buttonsInset }, underButtonsStyle]} />
      ) : null}
      <Reanimated.View style={[styles.container, backPageStyle]} onLayout={handleContainerLayout}>
      <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }, viewerBackdrop]} />
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* Keep the tapped picture visible while native layout establishes the
          pager's exact viewport. Its geometry still waits for measurement. */}
      {/* Stays under the pager for the first moments too: the tapped short
          draws its own poster a beat after the pager mounts, and without
          this the gap showed as a black screen between the open animation
          and the picture. */}
      {!openFrom && (!hasMeasuredViewport || (openCover && !hasPaged.current)) && initialThumbnail && initialItems[initialIndex] && initialItems[initialIndex].contentRating !== "mature" ? <>
        {/* A photo comes with the blurred edges its own page has. */}
        {opensOnPhoto ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }]}>
          <BlurSafeImage source={{ uri: initialThumbnail }} startSize={{ width: SCREEN_WIDTH, height: viewportHeight }} autoplay={false} style={[StyleSheet.absoluteFill, { opacity: 0.6 }]} contentFit="cover" blurRadius={40} transition={0} />
        </View> : null}
        {opensOnPhoto ? <PhotoAsDrawn uri={initialThumbnail} width={SCREEN_WIDTH} height={viewportHeight} /> : null}
        <Image
          source={{ uri: initialThumbnail }} autoplay={false} style={StyleSheet.absoluteFill}
          contentFit={coverFills && !opensOnPhoto ? "cover" : "contain"} transition={0} pointerEvents="none"
        />
      </> : null}

      {/* The Native gesture is what makes the pager nameable in a relation —
          see pagerGesture. It wraps the list without changing how it scrolls. */}
      <MenuViewport>
      {hasMeasuredViewport && <GestureDetector gesture={pullRefresh}><View style={{ flex: 1 }} collapsable={false}>
      <GestureDetector gesture={pagerGesture}>
        <FlatList
          ref={listRef}
          data={pagerItems}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          pagingEnabled
          scrollEnabled={!commentsVisible && !holdActive && !(home && showOptionsMenu)}
          horizontal={false}
          showsVerticalScrollIndicator={false}
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          initialScrollIndex={initialIndex}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          // During the opening the list ends at the tapped clip, even when
          // there are more clips in memory. Wait for the real end of the list.
          onEndReached={openDone ? loadMore : undefined}
          onEndReachedThreshold={0.5}
          onMomentumScrollEnd={handleScrollEnd}
          onScrollBeginDrag={() => { cancelFooterReturn(); stopPeek(); pagerPhase.current = "drag"; beginPaging(); }}
          onMomentumScrollBegin={() => {
            if (momentumPaging()) pagerPhase.current = "momentum";
          }}
          onScrollEndDrag={(e) => endPagingDrag(e.nativeEvent.contentOffset.y)}
          onScroll={(e) => {
            const y = e.nativeEvent.contentOffset.y;
            pagerOffsetRef.current = y;
            observePaging(y);
            if (!pagerTouchedRef.current) resnapPager();
          }}
          scrollEventThrottle={32}
          // Never added or removed while the pager lives: either one rebuilds
          // every slide in it.
          refreshControl={home && Platform.OS === "ios" ? (
            <RefreshControl refreshing={false} tintColor="#fff" colors={["#000"]} progressViewOffset={clockRoom}
              onRefresh={restartHome} />
          ) : undefined}
          ListFooterComponent={renderFooter}
          ListEmptyComponent={renderEmpty}
          removeClippedSubviews={false}
          // Two Shorts either side stay built, and new cells are added a
          // beat after a swipe lands. With one either side, the Short two
          // ahead was built in the middle of every swipe, on the frames the
          // snap was drawing and ahead of the landing's own playback work.
          windowSize={5}
          maxToRenderPerBatch={1}
          updateCellsBatchingPeriod={CELL_BATCH_MS}
          initialNumToRender={openFrom ? 1 : 3}
          getItemLayout={getItemLayout}
        />
      </GestureDetector>
      {home && Platform.OS === "android" && <Reanimated.View pointerEvents="none" style={[styles.pullSpinner, { top: mediaInsets.top + 92 }, pullStyle]}>
        <Icon name="RefreshCw" size={20} color="#fff" />
      </Reanimated.View>}
      </View></GestureDetector>}
      </MenuViewport>

      {/* Fixed header overlay – back left, playback chrome right (as on web).
          box-none so only the buttons themselves take touches; the rest of the
          strip stays with the video underneath. Every button is the same 40pt
          square in the black/50 fill of the picture-in-picture button; the speed
          pill only differs in width, and keeps the height so the group reads as
          one row.

          It fades on the same 250ms curve as the bottom stack rather than
          unmounting, so clearing the chrome is one movement across the whole
          frame instead of a pop at the top and a fade at the bottom. */}
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: topChromeOpacity }]}
        pointerEvents={chromeLive ? "box-none" : "none"}
        onTouchStart={chromeVisible ? undefined : revealChrome}
      >
        {/* Mirror of the bottom scrim — the top buttons had nothing behind
            them, so they washed out over a bright first frame. Its height is
            a constant now for the same reason the bar's padding is: the
            device inset was already spent by the root SafeAreaView. */}
        {home ? (
        <LinearGradient
          colors={["rgba(0,0,0,0.55)", "transparent"]}
          style={[styles.topGradient, { height: 96 + clockRoom }]}
          pointerEvents="none"
        />
        ) : (
          // Only a soft shade in the corner behind the bare Back arrow, so it
          // reads on a white picture; it is gone by the box's far edges.
          <LinearGradient
            colors={["rgba(0,0,0,0.28)", "rgba(0,0,0,0.1)", "transparent"]}
            locations={[0, 0.25, 0.5]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.backShade}
            pointerEvents="none"
          />
        )}

        {home && SCREEN_WIDTH >= 768 && !isLiveSlide(activeItem) && (
          <View style={{ position: "absolute", left: mediaInsets.left + EDGE, top: "42%", gap: 12 }}>
            {([-1, 1] as const).map(direction => {
              const index = activeIndex + direction;
              const disabled = index < 0 || index >= items.length || !(containerHeight > 0);
              return (
                <Pressable key={direction} accessibilityRole="button"
                  accessibilityLabel={direction < 0 ? t("common.previous") : t("common.next")}
                  disabled={disabled} accessibilityState={{ disabled }}
                  onPress={() => {
                    if (commentsVisibleRef.current || showOptionsMenuRef.current || pagerTouchedRef.current) return;
                    const offset = index * containerHeight;
                    listRef.current?.scrollToOffset({ offset, animated: true });
                    settlePaging(offset);
                  }}
                  style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center",
                    backgroundColor: "rgba(38,38,38,0.9)", opacity: disabled ? 0.35 : 1 }}>
                  <Icon name={direction < 0 ? "ChevronUp" : "ChevronDown"} size={22} color="#fff" />
                </Pressable>
              );
            })}
          </View>
        )}

        <View className="dark-surface" style={[styles.topBar, { paddingTop: (home ? 0 : mediaInsets.top) + EDGE }]} pointerEvents="box-none">
          {home ? null : <ChromeTouchTarget>
            <Pressable onPress={handleBack} hitSlop={CHROME_HIT_SLOP} style={[styles.backButton, activeWatch && styles.watchControl]} accessibilityLabel={activeWatch ? t("common.close") : t("profile.back")}>
              <MediaControlIcon name={activeWatch ? "X" : "ArrowLeft"} size={24} />
            </Pressable>
          </ChromeTouchTarget>}
          {/* Video playback controls are next to the timeline in both layouts. */}
          {!home && !isLiveSlide(activeItem) && (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {videoControls && toolsVisible && !preferSide && postTools()}
              {preferSide && !videoControls && <ChromeTouchTarget>
                <Pressable onPress={toggleSound} hitSlop={CHROME_HIT_SLOP} style={styles.backButton} testID="viewer-sound-top"
                  accessibilityLabel={isMuted ? _copy("copy.ce4ee4efc5e3", { defaultValue: "Unmute" }) : _copy("copy.8dd6857baf02", { defaultValue: "Mute" })}>
                  <MediaControlIcon name={isMuted ? "VolumeX" : "Volume2"} size={24} />
                </Pressable>
              </ChromeTouchTarget>}
              <PostShopButton tokenId={activeTokenId}>
                {(open) => (
                  <ChromeTouchTarget>
                    <Pressable onPress={open} hitSlop={CHROME_HIT_SLOP} style={styles.backButton}
                      accessibilityLabel={t("fractions.forSaleTab")} testID="viewer-shop-top">
                      <MediaControlIcon name="ShoppingCart" size={24} />
                    </Pressable>
                  </ChromeTouchTarget>
                )}
              </PostShopButton>
              <ChromeTouchTarget>
                <Pressable onPress={openOptions} hitSlop={CHROME_HIT_SLOP} style={styles.backButton}
                  accessibilityLabel={t("player.moreOptions")} testID="viewer-more-top">
                  <MediaControlIcon name="EllipsisVertical" size={24} />
                </Pressable>
              </ChromeTouchTarget>
            </View>
          )}

        </View>

        {!home && !preferSide && (toolsVisible || paused) && !videoControls && !isLiveSlide(activeItem) && !!activeItem && !isMatureCovered(activeItem) && <>
        {toolsVisible && <View className="dark-surface" style={[styles.toolsBar, Platform.OS === "ios" && !overBar && { bottom: EDGE + Math.max(0, mediaInsets.bottom - 10) }]} pointerEvents="box-none">
          {/* These two stay on every post so the row never reshuffles
              between slides; where one cannot work it says so. */}
          <ChromeTouchTarget><PictureInPictureButton videoRef={activeVideoRef} size={CHROME_SIZE} unavailable={items[activeIndex]?.postType === "feed-images"} /></ChromeTouchTarget>
          <ChromeTouchTarget>
            <Pressable
              onPress={handleCycleSpeed}
              className="dark-surface"
              hitSlop={CHROME_HIT_SLOP}
              style={[styles.topButton, styles.speedButton]}
              accessibilityLabel={t("player.playbackSpeed")}
            >
              <ChromeFill top />
              <Text style={styles.speedButtonText}>{formatRate(playbackRate)}</Text>
            </Pressable>
          </ChromeTouchTarget>
          <ChromeTouchTarget>
            <Pressable
              onPress={() => { if (activeWide) setFullscreenTick((n) => n + 1); else toastInfo(t("player.notAvailableForPost")); }}
              className="dark-surface"
              hitSlop={CHROME_HIT_SLOP}
              style={styles.topButton}
              accessibilityLabel={t("player.enterFullscreen")}
            >
              <ChromeFill top />
              <Icon name="Maximize2" size={20} color="#fff" />
            </Pressable>
          </ChromeTouchTarget>


          {postTools()}
        </View>}
        <View pointerEvents="box-none" style={paused ? styles.pausedAudio : styles.toolsAudio}>
            <ChromeTouchTarget>
              <View
                style={styles.topButton}
                hitSlop={CHROME_HIT_SLOP}
                accessibilityLabel={isMuted ? _copy("copy.ce4ee4efc5e3", { defaultValue: "Unmute" }) : _copy("copy.8dd6857baf02", { defaultValue: "Mute" })}
                {...volumePanResponder.panHandlers}
              >
                <ChromeFill top radius={CHROME_SIZE / 2} />
                <Icon name={isMuted ? "VolumeX" : "Volume2"} size={20} color="#fff" />
              </View>
            </ChromeTouchTarget>
            {volumeAdjusting && (
              <View style={styles.volumeTrack} pointerEvents="none">
                <ChromeFill top />
                <View style={styles.volumeTrackInner}>
                  <View
                    style={[
                      styles.volumeFill,
                      { height: `${Math.round((isMuted ? 0 : volume) * 100)}%` },
                    ]}
                  />
                </View>
              </View>
            )}
          </View>
        </>}
      </Animated.View>

      {/* Scroller Home holds the slide's shape while the first page loads. */}
      {home && initialLoading && items.length === 0 && <ScrollerSlideSkeleton />}

      {/* Initial-load spinner — the first page is still in flight. */}
      {!home && initialLoading && items.length === 0 && (
        <View
          style={[
            StyleSheet.absoluteFill,
            { alignItems: "center", justifyContent: "center" },
          ]}
          pointerEvents="none"
        >
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}

      {/* Options menu — bookmark, follow, report, block and the owner actions,
          matching the web viewer's options drawer. */}
      {home && showOptionsMenu && !hasPost && (
        <GlassModal visible onClose={closeOptions} presentation="bottom" dismissible scrollable
          dragFromContent surface="glass" maxHeight="61%"
          header={<ScrollerTabs filtersOnly onClose={closeOptions} />}>
          {filters}
        </GlassModal>
      )}
      {showOptionsMenu && hasPost && (
        <PostOptionsMenu
          visible={showOptionsMenu}
          onClose={closeOptions}
          shortsLayout={{ side: preferSide, toggle: toggleLayout }}
          scroller={home ? {
            header: <ScrollerTabs filtersOpen={panel === "filters"} onPost={openOptions} onFilters={home.openMenu} onClose={closeOptions} />,
            filters: panel === "filters" ? filters : undefined,
            controls: run => <ScrollerControls actions={scrollerActions.current} run={run}
              volume={scrollerVideo || scrollerSoundtrack ? volume : undefined} muted={isMuted} onVolume={applyVolume}
              soundOnly={scrollerSoundtrack} onToggleMute={toggleSound} />,
          } : undefined}
          tokenId={activeTokenId}
          isOwner={isOwnerOfActive}
          post={activeItem}
          canReplaceVideo={isOwnerOfActive}
          isHidden={activeIsHidden}
          player={(home ? scrollerVideo : !activeItem.imageUrls?.length && activeItem.postType !== "feed-images") ? {
            looping: isLoopingNow,
            onToggleLoop: () => persistLooping(!getIsLooping()),
            speedLabel: formatRate(playbackRate),
            onCycleSpeed: handleCycleSpeed,
            muted: isMuted || volume === 0,
            onToggleMute: toggleSound,
            onPictureInPicture: () => { activeVideoRef.current?.startPictureInPicture().catch(() => {}); },
            onSubtitles: (home || overBar) && scrollerActions.current?.subtitles ? () => scrollerActions.current?.subtitles?.() : undefined,
            onFullscreen: home || activeWide ? () => setFullscreenTick((n) => n + 1) : undefined,
          } : undefined}
          creatorDisplayName={activeDisplayName}
          creatorIdentifier={activeMinter || activeUsername || ""}
          isFollowing={activeIsFollowing}
          currentTitle={activeItem.name || activeItem.title || ""}
          currentDescription={activeItem.description || ""}
          currentCategories={activeItem.category || []}
          currentShopLinks={(activeItem as any).shopLinks}
          isSaved={activeEngagement.isSaved}
          canCast={(!home || scrollerVideo) && !activeItem.imageUrls?.length && activeItem.postType !== "live" &&
            (isOwnerOfActive || activeItem.isUnlocked || (!activeItem.streamInfo?.isPayPerView && !isHoldGated(activeItem.streamInfo?.isLockContent, activeItem.streamInfo?.lockContentAmount)))}
          onDownloadImage={activeItem.postType === "feed-images" && !activeItem.spoilerText && !(activeItem as any).is_w2e && !reelStillOf(activeItem) && isShortsPhoto(activeItem, true)
            ? () => {
                const media = shortsPhotoMedia(activeItem, true);
                if (media) void downloadGalleryImage(media.imageUrls, String(activeTokenId)).then((saved) => { if (saved) reportPostDownload(activeTokenId); });
              }
            : undefined}
          copyMedia={activeItem.postType === "feed-images" && !activeItem.spoilerText && !(activeItem as any).is_w2e && !reelStillOf(activeItem) && isShortsPhoto(activeItem, true)
            ? { kind: "image", url: () => {
                const urls = shortsPhotoMedia(activeItem, true)?.imageUrls ?? [];
                const url = urls[Math.min(galleryIndex(String(activeTokenId)), urls.length - 1)];
                return url ? cdnImageSource(url) : null;
              } }
            : activeItem.postType === "short" && !activeItem.imageUrls?.length && !videoNeedsAccess(activeItem) && !activeIsHidden &&
              !(activeItem as any).spoilerText && !(activeItem as { contentRating?: string }).contentRating?.includes("mature")
              ? { kind: "video", url: () => getVideoUrl(activeTokenId) }
              : undefined}
          onDownloadVideo={activeItem.postType === "short" && !activeItem.imageUrls?.length &&
            (isOwnerOfActive || activeItem.isUnlocked || (!activeItem.streamInfo?.isPayPerView && !isHoldGated(activeItem.streamInfo?.isLockContent, activeItem.streamInfo?.lockContentAmount))) &&
            !(activeItem as { contentRating?: string }).contentRating?.includes("mature")
            ? () => { void (async () => {
                // A gated short's file is private; download it through a signed URL.
                const url = !videoNeedsAccess(activeItem) ? getVideoUrl(activeTokenId)
                  : activeTokenId != null ? (await fetchVideoAccess(activeTokenId).catch(() => null))?.url : undefined;
                if (url) void downloadVideo({ url, title: activeItem.name || activeItem.title || "video", username: activeUsername, postId: activeTokenId, thumbnail: activeTokenId != null ? getShortsThumbnailUrl(activeTokenId, 120) : null });
              })(); }
            : undefined}
          onToggleSave={handleToggleSave}
          onInfoPress={activeTokenId != null ? handleInfoPress : undefined}
          onBoostPress={canBoostActive && isOwnerOfActive ? () => setShowBoost(true) : undefined}
          onGiftBoostPress={canBoostActive && !isOwnerOfActive && canGiftBoost ? () => setShowBoost(true) : undefined}
          onRemix={activeItem.postType === "short" && !activeItem.imageUrls?.length && !videoNeedsAccess(activeItem) && !activeIsHidden && activeTokenId != null &&
            (!(activeItem as any).visibility || (activeItem as any).visibility === "public") && !(activeItem as any).spoilerText &&
            !(activeItem as { contentRating?: string }).contentRating?.includes("mature")
            ? mode => requireAuth(() => {
                const videoUrl = getVideoUrl(activeTokenId);
                if (videoUrl) navigation.navigate(ScreenNames.VideoRemix, { mode, tokenId: activeTokenId, videoUrl,
                  sourceUrl: (activeItem as any).status === "signed" && (activeItem as any).newPostId != null ? `https://riftn.com/newpost/${(activeItem as any).newPostId}` : `https://riftn.com/app/post/${activeTokenId}`,
                  title: activeItem.name || activeItem.title || "Remix", creator: activeUsername || activeDisplayName });
              })
            : undefined}
          onFollowChange={handleFollowChange}
          onVisibilityChange={handleVisibilityChange}
          onEditSuccess={handleEditSuccess}
          onDeleteSuccess={handleDeleteSuccess}
        />
      )}

      {showBoost && activeTokenId != null && (
        <BoostSheet
          visible={showBoost}
          onClose={() => setShowBoost(false)}
          tokenId={activeTokenId}
          postTitle={activeItem?.name || activeItem?.title || undefined}
          isOwnPost={isOwnerOfActive}
        />
      )}
      </Reanimated.View>
      {overBar && (
        <Reanimated.View style={[StyleSheet.absoluteFill, barStyle]} pointerEvents="box-none">
          <StandaloneTabBar docked overViewer onBeforeNavigate={closeOptions} />
        </Reanimated.View>
      )}
    </View>
  );
};

export default function RoutedShortsViewer() {
  return <ShortsViewerScreen />;
}

const styles = StyleSheet.create({
  playerFrame: { position: "absolute", top: 0, left: 0, right: 0 },
  unseen: { opacity: 0 },
  matureSlide: { width: "100%", backgroundColor: "#000", justifyContent: "center", paddingHorizontal: 20 },
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },
  underButtons: { position: "absolute", left: 0, right: 0, backgroundColor: "#000000" },
  pullSpinner: {
    position: "absolute", alignSelf: "center", width: 40, height: 40, borderRadius: 20, zIndex: 16,
    backgroundColor: "#1c1c1e", alignItems: "center", justifyContent: "center",
  },
  backShade: { position: "absolute", top: 0, left: 0, width: 200, height: 200 },
  backButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  watchFullscreen: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 12 },
  watchFullscreenTap: { height: 44, justifyContent: "center" },
  watchFullscreenPill: {
    flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(0,0,0,0.72)",
  },
  watchFullscreenLabel: { color: "#fff", fontSize: 14, lineHeight: 18, fontWeight: "600" },
  watchControl: { borderRadius: 22, backgroundColor: "rgba(0,0,0,0.45)" },
  topGradient: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 96,
    zIndex: 15,
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    // Web's `top-4 left-4 right-4`, flat — see the EDGE comment for why no
    // inset is added on top of it.
    paddingTop: EDGE,
    paddingHorizontal: EDGE,
    paddingBottom: 10,
    zIndex: 20,
  },
  topButton: {
    width: CHROME_SIZE,
    height: CHROME_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  volumeTrack: {
    position: "absolute",
    // Rises from the button now that it sits on the bottom row.
    bottom: CHROME_SIZE + 4,
    left: 0,
    width: CHROME_SIZE,
    height: 120,
    borderRadius: CHROME_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  volumeTrackInner: {
    width: 4,
    height: 96,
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
  // Web's `h-10 min-w-[40px] px-1.5`: it grows past the square only when the
  // rate needs the room ("1.25x"), and keeps the height so the group's
  // baseline and cap line stay flush.
  speedButton: {
    width: undefined,
    minWidth: CHROME_SIZE,
    paddingHorizontal: 6,
  },
  // Web's `text-[11px] font-bold`.
  speedButtonText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "700",
  },
  captionDim: {
    backgroundColor: "rgba(0,0,0,0.7)",
    // Over the gradient, under the caption stack it is there to make legible.
    zIndex: 6,
  },
  bottomGradient: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    // Shorter than it was: the action bar carries its own contrast now, so the
    // scrim only has to cover the caption instead of washing out half the video.
    height: "34%",
    zIndex: 5,
  },
  scrubTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    // Its own row, above the player's buttons and clear of the home gesture.
    bottom: EDGE + TOOLS_HEIGHT,
    zIndex: 11,
  },
  scrubPreviewLayer: {
    position: "absolute",
    left: EDGE,
    right: EDGE,
    top: 0,
    bottom: 0,
  },
  scrubHitArea: {
    height: SCRUB_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: EDGE,
  },
  scrubHitAreaOnBar: { height: BAR_SCRUB_HEIGHT, justifyContent: "flex-end", paddingHorizontal: 0 },
  scrubLineOnBar: { borderRadius: 0 },
  // The dot sits on the line; the lens floats just above the bar.
  scrubThumbSlotOnBar: { left: 0, top: undefined, bottom: 0, height: 8 },
  scrubLensSlotOnBar: { left: 0, top: undefined, bottom: 6, height: 36 },
  scrubLine: {
    height: 3,
    overflow: "hidden",
    borderRadius: 1.5,
    backgroundColor: "rgba(255,255,255,0.3)",
    justifyContent: "center",
  },
  scrubLineActive: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  scrubFill: {
    width: "100%",
    height: "100%",
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.9)",
  },
  scrubFillActive: {
    backgroundColor: "#fff",
  },
  // A zero-width post that rides the line; the dot and the lens centre on it.
  scrubThumbSlot: {
    position: "absolute",
    left: EDGE,
    top: 0,
    width: 0,
    height: SCRUB_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  scrubThumb: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#fff",
  },
  scrubLens: {
    width: 62,
    height: 36,
    borderRadius: 18,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.6)",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  scrubLensLine: {
    width: 50,
    height: 15,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.4)",
  },
  scrubLensPlayed: {
    width: "50%",
    height: "100%",
    backgroundColor: "#fff",
  },
  pausedAudio: {
    position: "absolute", top: "50%", alignSelf: "center", marginTop: -96, zIndex: 21,
  },
  toolsAudio: {
    position: "absolute", right: EDGE, bottom: EDGE, zIndex: 21,
  },
  playbackRow: {
    position: "absolute", left: 8, right: 8, height: 44, zIndex: 12,
    flexDirection: "row", alignItems: "center",
  },
  playbackButton: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  captionOnDot: { position: "absolute", bottom: 6, width: 3, height: 3, borderRadius: 1.5, backgroundColor: "#fff" },
  playbackRate: { color: "#fff", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  creatorFollow: {
    backgroundColor: "rgba(0,0,0,0.72)", borderRadius: 18, paddingHorizontal: 15, minHeight: 34,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.65)",
    // A share of a row that is only as wide as the name cut the word on a
    // short name. The name gives way instead.
    maxWidth: 150, flexShrink: 0, justifyContent: "center", alignItems: "center",
  },
  creatorFollowText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  toolsBar: {
    position: "absolute",
    left: EDGE,
    right: EDGE + CHROME_SIZE + 16,
    bottom: EDGE,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 20,
  },
  bottomStack: {
    position: "absolute",
    left: EDGE,
    right: EDGE + 56,
    zIndex: 10,
  },
  scrollerCaption: { marginBottom: 0, gap: 7 },
  scrollerCount: { color: "#fff", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  captionBlock: {
    // Web's `mb-3`, both between the creator row and the caption and between
    // the caption and the action row. It is a gap rather than a margin on
    // creatorRow because the caption is conditional, and Yoga does not
    // collapse a trailing margin — a short with neither title nor description
    // ended up with 24pt of air above the action row instead of 12.
    gap: 12,
    marginBottom: 12,
  },
  // Web's `gap-2`.
  // Hugs the avatar and name, so the empty space beside a short name is not a
  // profile tap (same rule as feed card headers).
  creatorRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: 8,
  },
  creatorTapArea: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    gap: 8,
  },
  creatorText: {
    flexShrink: 1,
  },
  creatorNameRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  creatorNameText: {
    flexShrink: 1,
  },
  // Web: `text-base font-semibold` over `text-sm text-white/70`, both with
  // `leading-tight` and a drop shadow.
  creatorName: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 20,
    ...TEXT_SHADOW,
  },
  creatorHandle: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 14,
    lineHeight: 18,
    ...TEXT_SHADOW,
  },
  // Web's caption is `text-sm leading-relaxed`; the title carries the same
  // size at a heavier weight so it reads as the headline of the two.
  captionTitle: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
    marginBottom: 2,
    ...TEXT_SHADOW,
  },
  captionBody: {
    color: "#fff",
    fontSize: 14,
    lineHeight: 20,
    ...TEXT_SHADOW,
  },
  captionMore: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 12,
    marginTop: 4,
    ...TEXT_SHADOW,
  },
  // captionBlock's 12pt gap is the spacing between the creator row, the caption
  // and the action row — far too much air for a control that belongs to the
  // line above it. Pulled back to sit just under the caption.
  captionTranslate: {
    marginTop: -8,
  },
  // No wrapper and no fixed height any more: without a slab to fill, the row
  // is exactly as tall as its tallest cell.
  viewCount: { flexDirection: "row", alignItems: "center", gap: 4 },
  actionBar: {
    position: "absolute", right: 8, zIndex: 12, alignItems: "center",
  },
  actionCell: {
    width: 52, minHeight: 44, alignItems: "center", justifyContent: "center", gap: 2,
  },
  scrollerCell: { width: 50, minHeight: 44, gap: 2 },
  // Equal touch targets under the caption.
  actionRow: { flexDirection: "row", alignItems: "stretch", marginTop: 12 },
  actionRowCell: {
    flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", gap: 2,
  },
  // Wider than the 20pt slot and centred without lineHeight, so Android
  // draws the whole emoji instead of cutting its edge and bottom.
  actionGlyph: {
    fontSize: 17,
    height: 22,
    width: 26,
    marginHorizontal: -3,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  // Web's `text-xs font-medium text-white/70 drop-shadow-lg`.
  actionCount: {
    color: COUNT_COLOR,
    fontSize: 12,
    fontWeight: "500",
    ...TEXT_SHADOW,
  },
  pauseOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.2)",
  },
  pausePlay: {
    width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center",
  },
  pausePlayGlyph: { marginLeft: 3 },
  seekFlash: {
    position: "absolute",
    zIndex: 50,
  },
  seekFlashText: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});

/** Over a locked clip the viewer cannot play: what unlocks it, and a way in. */
function ReelLockCard({ subscribers, line, onPress }: { subscribers: boolean; line?: string; onPress: () => void }) {
  const { t } = useCopy();
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        style={{ alignItems: "center", paddingHorizontal: 22, paddingVertical: 18, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.65)", maxWidth: 280 }}
      >
        <Icon name={subscribers ? "Star" : "Lock"} size={26} color="#fff" />
        <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700", marginTop: 8, textAlign: "center" }}>
          {subscribers ? t("feedCard.subscribersOnly") : t("superpowers.locked")}
        </Text>
        {!!line && <Text style={{ color: "rgba(255,255,255,0.75)", fontSize: 13, marginTop: 4, textAlign: "center" }}>{line}</Text>}
        <View style={{ marginTop: 12, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 10, backgroundColor: "#fff" }}>
          <Text style={{ color: "#000", fontSize: 14, fontWeight: "600" }}>
            {subscribers ? t("subscriptions.subscribe") : t("walletSetup.unlock")}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

/**
 * A post with more than one video (libs/video-set): the short stays the post's
 * own (likes, comments, caption) and only swaps the video it plays. Dots on
 * the picture, arrows at the sides.
 */
function ShortItemWithSet(props: ShortItemProps) {
  const set = useVideoSetIndex(props.item);
  const [openedOn] = useState(set.index);
  const item = useMemo(() => withVideoSlide(props.item as any, set.slide), [props.item, set.slide]);
  return (
    <View style={{ height: props.itemHeight }} testID="video-set-short">
      <OneShortItem key={set.index} {...props} item={item} opening={set.index === openedOn ? props.opening : undefined} />
      {props.isActive && (
        <VideoSetControls index={set.index} total={set.total} onPick={set.setIndex} onStep={set.go} overlay />
      )}
    </View>
  );
}

const ShortItem = React.memo(function ShortItem(props: ShortItemProps) {
  return (props.item as any)?.videoSet?.length && !(props.item as any)?.stream
    ? <ShortItemWithSet {...props} />
    : <OneShortItem {...props} />;
});
