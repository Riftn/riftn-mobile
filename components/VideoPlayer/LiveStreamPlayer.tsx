import { isAutoLiveTitle } from "../../libs/live-title";
import { externalPlaylist } from "../../libs/external-playlist";
import { updateStreamSettings } from "../../services/live.service";
import { MessageMenuHost, useMessageMenu } from "../Chat/MessageMenuHost";
import { hasStreamEnded, LIVE_GRACE_SECONDS, missedResume, OFFLINE_CONFIRM_MS } from '../../libs/live-status';
import { inProducerRoom } from '../../libs/live-producer';
import { IOS_TOKEN_STORE, usePurchaseOfferVisible } from "../../config/storefront";
import GlassTipSheet from "../Tip/GlassTipSheet";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "../../hooks/useRiftTipCredits";
import { useAppTokensEnabled } from "../../hooks/useAppTokens";
import RiftTipCreditSheet from "../Tip/RiftTipCreditSheet";
import { canLinkMessage, copyChatMessageLink, copyLinkLabel, useLinkHighlight, useLinkedMessage } from "../../libs/chatMessageLink";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useWindowDimensions,
  View,
  Text,
  Pressable,
  Alert,
  Platform,
  AppState,
  StyleSheet,
  BackHandler,
  Keyboard,
  StatusBar,
  Image as RNImage,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ScreenOrientation from "expo-screen-orientation";
import VideoArea from "./VideoArea";
import { getProgressRatio } from "../VideoPlayerCore/utils";
import { useUser, useAuthState, useAuthActions } from "../../context/AuthContext";
import { useStreamAccessInfo } from "../../libs/validators.util";
import {
  followUser,
  unfollowUser,
} from "../../services/user.service";
import { LinearGradient } from "expo-linear-gradient";
import ReactionOverlay from "../LiveProducer/ReactionOverlay";
import TipCoinFlight from "../LiveProducer/TipCoinFlight";
import GiftShowOverlay from "../LiveProducer/GiftShowOverlay";
import { bumpLiveLikes, setLiveLikes as setLiveTapTotal, useLiveLikes } from "../../libs/live-like-count";
import { coinFlightDuration } from "../../libs/coin-flight";
import LiveOverlayLayer from "../LiveOverlay/LiveOverlayLayer";
import ReplayOverlayLayer from "../LiveOverlay/ReplayOverlayLayer";
import { useStreamOverlay } from "../../hooks/useStreamOverlay";
import { usesFx } from "../../libs/live-overlay/fx/kinds";
import { roomUser } from "../../libs/live-overlay/roomEvents";
import { setStreamEffects, useStreamEffects } from "../../libs/live-overlay/stream-effects";
import { hidesTipMessage, playsGift, showsPaidTipsOnly } from "../../libs/live-overlay/built-in";
import { sentFromHere } from "../../libs/sent-gifts";
import GiftModal, { recordGiftWithRetry } from "../Tip/GiftModal";
import { openMessageReport } from "../common/MessageReportHost";
import StreamShopOverlay from "../LiveViewer/StreamShopOverlay";
import ShopBoard from "../common/ShopBoard";
import { useTipAnimations, type GiftMeta } from "../../hooks/useTipAnimations";
import { useReactions } from "../../hooks/useReactions";
import { useEngagementWeight } from "../../hooks/useEngagementWeight";
import type { ReactionType } from "../LiveProducer/ReactionOverlay";
import { pushRecent, recentFirst } from "../../libs/emoji";
import { LIVE_HOLD_REACTIONS, STRIP_TO_POST_REACTION } from "../../libs/live-reaction-picker";
import { useWebSocket } from "../../context/WebSocketContext";
import { greetedArrivals } from "../../libs/whale";
import { acquireStreamViewer, holdStreamSeat } from '../../libs/stream-presence';
import {
  LivestreamEvents,
  StreamActivityType,
  StreamStatus,
} from "../../services/enums/livestream.enum";
import { toastError, toastInfo, toastSuccess } from "../../libs";
import { SettingsOptionModal } from "../Settings/SettingsPrimitives";
import { addStreamModerator, banFromStreams, getStreamBot, timeOutInStream } from "../../services/livechat.service";
import { liveStreamRows, liveStreamsQuery } from "../../hooks/useLiveStreams";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../../libs/blocked-authors";
import { isLiveCapture, liveFrameSize, rememberLiveShape, seenLiveShape } from "../../libs/live-frame-size";
import { isRealPicture } from "../../libs/whep-memory";
import { liveSwipeDirection, liveSwipeNeighbour, swipeRooms } from "../../libs/live-swipe-rooms";
import { prefetchLiveStream } from "../../libs/live-stream-prefetch";
import { Image as ExpoImage } from "expo-image";
import { useStreamDetails } from "../../hooks/useStreamDetails";
import { useLiveCoStream } from "../../hooks/useLiveCoStream";
import { useNavigation, useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { ScreenNames } from "../../navigation/ScreenNames";
import { createViewCountUpdater, seedViewerStats } from "../../libs/viewers.util";
import { likeLiveStream } from "../../services/live.service";
import { buildCdnPath, getAvatarUrl, shareProfile } from "../../libs/misc";
import { withLiveShareRef } from "../../libs/shareRef";
import LiveViewerHeader from "../LiveViewer/LiveViewerHeader";
import { liveSeed, opensAsReplay } from "../../libs/liveSeed";
import type { TranslateToggle } from "../ui/TranslateButton";
import { StreamChatRewards } from "../LiveViewer/StreamChatRewards";
import LiveViewerChat, { colorForUser, type ChatActivity, type ChatHoldLayout } from "../LiveViewer/LiveViewerChat";
import LiveChatFlyer from "../LiveViewer/LiveChatFlyer";
import LiveCaptionLine from "../LiveViewer/LiveCaptionLine";
import LiveCaptionsPaySheet from "../LiveViewer/LiveCaptionsPaySheet";
import { useLiveCaptions } from "../../hooks/useLiveCaptions";
import { setShowLiveCaptions } from "../../hooks/useStageCaptions";
import CommentLikersSheet from "../Comments/CommentLikersSheet";
import HoldSheet, { HOLD_LIFT_TIMING, HOLD_SETTLE_TIMING, type HoldTile } from "../ui/HoldSheet";
import { copyToClipboard } from "../../libs/clipboard.utils";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { appendReaction, capChatRows, confirmChatTip, isAnonymousTip, tipChatSender, localRowId, replayReactionRows } from "../../libs/live-chat-moments";
import { chatLineFor } from "../../libs/live-chat-line";
import { duoChoices } from "../../libs/live-duo";
import LiveDuoPicker from "../LiveViewer/duo/LiveDuoPicker";
import LiveTypingLine from "../LiveViewer/LiveTypingLine";
import LiveViewerActionBar from "../LiveViewer/LiveViewerActionBar";
import LiveViewerPills from "../LiveViewer/LiveViewerPills";
import LiveViewerStatusOverlay from "../LiveViewer/LiveViewerStatusOverlay";
import PrivateLiveWatch from "../LiveViewer/PrivateLiveWatch";
import type { LiveStreamEntity } from "../../services/live.service";
import { isPrivateLiveShut } from "../../services/private-live.service";
import FirstFramePoster from "../VideoPlayerCore/FirstFramePoster";
import type { OpenFrom } from "../../libs/videoOpening";
import LiveEventBanner from "../LiveViewer/LiveEventBanner";
import type { EventBannerData } from "../LiveViewer/LiveEventBanner";
import { hlsUrlFor, isBigEvent, liveThumbnailFor } from "../../libs/live-ingest";
import { useAutoLight, useLightRetry } from "../../libs/useAutoLight";
import { useGuestRoom } from "../../libs/guest-room";
import { isSharedLiveReady, onLiveStall, isSharedLivePlayerPlaying, markBigEventLive, useSharedLivePlayer } from "../../libs/sharedLivePlayer";
import { keepLightCopy, lightChoice, lightCopyUrlFor, onLightChoice, setLightChoice, waitForLightCopy } from "../../libs/liveLightCopy";
import { useWhepStream } from "../../hooks/useWhepStream";
import { closeLiveMini, closeOtherLiveMini, getLiveMini, handBackLiveMiniPlayer, openLiveMini, takeLiveMiniSeat, type LiveMini } from "../../libs/live-mini";
import LiveWebRtcView from "../LiveViewer/LiveWebRtcView";
import type { MediaStream } from "react-native-webrtc";
import LiveClearedLine, { newestSpokenLine } from "../LiveViewer/LiveClearedLine";
import { LiveTimeshiftTag } from "../LiveViewer/LiveTimeshift";
import { LIVE_BAR_HEIGHT, LiveScrubBar } from "../LiveViewer/LiveScrubBar";
import { LivePausedMark, LiveSeekFlashMark, ReplayPausedMark } from "../LiveViewer/LiveTapFeedback";
import { useLiveTapGestures } from "../../hooks/useLiveTapGestures";
import { SEEK_JUMP_SECONDS } from "../../libs/video-hold-gestures";
import { BEHIND_LIVE_SEC, createLiveTimeshift, windowForAge, type LiveControl, type LiveStart } from "../../libs/liveTimeshift";
import { extractReplayUrl, isPlayableReplayUrl } from "../../libs/live-replay";
import { replayLabel, useLiveReplay } from "../../hooks/useLiveReplay";
import PostOptionsMenu from "../common/PostOptionsMenu";
import { canShareToMoment } from "../Stories/post-moment";
import { canScreenshotPost } from "../../libs/post-shot";
import { openPostMoment } from "../../store/stories.store";
import ShareSheet from "../Home/ShareSheet";
import ShareToDmSheet from "../DM/ShareToDmSheet";
import { toggleRepost } from "../../services/repost.service";
import { applyEngagement, isFailedResponse, revertEngagement } from "../../libs/engagementCache";
import { usePostLinkCopyCount, useTrackPostLinkCopy } from "../../libs/link-copy-count";
import { quoteTargetId } from "../../libs/quoteComposer";
import { ShareLinks } from "../../navigation/linking.config";
import { videoNeedsAccess } from "../../libs/video-access";
import LiveWhosHereSheet from "../LiveViewer/LiveWhosHereSheet";
import LiveRotateButton from "../LiveViewer/LiveRotateButton";
import LiveWatchPanel, { liveChatHeight, liveChatInset, livePanelWidth, showLivePanel } from "../LiveViewer/LiveWatchPanel";
import { useLiveAudience } from "../../hooks/useLiveAudience";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useLiveChat } from "../../hooks/useLiveChat";
import { useLivePostReactions } from "../../hooks/useLivePostReactions";
import { useTranslation as useCopy } from "react-i18next";
import { translateCopy as _translateCopy } from "../../i18n/copy";
import { EDGE } from "../common/ViewerChrome";
import { speakTipMessage, setTipTtsEnabled, stopTipTts } from "../../libs/tipTts";
import { stopGiftSounds } from "../../libs/gift-sound";
import { tierFromAmount } from "../../config/gift-tiers";
import ViewerScrubBar, { TALL_BAR_EXTRA_HEIGHT, TALL_BAR_EXTRA_LIFT } from "../common/ViewerScrubBar";
import { bottomGestureGap } from "../../libs/system-edges";
import LiveClipSheet from "../LiveViewer/LiveClipSheet";
import { liveFirstPicture, liveViewerClosed, liveViewerFellBack, liveViewerHandedOver, liveViewerOpened } from "../../libs/liveStartClock";
import { useSlowLiveKeyframes } from "../../libs/liveKeyframeGap";
import StreamPetCorner from "../Pet/StreamPetCorner";
import StreamWichMeterChip from "../games/StreamWichMeterChip";
import HypeTrainBar from "../LiveViewer/HypeTrainBar";
import GiftSubsSheet from "../LiveViewer/GiftSubsSheet";
import RewardsSheet from "../LiveViewer/RewardsSheet";
import GivePointsSheet, { type GiveTarget } from "../LiveViewer/GivePointsSheet";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getMyStreamPoints, getStreamRewards } from "../../services/live-rewards.service";
import { captureLiveClip, type ClipMoment, type LiveClip } from "../../services/live-clips.service";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import AsyncStorage from "@react-native-async-storage/async-storage";
import EmojiSheet from "../Upload/EmojiSheet";
import DeleteMessageSheet, { resolveDelete, type DeleteRequest } from "../DM/DeleteMessageSheet";
import { hideLineForMe, useHiddenLines } from "../../libs/public-chat-hidden";
import { personName, someone } from "../../libs/person-name";
import { PUT_AWAY } from "../../libs/put-away";
import { tipTotalWithSent, type SentTips } from "../../libs/tip-events";
import { errorLine } from "../../libs/friendly-error";

/** One shared opening line, so the chat never sees it as new. */
const STREAM_START_LINE = { status: StreamActivityType.START, createdAt: 0 };

/** Swipe-to-clear distances, the shorts viewer's numbers. */
/** A tip stays for as long as its coins take to reach the streamer. */
const LIVE_DRAG_CLAIM = 16;
/** The strip at the left edge an iPhone back swipe starts in, and how far it must go. */
const LIVE_EDGE_WIDTH = 28;
/** Height of the band above the action bar where a tap counts as a missed heart. */
const HEART_SAFE_ZONE = 72;
/** For this long after a heart, a picture tap is a missed heart too. */
const HEART_SAFE_MS = 900;
const LIVE_EDGE_CLOSE = 70;
const LIVE_SWIPE_HINT_KEY = "riftn.liveSwipeHint";
const LIVE_DRAG_RELEASE = 6;
const LIVE_HIDE_SWIPE = 40;

type LiveStreamPlayerProps = {
  /** The parent pager owns the room, vertical gestures and dismissal. */
  onCloseRoom?: () => void;
  /** A private live that is not open to this viewer, or stopped being. */
  onShut?: (stream: LiveStreamEntity) => void;
  /** A second live was picked to watch beside this one. */
  onWatchTwo?: (stream: LiveStreamEntity, partner: LiveStreamEntity) => void;
  roomPreview?: boolean;
  startWithControlsHidden?: boolean;
  /** False from a tap on a replay. */
  isLive?: boolean;
  // Minimal inputs; additional params may be forwarded from route
  tokenId?: string | number;
  streamId?: string;
  streamKey?: string;
  playbackId?: string; // for HLS playback
  nft?: any; // optional preloaded NFT/meta (unused for live viewer)
  accessInfo?: any; // optional precomputed access
  title?: string;
  description?: string;
  minter?: string;
  createdAt?: string | number | Date;
  /** The tapped card's picture, shown dimmed while the live connects. */
  poster?: string;
  /** `poster` as the tapped card drew it. */
  card?: OpenFrom;
};

// Resolved from the stream, not hardcoded: a broadcast may be on Livepeer or
// on the self-hosted ingest, and the two put the playback id in completely
// different places. Assuming Livepeer here is what would make every
// self-hosted stream 404 on this app while working everywhere else.
const buildHlsFromPlayback = (
  playbackId?: string | null,
  provider?: string | null,
) => hlsUrlFor({ playbackId, provider });

/** How long a touch on the timeline keeps HLS ready for a jump. */
const WARM_HLS_MS = 12_000;
/** A frozen last picture gives way to whatever HLS has after this. */
const HELD_PICTURE_MAX_MS = 10_000;

const LiveStreamPlayer: React.FC<LiveStreamPlayerProps> = (props) => {
  const { onCloseRoom, roomPreview } = props;
  const embedded = !!onCloseRoom;
  const insets = useSafeAreaInsets();
  const [petTop, setPetTop] = useState<number>();
  const [barHeight, setBarHeight] = useState<number>();
  const [viewportHeight, setViewportHeight] = useState(0);
  const {
    tokenId,
    streamId: streamIdProp,
    playbackId: playbackIdProp,
    nft: nftProp,
    accessInfo: accessInfoProp,
    title: titleProp,
    description: descProp,
    minter: minterProp,
    createdAt: createdAtProp,
    poster: posterProp,
    card,
  } = props;
  const [restoredFromMini] = useState(() => {
    const mini = getLiveMini();
    return mini && mini.streamId === streamIdProp ? mini : null;
  });
  // Only a small window that was actually showing the live hands its player
  // over. One that never got a picture (a cold or refused HLS copy on iPhone)
  // would leave this screen black for good; it opens like a fresh visit instead.
  const [restoredMiniPlaying] = useState(() => !!restoredFromMini && isSharedLivePlayerPlaying(restoredFromMini.url));
  const user = useUser();
  const { t } = useCopy();
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  // Rooms, reactions and gifts all ride the core namespace, so that is the
  // socket this screen cares about — the shared `connected` flag is also true
  // when only the DM socket is up, and stays true straight through a core
  // reconnect. The epoch is what actually moves: one tick per core
  // connection, which is one round of rooms to re-join.
  const {
    on: socketOn,
    emitAuthed: socketEmitAuthed,
    coreConnected: connected,
    isCoreConnected,
    connectionEpoch,
  } = useWebSocket();
  const navigation = useNavigation<any>();
  const { showUserProfile } = useUserProfileSheet();

  // Refs for cleanup closures — always read latest values, never stale
  const streamIdRef = useRef<string | null>(null);
  // On someone's live as a guest: the host is heard directly there, so this
  // copy of the broadcast, seconds behind, stops.
  const onScreen = !!useGuestRoom();
  const onScreenRef = useRef(onScreen);
  onScreenRef.current = onScreen;
  // The clip sheet is playing the clip: the stream behind goes quiet meanwhile.
  const [clipPreviewing, setClipPreviewing] = useState(false);
  const isSignedInRef = useRef(isSignedIn);
  useEffect(() => { isSignedInRef.current = isSignedIn; }, [isSignedIn]);

  // Resolve streamId for fetching livestream details (prefer explicit prop)
  const resolvedStreamId = useMemo(() => {
    return (streamIdProp || null) as string | null;
  }, [streamIdProp]);

  // Fetch livestream details (structure differs from NFT)
  const { streamEntity, streamLoading, refetchStream } = useStreamDetails(
    resolvedStreamId || undefined,
    false
  );

  // Never from the read-ahead copy alone: it can predate the streamer's yes.
  const { onShut } = props;
  useEffect(() => {
    if (streamEntity && !streamLoading && isPrivateLiveShut(streamEntity.privateLive)) onShut?.(streamEntity);
  }, [streamEntity, streamLoading, onShut]);
  const refreshDoor = useCallback(() => refetchStream(true), [refetchStream]);

  const accessInput = useMemo(() => {
    if (streamEntity) {
      return {
        tokenId: streamEntity.tokenId,
        minter: streamEntity.address,
        streamInfo: streamEntity.streamInfo,
        // Without these the creator's own stream reads as locked to them, and
        // a PPV already paid for asks to be paid for again.
        isOwner: (streamEntity as any).isOwner,
        isUnlocked: (streamEntity as any).isUnlocked,
        plansDetails: (streamEntity as any).plansDetails,
      } as any;
    }
    return undefined as any;
  }, [streamEntity]);
  const accessComputed = useStreamAccessInfo(accessInput);
  const resolvedAccessInfo = accessComputed?.streamStatus
    ? accessComputed
    : accessInfoProp;
  const isFree = resolvedAccessInfo?.streamStatus?.isFree === true;
  const isLockedOrPPV = !!(
    resolvedAccessInfo?.streamStatus && !resolvedAccessInfo.streamStatus.isFree
  );
  const isPlayable = useMemo(() => {
    const st = resolvedAccessInfo?.streamStatus;
    if (!st) return isFree;
    return (
      !st.isLockedWithLockContent &&
      !st.isLockedWithPPV &&
      !st.isLockedWithSubscription
    );
  }, [resolvedAccessInfo, isFree]);

  // Creator/channel state — seeded from streamEntity.account (no extra fetch needed)
  // The tapped post already names its creator: the header opened on "…" and an
  // empty circle until the stream had loaded.
  const [creator, setCreator] = useState<any | null>(() => liveSeed(nftProp).creator);
  const [creatorLoading, setCreatorLoading] = useState<boolean>(() => !liveSeed(nftProp).creator);
  // Seed from nft prop (passed from feed card) so follow state is correct immediately
  const [isFollowing, setIsFollowing] = useState<boolean>(
    !!((props as any).nft?.isFollowing)
  );
  const [followLoading, setFollowLoading] = useState<boolean>(false);
  useEffect(() => {
    if (!streamEntity) return;
    // Some stream rows come without the creator's account attached; the
    // owner's address is still on the row, and that is all Follow needs.
    // Without it the header had no creator and never showed Follow.
    const owner = (streamEntity as any)?.address;
    const account = (streamEntity as any)?.account || (owner ? { address: owner } : null);
    if (account) setCreator(account);
    // Only seed isFollowing from streamEntity when no nft prop was passed (e.g. deep link)
    if (typeof (streamEntity as any)?.isFollowing === 'boolean' && !nftProp) {
      setIsFollowing((streamEntity as any).isFollowing);
    }
    setCreatorLoading(false);
  }, [streamEntity, nftProp]);

  const handleFollow = useCallback(() => {
    if (!creator || isFollowing) return;
    const viewer = (user?.walletAddress || user?.address || "").toLowerCase();
    const target = (
      (creator?.walletAddress ||
        creator?.address ||
        creator?.username ||
        "") as string
    ).toLowerCase();
    if (!viewer || !target) return;
    requireAuth?.(async () => {
      setFollowLoading(true);
      setIsFollowing(true);
      try {
        await followUser(viewer, target);
      } catch (e) {
        setIsFollowing(false);
        toastError(t("toasts.failed_to_follow_user"));
      } finally {
        setFollowLoading(false);
      }
    });
  }, [creator, isFollowing, user?.walletAddress, user?.address, requireAuth]);

  const handleUnfollow = useCallback(() => {
    if (!creator || !isFollowing || followLoading) return;
    const viewer = (user?.walletAddress || user?.address || "").toLowerCase();
    const target = (
      (creator?.walletAddress ||
        creator?.address ||
        creator?.username ||
        "") as string
    ).toLowerCase();
    if (!viewer || !target) return;
    requireAuth?.(async () => {
      setFollowLoading(true);
      setIsFollowing(false);
      try {
        await unfollowUser(viewer, target);
      } catch (e) {
        setIsFollowing(true);
        toastError(t("toasts.failedToUnfollowUser"));
      } finally {
        setFollowLoading(false);
      }
    });
  }, [creator, isFollowing, followLoading, user?.walletAddress, user?.address, requireAuth]);

  // Derive display fields
  const resolvedTitle = (streamEntity?.title ||
    titleProp ||
    liveSeed(nftProp).title ||
    t("copy.7975f2a611d0", { defaultValue: "Live stream" })) as string;
  const resolvedDescription = (streamEntity?.description ||
    descProp ||
    "") as string;
  const resolvedViews = ((streamEntity?.totalViews as number | undefined) ??
    0) as number; // live viewers might come via socket elsewhere
  const streamTotalTips = ((streamEntity?.totalTips as number | undefined) ??
    liveSeed(nftProp).tips) as number;
  // Gifts that landed while watching (this viewer's and the room's), so the
  // gift pill moves at once instead of on the next stream fetch.
  const [liveTips, setLiveTips] = useState<SentTips>({ added: 0, base: null });
  const streamTotalTipsRef = useRef(streamTotalTips);
  streamTotalTipsRef.current = streamTotalTips;
  const addLiveTip = useCallback((amount: number) => {
    if (!(amount > 0)) return;
    setLiveTips((prev) => ({ added: prev.added + amount, base: prev.base ?? streamTotalTipsRef.current }));
  }, []);
  useEffect(() => {
    setLiveTips((prev) => (prev.base != null && streamTotalTips >= prev.base + prev.added ? { added: 0, base: null } : prev));
  }, [streamTotalTips]);
  const resolvedTotalTips = tipTotalWithSent(streamTotalTips, liveTips);
  const createdAtDate = useMemo(() => {
    if (createdAtProp) return new Date(createdAtProp);
    const fromStream =
      streamEntity?.startedAt ||
      streamEntity?.scheduledFor ||
      streamEntity?.createdAt;
    if (fromStream) return new Date(fromStream);
    return new Date(Date.now());
  }, [
    createdAtProp,
    streamEntity?.startedAt,
    streamEntity?.scheduledFor,
    streamEntity?.createdAt,
  ]);

  const endedAtDate = useMemo(() => {
    const fromStream =
      (streamEntity as any)?.endedAt || (streamEntity as any)?.ended || null;
    return fromStream ? new Date(fromStream) : null;
  }, [streamEntity]);

  const startedAtDate = useMemo(() => {
    const s = (streamEntity as any)?.startedAt;
    return s ? new Date(s) : null;
  }, [streamEntity]);

  const endedDurationText = useMemo(() => {
    if (!endedAtDate || !startedAtDate) return null;
    const ms = Math.max(0, endedAtDate.getTime() - startedAtDate.getTime());
    const totalSeconds = Math.floor(ms / 1000);
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    const pad = (n: number) => n.toString().padStart(2, "0");
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }, [endedAtDate, startedAtDate]);

  // Live chat activities and socket wiring
  type Activity = {
    id?: string;
    rowKey?: string;
    status: StreamActivityType | "SYSTEM";
    address?: string;
    createdAt: number;
    /** Full user reference from socket `user` / REST `account` field. */
    user?: import("../LiveViewer/LiveViewerChat").UserReference;
    meta?: any;
    optimistic?: boolean;
    replyTo?: ChatActivity["replyTo"];
    reactions?: ChatActivity["reactions"];
  };
  const [activities, setActivities] = useState<Activity[]>([]);

  // Tip animations (viewer sees same tiered effects as producer)
  const { items: tipEffects, enqueueFromGift, clearAll: clearTipEffects } = useTipAnimations({ maxConcurrent: 2, durationMs: coinFlightDuration });
  // Floating reaction bubbles
  const { flow: reactionFlow, addReaction, launchReaction, clearReactions } = useReactions();
  /** Tx hashes of the gifts this viewer sent, so their echo off the room
   *  broadcast is recognised as theirs whatever address form it carries. */
  const ownGiftHashesRef = useRef<Set<string>>(new Set());
  // The viewer's own badge multiplier, so their thumb comes up as thick as the
  // server echo would have drawn it.
  const liveReactionWeight = useEngagementWeight();
  // Stream paused/resumed state
  const [streamPaused, setStreamPaused] = useState(false);
  const [refreshingPlayback, setRefreshingPlayback] = useState(false);
  const [playbackAttempt, setPlaybackAttempt] = useState(0);
  // Dynamic chat enabled (settings can change mid-stream)
  const [liveChatEnabled, setLiveChatEnabled] = useState(true);

  // TikTok-style join / gift banners (single-line, replaced on each new event)
  const [joinEvent, setJoinEvent] = useState<EventBannerData | null>(null);
  const [giftEvent, setGiftEvent] = useState<(EventBannerData & { amount: number; message?: string }) | null>(null);

  // Sync from initial entity
  useEffect(() => {
    const chatSetting = (streamEntity as any)?.settings?.chat?.enabled ??
      (streamEntity as any)?.settings?.enableChat;
    if (typeof chatSetting === 'boolean') setLiveChatEnabled(chatSetting);
    // Seed paused state if stream entity loaded as PAUSED
    const entityStatus = String((streamEntity as any)?.status || '').toUpperCase();
    if (entityStatus === 'PAUSED' && !streamPaused) {
      setStreamPaused(true);
      // Calculate remaining grace from pausedAt if available
      const pausedAt = (streamEntity as any)?.pausedAt;
      const defaultGrace = LIVE_GRACE_SECONDS;
      if (pausedAt) {
        const elapsed = Math.floor((Date.now() - new Date(pausedAt).getTime()) / 1000);
        const remaining = Math.max(0, defaultGrace - elapsed);
        setGraceCountdown(remaining);
      } else {
        setGraceCountdown(defaultGrace);
      }
    }
  }, [streamEntity]);

  const addActivity = useCallback(
    (
      a: Partial<Activity> & {
        status: Activity["status"];
        meta?: any;
        address?: string;
        user?: Activity["user"];
      }
    ) => {
      const next: Activity = {
        id: a.id,
        rowKey: localRowId(String(a.status)),
        status: a.status,
        address: a.address,
        createdAt: a.createdAt ?? Date.now(),
        user: a.user,
        meta: a.meta ?? {},
        optimistic: a.optimistic === true,
      };
      setActivities((prev: Activity[]) => {
        // The room can hear a gift before its sender's own request answers.
        const tx = next.optimistic && next.status === StreamActivityType.TIP
          ? String(next.meta?.transactionHash || "").toLowerCase() : "";
        if (tx && prev.some((a) => String(a.meta?.transactionHash || "").toLowerCase() === tx)) return prev;
        return capChatRows(prev.concat(next));
      });
    },
    []
  );

  // Track recent optimistic chat messages for dedupe/confirm (15s window)
  const recentOptimisticRef = useRef<
    Array<{ key: string; idx?: number; ts: number }>
  >([]);
  const rememberOptimistic = useCallback((key: string, idx?: number) => {
    const now = Date.now();
    recentOptimisticRef.current = recentOptimisticRef.current
      .filter((it) => now - it.ts < 15000)
      .concat({ key, idx, ts: now })
      .slice(-50);
  }, []);
  const popRecentOptimistic = useCallback((key: string) => {
    const now = Date.now();
    recentOptimisticRef.current = recentOptimisticRef.current.filter(
      (it) => now - it.ts < 15000
    );
    const found = recentOptimisticRef.current.find((it) => it.key === key);
    return found;
  }, []);
  const streamId = useMemo(() => {
    return (resolvedStreamId || streamEntity?._id || null) as string | null;
  }, [resolvedStreamId, streamEntity?._id]);
  // Keep streamIdRef in sync
  useEffect(() => { streamIdRef.current = streamId; }, [streamId]);

  // Ownership/redirect gating for JoinStream
  const [ownerStatus, setOwnerStatus] = useState<
    "unknown" | "owner" | "viewer"
  >("unknown");
  // A different stream starts its gift tally over.
  useEffect(() => { setLiveTips({ added: 0, base: null }); }, [streamId]);
  const didJoinRef = useRef<boolean>(false);
  const didLeaveRef = useRef<boolean>(false);
  const releasePresenceRef = useRef<(() => void) | null>(null);

  // Dedupe mechanics across reconnects: one send per stream per connection.
  // The epoch is the provider's, so a socket swapped out underneath us — a
  // token refresh, a return from the background — counts as a new connection
  // here without this screen having to notice the swap itself.
  const connectedGenRef = useRef<number>(0);
  connectedGenRef.current = connectionEpoch;
  const joinRoomSentKeyRef = useRef<string | null>(null);
  const joinStreamSentKeyRef = useRef<string | null>(null);
  const maybeJoinRoomRef = useRef<(sid?: string | null) => void>(() => {});
  const maybeJoinStreamRef = useRef<(sid?: string | null) => void>(() => {});

  // Compact meta row: status, elapsed, viewers, bitrate (if available)
  const rawStatus = (streamEntity?.status || "") as string;
  const statusUpper = rawStatus.toUpperCase() as
    | keyof typeof StreamStatus
    | string;
  const statusEnum = (Object.values(StreamStatus) as string[]).includes(
    statusUpper as string
  )
    ? (statusUpper as StreamStatus)
    : undefined;
  const isLiveStatus = statusEnum === StreamStatus.LIVE || statusEnum === StreamStatus.PAUSED;
  const isEndedStatus = hasStreamEnded(streamEntity);
  const scheduledForRaw: any = (streamEntity as any)?.scheduledFor;
  const scheduledForDate = scheduledForRaw ? new Date(scheduledForRaw) : null;
  const isScheduledStatus =
    statusEnum === StreamStatus.SCHEDULED ||
    (!!scheduledForDate && scheduledForDate.getTime() > Date.now());

  // Socket-driven overrides for timely UI transitions without waiting for backend refresh
  const [socketStatus, setSocketStatus] = useState<"LIVE" | "ENDED" | "PAUSED" | null>(
    null
  );
  // Grace period countdown for PAUSED state
  const [gracePeriodSeconds, setGracePeriodSeconds] = useState<number>(LIVE_GRACE_SECONDS);
  const [graceCountdown, setGraceCountdown] = useState<number>(0);
  const graceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isPausedEffective = socketStatus === "PAUSED" || (statusEnum === StreamStatus.PAUSED && socketStatus !== "LIVE" && socketStatus !== "ENDED");

  // Grace period countdown tick
  useEffect(() => {
    if (!streamPaused || graceCountdown <= 0) {
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
      return;
    }
    graceTimerRef.current = setInterval(() => {
      setGraceCountdown((prev) => {
        if (prev <= 1) {
          if (graceTimerRef.current) {
            clearInterval(graceTimerRef.current);
            graceTimerRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
    };
  }, [streamPaused, graceCountdown]);

  // Back on air without this phone hearing it (its own connection was down).
  const pausedAtRef = useRef<number | null>(null);
  useEffect(() => {
    pausedAtRef.current = isPausedEffective ? pausedAtRef.current ?? Date.now() : null;
  }, [isPausedEffective]);
  useEffect(() => {
    if (!missedResume(streamEntity, pausedAtRef.current)) return;
    setStreamPaused(false);
    setSocketStatus("LIVE");
    setGraceCountdown(0);
  }, [streamEntity]);
  useEffect(() => {
    if (!isPausedEffective) return;
    const timer = setInterval(() => refetchStream(true), 10_000);
    return () => clearInterval(timer);
  }, [isPausedEffective, refetchStream]);

  // During a publisher pause the room stays open while its media is detached.
  const isLiveEffective =
    !isEndedStatus && (socketStatus === "LIVE" || isPausedEffective || (isLiveStatus && socketStatus !== "ENDED"));
  const isEndedEffective = socketStatus === "ENDED" || isEndedStatus;
  useEffect(() => {
    if (!isLiveEffective) clearReactions();
  }, [isLiveEffective, clearReactions]);

  /**
   * The creator's overlay. A tip plays its full gift here whatever alert the
   * creator set up; only a banner alert this screen draws stands in for it.
   */
  // A replay draws the overlay too, from the stream's own log (ReplayOverlayLayer).
  const { data: streamOverlay } = useStreamOverlay(streamId, isLiveEffective || !!extractReplayUrl(streamEntity));
  // A ref: the room handlers below are bound once per stream.
  const streamOverlayRef = useRef(streamOverlay);
  streamOverlayRef.current = streamOverlay;
  const playGift = useCallback((gift: GiftMeta & { amount: number }, own = false) => {
    const overlay = streamOverlayRef.current;
    if (!playsGift(overlay, gift.amount, own)) return;
    enqueueFromGift(!own && hidesTipMessage(overlay) ? { ...gift, message: undefined } : gift);
  }, [enqueueFromGift]);
  const unpaidGiftsRef = useRef(new Map<string, GiftMeta>());
  // The creator stopped read-aloud for everyone (quick controls). A ref: the
  // room handlers below are bound once per stream.
  const readAloudMutedRef = useRef(false);
  readAloudMutedRef.current = !!streamOverlay?.controls?.readAloudMuted;
  // The picture's own size, from whichever surface is playing it, so widgets
  // land on the picture and not in the letterbox around it.
  const [videoSize, setVideoSize] = useState({ width: 0, height: 0 });
  const onVideoSize = useCallback((size: { width: number; height: number }) => {
    if (!isRealPicture(size)) return;
    if (streamId) rememberLiveShape(streamId, size.width / size.height);
    setVideoSize((prev) => (prev.width === size.width && prev.height === size.height ? prev : size));
  }, [streamId]);
  // The picture behind the loader while the live connects: the card the
  // viewer tapped, else the stream's own cover, else the provider's latest
  // frame for a running broadcast.
  const loadingPoster = useMemo(() => {
    if (posterProp) return posterProp;
    const raw: string | undefined = (streamEntity as any)?.thumbnail || (streamEntity as any)?.thumbnailUrl;
    if (raw) return raw.startsWith("http") ? raw : buildCdnPath(raw) ?? null;
    return streamEntity ? liveThumbnailFor(streamEntity as any) : null;
  }, [posterProp, streamEntity]);

  // The address whose first picture is on the screen.
  const [drawnUrl, setDrawnUrl] = useState<string | null>(null);
  // Its sound is on, with or without a picture: the cover needs no loader.
  const [replayRuns, setReplayRuns] = useState(false);

  // Some players (seen on an Android tablet) never report the picture's size,
  // and the creator's widgets then spread over the whole screen instead of the
  // picture. The stream's own frame has the same shape: use it until the
  // player speaks. The room is laid out from it too, so it does not open wide
  // and then turn tall (or drop the chat) once the video arrives.
  const [posterSize, setPosterSize] = useState({ width: 0, height: 0 });
  // The tapped card can hand over the post's cover. The stream's own capture,
  // when it has one, is the picture with the broadcast's shape.
  const capture = (streamEntity as any)?.thumbnail as string | undefined;
  const shapeUrl = isLiveCapture(capture) ? (capture!.startsWith("http") ? capture! : buildCdnPath(capture!) ?? null) : loadingPoster;
  useEffect(() => {
    setPosterSize({ width: 0, height: 0 });
    if (!shapeUrl) return;
    let live = true;
    RNImage.getSize(shapeUrl, (width, height) => {
      if (!live || !(width > 0 && height > 0)) return;
      // A new capture lands every half minute: keep the shape across them.
      if (streamId && isLiveCapture(shapeUrl) && !seenLiveShape(streamId)) {
        rememberLiveShape(streamId, width / height);
      }
      setPosterSize({ width, height });
    }, () => {});
    return () => { live = false; };
  }, [shapeUrl, streamId]);
  const measuredVideo = videoSize.width > 0 && videoSize.height > 0;
  const overlayVideoSize = measuredVideo ? videoSize : posterSize;
  const roomSize = useMemo(
    () => measuredVideo ? videoSize : liveFrameSize(streamId, streamEntity ?? (nftProp as any)?.stream, posterSize, shapeUrl),
    [measuredVideo, videoSize, streamId, streamEntity, nftProp, posterSize, shapeUrl],
  );
  // Effective playback URL, only when playable.
  //
  // The HLS ladder is dead the moment ingest stops, so an ended stream played
  // nothing at all here. Once its capture reports ready the broadcast exists
  // as a plain mp4 on the CDN, and that is what a viewer arriving late should
  // get — a recording, with a scrubber, rather than a black screen.
  const external = streamEntity?.provider === "external";
  const externalUrl = external ? externalPlaylist(streamEntity?.streamUrl) : null;
  const [trustedUrl, setTrustedUrl] = useState<string | null>(null);
  const playbackId = streamEntity?.playbackId || playbackIdProp;
  // An ended stream's capture lands minutes after the end. Until it does the
  // ended card says "Preparing replay…"; then the replay plays here without a
  // reload. The dead live ladder is never taken for a replay.
  const replayState = useLiveReplay({
    tokenId: streamEntity?.tokenId ?? tokenId ?? (nftProp as any)?.tokenId,
    stream: streamEntity,
    ended: !!streamEntity && !isLiveEffective && isEndedEffective,
    liveUrls: [streamEntity?.playbackUrl, playbackId ? hlsUrlFor(streamEntity as any) ?? undefined : undefined],
  });
  const replayUrl = useMemo(() => {
    const own = extractReplayUrl(streamEntity);
    if (own && isPlayableReplayUrl(own, [streamEntity?.playbackUrl])) return own;
    return replayState?.phase === "ready" ? replayState.url ?? null : null;
  }, [streamEntity, replayState?.phase, replayState?.url]);
  const isPlayingReplay = !isLiveEffective && !!replayUrl;
  // A big event plays HLS from deep behind the live edge, never WebRTC.
  const bigEvent = isBigEvent(streamEntity as any);
  /*
   * The light copy (about 480p, 1 Mbps) for weak connections. The full
   * stream keeps playing while the server starts it; the viewer swaps over
   * once its playlist answers.
   */
  const viewerFocused = useIsFocused();
  const [timeshifted, setTimeshifted] = useState(false);
  const lightUrl = useMemo(
    () => (isPlayable && !isPlayingReplay && !bigEvent && streamEntity?.provider === "mediamtx"
      ? lightCopyUrlFor(buildHlsFromPlayback(playbackId, streamEntity?.provider))
      : null),
    [isPlayable, isPlayingReplay, bigEvent, playbackId, streamEntity?.provider],
  );
  const [lightPick, setLightPick] = useState(lightChoice);
  useEffect(() => onLightChoice(setLightPick), []);
  const { attempt: lightAttempt, ...lightRetry } = useLightRetry(lightUrl);
  const lightRetryRef = useRef(lightRetry);
  const [readyLight, setReadyLight] = useState<string | null>(null);
  const lightOn = !!lightUrl && readyLight === lightUrl;
  const activeLive = viewerFocused && !external && isLiveEffective && !isEndedEffective && !isPausedEffective;
  const hasPictureRef = useRef((): boolean => false);
  const watchingNow = () => activeLive && !timeshifted && AppState.currentState === "active";
  const autoQuality = useAutoLight(
    lightPick === "auto" && !external && isLiveEffective && !isEndedEffective ? lightUrl : null,
    lightOn,
    () => watchingNow() && hasPictureRef.current(),
    () => watchingNow() && !hasPictureRef.current(),
  );
  const wantLight = lightPick === "light" || autoQuality.wanted;
  useEffect(() => {
    if (!wantLight || !lightUrl || isEndedEffective) {
      lightRetryRef.current.reset();
      setReadyLight(null);
      return;
    }
    if (lightRetryRef.current.blocked() || lightOn || !activeLive || timeshifted) return;
    let cancelled = false;
    void waitForLightCopy(lightUrl, () => cancelled).then((ready) => {
      if (cancelled) return;
      if (!ready) return lightRetryRef.current.failed();
      if (AppState.currentState !== "active") return;
      lightRetryRef.current.started();
      setReadyLight(lightUrl);
    });
    return () => { cancelled = true; };
  }, [wantLight, lightUrl, lightOn, activeLive, timeshifted, isEndedEffective, lightAttempt]);
  // The server runs the copy only while someone keeps asking for it.
  useEffect(() => (activeLive && lightOn && lightUrl ? keepLightCopy(lightUrl) : undefined), [activeLive, lightOn, lightUrl]);

  const effectiveVideoUrl = useMemo(() => {
    if (!isPlayable) return null;
    if (isPlayingReplay) return replayUrl;
    // An ended room can wait for a replay. It must not reopen its live URL.
    if (!isLiveEffective || isEndedEffective) return null;
    if (external) return externalUrl === trustedUrl && isLiveEffective ? externalUrl : null;
    if (lightOn && lightUrl) return lightUrl;
    const liveUrl = buildHlsFromPlayback(playbackId, streamEntity?.provider);
    markBigEventLive(liveUrl, bigEvent);
    return liveUrl || null;
  }, [external, externalUrl, trustedUrl, isLiveEffective, isEndedEffective, isPlayable, isPlayingReplay, replayUrl, playbackId, streamEntity?.provider, bigEvent, lightOn, lightUrl]);
  const noteStall = useRef(autoQuality.stall);
  noteStall.current = autoQuality.stall;
  useEffect(() => {
    if (!activeLive || !lightUrl || timeshifted || lightPick !== "auto") return;
    return onLiveStall(effectiveVideoUrl, () => {
      if (AppState.currentState === "active") noteStall.current();
    });
  }, [activeLive, lightUrl, timeshifted, lightPick, effectiveVideoUrl]);
  const isScheduledEffective =
    !isLiveEffective && !isEndedEffective && isScheduledStatus;
  // Offline when not live, not ended, and not scheduled
  const isOfflineEffective =
    !isLiveEffective && !isEndedEffective && !isScheduledEffective;
  // "Not live" has to hold before it is shown. The post can arrive before the
  // broadcast's ingest does, and a reconnecting broadcaster flips status for a
  // few seconds; a single answer in that window used to park the viewer on
  // Stream Offline for good. The stream keeps being re-read meanwhile, and a
  // live answer or a start event clears this.
  const [offlineConfirmed, setOfflineConfirmed] = useState(false);
  useEffect(() => {
    setOfflineConfirmed(false);
    if (!isOfflineEffective || !streamEntity) return;
    const timer = setTimeout(() => setOfflineConfirmed(true), OFFLINE_CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [isOfflineEffective, !!streamEntity, streamId]);
  // A dropped socket may have missed the start event; ask again on reconnect.
  const seenEpochRef = useRef(connectionEpoch);
  useEffect(() => {
    if (seenEpochRef.current === connectionEpoch) return;
    seenEpochRef.current = connectionEpoch;
    refetchStream(true);
  }, [connectionEpoch, refetchStream]);

  const makeKey = useCallback((sid: string | null | undefined) => {
    return sid ? `${sid}:${connectedGenRef.current}` : "";
  }, []);

  const maybeJoinRoom = useCallback(
    (sid?: string | null) => {
      const s = sid || streamId;
      if (!s) return;
      const key = makeKey(s);
      if (joinRoomSentKeyRef.current === key) return;
      try {
        socketEmitAuthed(LivestreamEvents.JoinRoom, { streamId: s });
        joinRoomSentKeyRef.current = key;
      } catch {}
    },
    [streamId, makeKey, socketEmitAuthed]
  );
  useEffect(() => { maybeJoinRoomRef.current = maybeJoinRoom; }, [maybeJoinRoom]);

  const maybeJoinStream = useCallback(
    (sid?: string | null) => {
      const s = sid || streamId;
      if (!s) return;
      if (!(connected && isLiveEffective && isSignedIn && ownerStatus === "viewer" && isPlayable)) return;
      const key = makeKey(s);
      if (joinStreamSentKeyRef.current === key) return;
      try {
        const previousPresence = releasePresenceRef.current;
        releasePresenceRef.current = acquireStreamViewer(socketEmitAuthed, isCoreConnected, connectedGenRef.current, s, !roomPreview);
        previousPresence?.();
        joinStreamSentKeyRef.current = key;
        didJoinRef.current = true;
        didLeaveRef.current = false;
      } catch {}
    },
    [
      streamId,
      isLiveEffective,
      isSignedIn,
      ownerStatus,
      makeKey,
      socketEmitAuthed,
      connected,
      isCoreConnected,
      isPlayable,
    ]
  );
  useEffect(() => { maybeJoinStreamRef.current = maybeJoinStream; }, [maybeJoinStream]);

  // Join room on connect; only JoinStream when stream is actually LIVE and we're a viewer
  useEffect(() => {
    if (!streamId || !connected) return;
    maybeJoinRoom(streamId);
    // Only join as active viewer when stream is confirmed LIVE and user is signed in viewer
    if (isSignedIn && ownerStatus === "viewer" && isLiveEffective) {
      maybeJoinStream(streamId);
    }
  }, [streamId, connected, connectionEpoch, maybeJoinRoom, maybeJoinStream, isSignedIn, ownerStatus, isLiveEffective]);

  // Rejoin on reconnect is defined later after effective status is computed

  // console.log({activities})
  // Seed initial activities from stream entity (render first)
  const seededInitialActivitiesRef = useRef<string | null>(null);
  useEffect(() => {
    if (!streamEntity) return;
    const sid = (streamEntity as any)?._id || streamId;
    if (!sid) return;
    if (seededInitialActivitiesRef.current === sid) return;
    const rawAct =
      (streamEntity as any)?.activities?.act ||
      (streamEntity as any)?.activities ||
      (streamEntity as any)?.act;
    if (!Array.isArray(rawAct) || rawAct.length === 0) {
      seededInitialActivitiesRef.current = sid;
      return;
    }
    const mapStatus = (s: any): StreamActivityType | "SYSTEM" => {
      const u = String(s || "").toUpperCase();
      switch (u) {
        case "MESSAGE":
          return StreamActivityType.MESSAGE;
        case "JOINED":
        case "JOIN":
          return StreamActivityType.JOINED;
        case "REACTION":
          return StreamActivityType.REACTION;
        case "LEFT":
        case "LEAVE":
          return StreamActivityType.LEFT;
        case "TIP":
        case "TIPPED":
          return StreamActivityType.TIP;
        case "START":
          return StreamActivityType.START;
        case "END":
          return StreamActivityType.END;
        default:
          return "SYSTEM";
      }
    };
    const initial: Activity[] = (rawAct as any[])
      .map((it: any) => ({
        status: mapStatus(it?.status),
        anonymous: isAnonymousTip(it),
        address: it?.address as string | undefined,
        createdAt: it?.createdAt
          ? new Date(it.createdAt).getTime()
          : Date.now(),
        // REST activities carry `account` as the userReferenceProjection
        user: it?.account || it?.user || undefined,
        meta: it?.meta || {},
      }))
      .sort(
        (a: Activity, b: Activity) => (a.createdAt || 0) - (b.createdAt || 0)
      );
    // Prepend initial activities so they render first. Recorded likes come
    // back as their "sent 10x" lines, so leaving and returning keeps them.
    const replayed = replayReactionRows(initial) as Activity[];
    setActivities((prev: Activity[]) =>
      capChatRows([...replayed, ...prev] as Activity[])
    );
    seededInitialActivitiesRef.current = sid;
  }, [streamEntity, streamId]);


  // Always listen for Start/End to update local effective status
  useEffect(() => {
    if (!streamId) return;
    const subs: Array<() => void> = [];
    const bind = (evt: LivestreamEvents, handler: (d: any) => void) => {
      const off = socketOn(evt, handler) || (() => {});
      subs.push(off);
    };
    bind(LivestreamEvents.StartStream, (data: any) => {
      if (String(data?.streamId) !== String(streamId)) return;
      console.log(
        "[viewer] frontend received",
        LivestreamEvents.StartStream,
        data
      );
      setSocketStatus("LIVE");
      // Clear any paused state on stream start/resume
      setStreamPaused(false);
      setGraceCountdown(0);
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
    });
    bind(LivestreamEvents.EndStream, (data: any) => {
      console.log(
        "[viewer] frontend received",
        LivestreamEvents.EndStream,
        data
      );
      // Feed tiles join other streams' rooms; another stream ending is not this one.
      if (data?.streamId && String(data.streamId) !== String(streamId)) return;
      setSocketStatus("ENDED");
      refetchStream();
      // Clear paused state on end
      setStreamPaused(false);
      setGraceCountdown(0);
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
    });
    return () => {
      subs.forEach((u) => {
        try {
          u();
        } catch {}
      });
    };
  }, [streamId, socketOn]);

  // Join stream when we become effectively live (deduped per epoch)
  useEffect(() => {
    if (!streamId || !isLiveEffective || !isSignedIn || ownerStatus !== "viewer") return;
    maybeJoinStream(streamId);
  }, [streamId, isLiveEffective, maybeJoinStream, isSignedIn, ownerStatus]);

  // Keep a ref of liveLikes for debounced updates (value mirrored later)
  const liveLikesRef = useRef<number>(0);

  // Bind chat and meta events independent of current status
  useEffect(() => {
    if (!streamId) return;
    const subs: Array<() => void> = [];
    const bind = (evt: LivestreamEvents, handler: (d: any) => void) => {
      const off = socketOn(evt, inProducerRoom(streamId, handler)) || (() => {});
      subs.push(off);
    };
    bind(LivestreamEvents.SendMessage, (payload: any) => {
      const m = payload?.message || payload;
      const meta = m?.meta || payload?.meta || {};
      const content = meta?.content || m?.content || m?.meta?.content;
      const username = m?.user?.username || meta?.username;
      const addr = m?.user?.address || meta?.address;
      // Prefer nested user object (userReferenceProjection), fallback to account
      const userRef = m?.user || m?.account || payload?.user || payload?.account || undefined;
      if (!content) return;
      const key = `${(addr || username || "").toLowerCase()}::${(
        content || ""
      ).trim()}`;
      // If recent optimistic exists, mark it confirmed and skip adding a duplicate
      const found = popRecentOptimistic(key);
      if (found) {
        setActivities((prev) => {
          const copy = prev.slice();
          // find last optimistic matching this key
          const idx =
            typeof found.idx === "number"
              ? found.idx
              : copy
                  .map((a, i) => ({ a, i }))
                  .reverse()
                  .find(
                    (x) =>
                      x.a.optimistic &&
                      x.a.status === StreamActivityType.MESSAGE &&
                      ((x.a.address || "").toLowerCase() ===
                        (addr || "").toLowerCase() ||
                        (x.a.meta?.username || "").toLowerCase() ===
                          (username || "").toLowerCase()) &&
                      String(x.a.meta?.content || "").trim() ===
                        String(content).trim()
                  )?.i ?? -1;
          if (idx >= 0) {
            const existing = copy[idx];
            copy[idx] = { ...existing, optimistic: false, user: userRef || existing.user } as Activity;
            return copy;
          }
          return prev;
        });
        return;
      }
      addActivity({
        status: StreamActivityType.MESSAGE,
        address: addr,
        user: userRef,
        meta: {
          username,
          content,
          avatarImageUrl: m?.user?.avatarImageUrl || meta?.avatarImageUrl,
        },
      });
    });
    bind(LivestreamEvents.Follow, (data: any) => {
      if (String(data?.streamId || "") !== String(streamId)) return;
      const user = data?.user;
      const username = user?.displayName || user?.username;
      if (!username) return;
      addActivity({
        status: "SYSTEM",
        address: user.address,
        user,
        meta: { kind: "follow", username, avatarImageUrl: user.avatarImageUrl },
      });
    });
    bind(LivestreamEvents.JoinStream, (data: any) => {
      if (data?.streamId && data.streamId !== streamId) return;
      const userRef = data?.user || data?.account || undefined;
      const joinName = userRef?.displayName || userRef?.username || data?.username || '';
      const joinAvatar = userRef?.avatarImageUrl;
      setJoinEvent({ id: `${Date.now()}-${joinName}`, displayName: joinName, avatarUrl: joinAvatar });
      addActivity({
        status: StreamActivityType.JOINED,
        address: userRef?.address || data?.address,
        user: userRef,
        meta: {
          username: userRef?.username || data?.username,
          avatarImageUrl: userRef?.avatarImageUrl,
          ...(data?.arrival === true ? { arrival: true } : {}),
        },
      });
    });
    bind(LivestreamEvents.AnonJoinStream, (data: any) => {
      if (data?.streamId && data.streamId !== streamId) return;
      addActivity({
        status: StreamActivityType.JOINED,
        meta: { username: _translateCopy("copy.cf9f5896322a", { defaultValue: "Visitor" }) },
      });
    });
    bind(LivestreamEvents.LeaveStream, (data: any) => {
      const userRef = data?.user || data?.account || undefined;
      addActivity({
        status: StreamActivityType.LEFT,
        address: userRef?.address || data?.address,
        user: userRef,
        meta: {
          username: userRef?.username || data?.username,
          avatarImageUrl: userRef?.avatarImageUrl,
        },
      });
    });
    // Debounce LikeStream updates to reduce UI churn (~2Hz)
    let likesTimer: any = null;
    let likesLast = 0;
    let likesLatest = liveLikesRef.current || 0;
    const pushLikes = () => {
      setLiveLikes(likesLatest);
      likesLast = Date.now();
    };
    bind(LivestreamEvents.LikeStream as any, (payload: any) => {
      if (typeof payload?.likes === "number") {
        likesLatest = payload.likes;
      } else {
        likesLatest = (likesLatest || liveLikesRef.current || 0) + 1;
      }
      const now = Date.now();
      const delta = now - likesLast;
      if (delta >= 500) {
        pushLikes();
      } else if (!likesTimer) {
        likesTimer = setTimeout(() => {
          try {
            clearTimeout(likesTimer);
          } catch {}
          likesTimer = null;
          pushLikes();
        }, 500 - delta);
      }
    });
    // Dedupe optimistic gifts with server TipStreamer confirmation
    bind(LivestreamEvents.TipStreamer, (payload: any) => {
      if (String(payload?.gift?.streamId ?? payload?.streamId) !== String(streamId)) return;
      const amt = Number(payload?.gift?.meta?.amount || 0);
      const { user: tipUserRef, address, anonymous } = tipChatSender(payload);
      const username = tipUserRef?.displayName || tipUserRef?.username;
      const sender = String(address || "").toLowerCase();
      const me = String((user?.walletAddress || user?.address || "")).toLowerCase();
      const txHash = String(payload?.gift?.meta?.transactionHash || "").toLowerCase();
      const now = Date.now();
      // Our own gift coming back round. Its celebration and its read-out
      // already played at submit time (onGiftOptimistic), so here it only
      // confirms the optimistic activity row. Matched on what this phone
      // sent, never on the wallet: a tip the same person sent from another
      // device has played nothing here yet.
      const mine = !!txHash && (ownGiftHashesRef.current.has(txHash) || sentFromHere(txHash));
      if (mine) {
        setActivities((prev) => {
          const copy = prev.slice();
          // find most recent optimistic TIP from me with same amount in the last 15s
          const idx = copy
            .map((a, i) => ({ a, i }))
            .reverse()
            .find(
              (x) =>
                x.a.optimistic &&
                x.a.status === StreamActivityType.TIP &&
                ((txHash && String(x.a?.meta?.transactionHash || "").toLowerCase() === txHash) ||
                  (String(x.a.address || "").toLowerCase() === me &&
                    Number(x.a?.meta?.amount) === amt &&
                    now - (x.a.createdAt || now) < 15000))
            )?.i ?? -1;
          if (idx >= 0) {
            const existing = copy[idx];
            const confirmed = tipChatSender(payload, existing);
            copy[idx] = {
              ...existing,
              optimistic: false,
              createdAt: now,
              user: confirmed.user,
              address: confirmed.address,
              meta: {
                anonymous: confirmed.anonymous, amount: amt,
                transactionHash: txHash || existing.meta?.transactionHash,
                message: payload?.gift?.meta?.message ?? existing.meta?.message,
              },
            } as Activity;
            return copy;
          }
          // No optimistic found (edge case: optimistic was pruned) — add a single confirmed entry
          return copy
            .concat({
              status: StreamActivityType.TIP,
              address: sender,
              createdAt: now,
              user: tipUserRef,
              meta: { anonymous, amount: amt, transactionHash: txHash, message: payload?.gift?.meta?.message },
            } as Activity)
            .slice(-400);
        });
        return;
      }
      // Gifts from other users: add once. The message is read out when the
      // tip is paid (TipConfirmed below), not here: this broadcast goes out
      // before anything is paid, with whatever the sender posted.
      addLiveTip(amt);
      addActivity({
        status: StreamActivityType.TIP,
        address: sender,
        user: tipUserRef,
        meta: { anonymous, amount: amt, transactionHash: txHash, message: payload?.gift?.meta?.message },
      });
      // Update gift banner
      setGiftEvent({ id: `${Date.now()}-${sender}`, displayName: username || "", avatarUrl: tipUserRef?.avatarImageUrl, amount: amt, message: payload?.gift?.meta?.message });
      const shown = {
        amount: amt,
        message: payload?.gift?.meta?.message,
        username,
        avatarImageUrl: tipUserRef?.avatarImageUrl,
        address,
        selectedTier: payload?.gift?.meta?.selectedTier,
      };
      // Some creators only want tips shown once they are paid.
      if (txHash && showsPaidTipsOnly(streamOverlayRef.current)) {
        const held = unpaidGiftsRef.current;
        held.set(txHash, shown);
        if (held.size > 50) held.delete(held.keys().next().value as string);
      } else playGift(shown);
    });
    // Read the sender's line out over the stream once the chain has paid the
    // tip. Reading it off the unpaid broadcast let anyone with a well-formed
    // transaction hash speak to every viewer for free. Every device in the
    // room speaks off this one event, so the room still hears it together;
    // the sender heard their own at submit time.
    bind(LivestreamEvents.TipConfirmed, (payload: any) => {
      if (payload?.streamId && String(payload.streamId) !== String(streamId)) return;
      if (!(Number(payload?.paidAmount) > 0)) return;
      setActivities(prev => confirmChatTip(prev, payload));
      const txHash = String(payload?.transactionHash || "").toLowerCase();
      const held = unpaidGiftsRef.current.get(txHash);
      if (held) {
        unpaidGiftsRef.current.delete(txHash);
        // The paid amount, not the claim, and the gift that amount buys.
        playGift({ ...held, amount: Number(payload.paidAmount), selectedTier: undefined });
      }
      if (txHash && (ownGiftHashesRef.current.has(txHash) || sentFromHere(txHash))) return;
      if (readAloudMutedRef.current) return;
      speakTipMessage(typeof payload?.message === "string" ? payload.message : undefined, typeof payload?.voice === "string" ? payload.voice : undefined);
    });
    // Reaction events from other viewers. The viewer's own thumb is played on
    // tap (handleLiveLike) the same beat a tipper gets their celebration, so
    // the echo of their own reaction is dropped here rather than shown twice.
    bind(LivestreamEvents.StreamReaction as any, (data: any) => {
      if (data?.streamId !== streamId) return;
      if (data?.likeCount != null) setLiveTapTotal(streamId, data.likeCount);
      // Suppress this device's optimistic echo, not another device on the same account.
      const type = data?.reactionType as ReactionType;
      setActivities(prev => appendReaction(prev, data));
      if (data?.isOwnReaction) return;
      const rUsername = data?.user?.displayName || data?.user?.username;
      if (type) addReaction(type, rUsername, data?.weight, Math.floor(Number(data?.taps)) || 1);
    });
    // The live's like total, sent as this viewer joins the room.
    bind("stream.likes" as any, (data: any) => {
      if (data?.streamId === streamId && data?.likeCount != null) setLiveTapTotal(streamId, data.likeCount);
    });
    // Settings updates from streamer (e.g. chat toggled)
    bind(LivestreamEvents.SettingsUpdate as any, (data: any) => {
      const settings = data?.settings;
      if (settings) {
        const chatEnabled = settings?.chat?.enabled ?? settings?.enableChat;
        if (typeof chatEnabled === 'boolean') setLiveChatEnabled(chatEnabled);
      }
    });
    // Short reconnects reopen the transport without starting a grace period.
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    setRefreshingPlayback(false);
    bind(LivestreamEvents.StreamPaused as any, (data: any) => {
      if (data?.streamId !== streamId) return;
      if (data.refreshOnly) {
        if (refreshTimer !== undefined) clearTimeout(refreshTimer);
        setRefreshingPlayback(true);
        setPlaybackAttempt(attempt => attempt + 1);
        refreshTimer = setTimeout(() => setRefreshingPlayback(false), 250);
        return;
      }
      setStreamPaused(true);
      setSocketStatus("PAUSED");
      const grace = typeof data?.gracePeriodSeconds === 'number' ? data.gracePeriodSeconds : LIVE_GRACE_SECONDS;
      setGracePeriodSeconds(grace);
      setGraceCountdown(grace);
    });
    bind(LivestreamEvents.StreamResumed as any, (data: any) => {
      if (data?.streamId !== streamId || data.refreshOnly) return;
      setStreamPaused(false);
      setSocketStatus("LIVE");
      setGraceCountdown(0);
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
    });
    // Debounced viewer count updates using shared util
    const updater = createViewCountUpdater({
      setLive: setLiveViewers,
      setPeak: setPeakViewers,
      getPeak: () => peakViewersRef.current,
      debounceMs: 500,
    });
    bind(LivestreamEvents.ViewCountUpdate as any, ({ streamId: updatedStreamId, viewerCount }: any) => {
      if (updatedStreamId !== streamId) return;
      updater.onViewCount(typeof viewerCount === "number" ? viewerCount : 0);
    });
    return () => {
      if (refreshTimer !== undefined) clearTimeout(refreshTimer);
      try {
        /* likesTimer may be pending */ if (likesTimer)
          clearTimeout(likesTimer);
      } catch {}
      try { updater.dispose(); } catch {}
      try { clearTipEffects(); } catch {}
      try { clearReactions(); } catch {}
      subs.forEach((u) => {
        try {
          u();
        } catch {}
      });
    };
  }, [streamId, socketOn, addActivity, user?.walletAddress, user?.address]);

  // Opening a live closes any other one you minimised; the same live takes its
  // seat back from the mini player, so the count never dips.
  useEffect(() => {
    if (!streamId) return;
    closeOtherLiveMini(streamId);
    if (!effectiveVideoUrl && streamLoading) return;
    if (getLiveMini()?.mode === "away") return;
    const seat = takeLiveMiniSeat(streamId);
    if (seat) {
      const previous = releasePresenceRef.current;
      releasePresenceRef.current = seat;
      previous?.();
    }
    handBackLiveMiniPlayer(streamId, effectiveVideoUrl);
  }, [streamId, effectiveVideoUrl, streamLoading]);

  // Emit LeaveStream on unmount — guarded by didLeaveRef so it only fires once.
  useEffect(() => {
    return () => {
      const sid = streamIdRef.current;
      if (!sid || didLeaveRef.current) return;
      didLeaveRef.current = true;
      console.log('[LiveStreamPlayer] unmount cleanup: emitting LeaveStream', { streamId: sid });
      try {
        releasePresenceRef.current?.();
        releasePresenceRef.current = null;
      } catch (e) {
        console.warn('[LiveStreamPlayer] unmount LeaveStream emit failed', e);
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Emit LeaveStream on navigation blur and re-Join on focus.
  // Uses [] deps + refs so React never tears down / re-creates this effect
  // when maybeJoinRoom/Stream identity changes (which caused spurious blur→focus).
  useFocusEffect(
    useCallback(() => {
      // On focus: re-join if we previously left
      const sid = streamIdRef.current;
      if (sid) {
        try {
          maybeJoinRoomRef.current(sid);
          maybeJoinStreamRef.current(sid);
        } catch {}
      }
      // On blur: emit LeaveStream (once)
      return () => {
        const sid = streamIdRef.current;
        if (!sid || didLeaveRef.current) return;
        didLeaveRef.current = true;
        // Reset join keys so next focus can re-join
        joinRoomSentKeyRef.current = null;
        joinStreamSentKeyRef.current = null;
        console.log('[LiveStreamPlayer] blur cleanup: emitting LeaveStream', { streamId: sid });
        try {
          releasePresenceRef.current?.();
          releasePresenceRef.current = null;
        } catch (e) {
          console.warn('[LiveStreamPlayer] blur LeaveStream emit failed', e);
        }
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  // Emit LeaveStream when app goes background/inactive, re-Join on active
  useEffect(() => {
    const onAppStateChange = (state: string) => {
      const sid = streamIdRef.current;
      if (!sid || !navigation.isFocused()) return;
      if (state === "active") {
        const mini = getLiveMini();
        if (mini?.streamId === sid && mini.mode === "away") closeLiveMini();
        try {
          maybeJoinRoomRef.current(sid);
          maybeJoinStreamRef.current(sid);
        } catch {}
      } else if (state === "background" || state === "inactive") {
        // A live you can hear keeps playing outside the app (Android floats
        // the player; iPhone hands the sound to the mini player), so the
        // viewer stays in the audience.
        const mini = buildMiniRef.current();
        if (mini && !mini.paused && !isMutedRef.current && !onScreenRef.current) {
          // An iPhone live over WebRTC floats by itself; if the system turns
          // the window down, onFloatRefused keeps the sound going instead.
          return;
        }
        if (didLeaveRef.current) return;
        didLeaveRef.current = true;
        joinRoomSentKeyRef.current = null;
        joinStreamSentKeyRef.current = null;
        console.log('[LiveStreamPlayer] app background: emitting LeaveStream', { streamId: sid });
        try {
          releasePresenceRef.current?.();
          releasePresenceRef.current = null;
        } catch (e) {
          console.warn('[LiveStreamPlayer] background LeaveStream emit failed', e);
        }
      }
    };
    const sub = AppState.addEventListener("change", onAppStateChange);
    return () => {
      try {
        sub.remove();
      } catch {}
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Web: emit leave on page hide/unload; re-join on visibility return
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onVisibility = () => {
      if (typeof document === "undefined") return;
      const sid = streamIdRef.current;
      if (!sid) return;
      const hidden = (document as any).hidden === true;
      if (hidden) {
        if (didLeaveRef.current) return;
        didLeaveRef.current = true;
        joinRoomSentKeyRef.current = null;
        joinStreamSentKeyRef.current = null;
        try {
          releasePresenceRef.current?.();
          releasePresenceRef.current = null;
        } catch {}
      } else {
        try {
          maybeJoinRoomRef.current(sid);
          maybeJoinStreamRef.current(sid);
        } catch {}
      }
    };
    const onBeforeUnload = () => {
      const sid = streamIdRef.current;
      if (!sid || didLeaveRef.current) return;
      didLeaveRef.current = true;
      try {
        releasePresenceRef.current?.();
        releasePresenceRef.current = null;
      } catch {}
    };
    try {
      document.addEventListener("visibilitychange", onVisibility);
    } catch {}
    try {
      window.addEventListener("beforeunload", onBeforeUnload);
    } catch {}
    return () => {
      try {
        document.removeEventListener("visibilitychange", onVisibility);
      } catch {}
      try {
        window.removeEventListener("beforeunload", onBeforeUnload);
      } catch {}
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Chat availability: allowed to send if content is playable (free or unlocked)
  const canChat = isPlayable && isSignedIn && !isEndedEffective && !isPlayingReplay;
  const seeded = seedViewerStats(streamEntity);
  const [liveViewers, setLiveViewers] = useState<number>(seeded.liveViewers);
  const [peakViewers, setPeakViewers] = useState<number>(seeded.peakViewers);
  const peakViewersRef = useRef<number>(seeded.peakViewers);
  useEffect(() => {
    peakViewersRef.current = peakViewers;
  }, [peakViewers]);
  // Live likes state (synced from details and socket)
  const [liveLikes, setLiveLikes] = useState<number>(
    typeof streamEntity?.likes === "number"
      ? (streamEntity?.likes as number)
      : typeof (streamEntity as any)?.likesCount === "number"
      ? ((streamEntity as any)?.likesCount as number)
      : 0
  );
  // Mirror into ref for debounced like updates
  useEffect(() => {
    liveLikesRef.current = liveLikes;
  }, [liveLikes]);
  useEffect(() => {
    const nextLikes =
      (typeof streamEntity?.likes === "number"
        ? streamEntity?.likes
        : undefined) ??
      (typeof (streamEntity as any)?.likesCount === "number"
        ? (streamEntity as any)?.likesCount
        : undefined);
    if (typeof nextLikes === "number") setLiveLikes(nextLikes);
  }, [streamEntity?.likes, (streamEntity as any)?.likesCount]);
  // Seed initial viewers/peak from stream details once per stream
  const seededViewersRef = useRef<string | null>(null);
  useEffect(() => {
    if (!streamEntity) return;
    const sid = (streamEntity as any)?._id || streamId;
    if (!sid) return;
    if (seededViewersRef.current === sid) return;
    const init = seedViewerStats(streamEntity);
    setLiveViewers(init.liveViewers);
    setPeakViewers(init.peakViewers);
    peakViewersRef.current = init.peakViewers;
    seededViewersRef.current = sid;
  }, [streamEntity, streamId]);

  // Optimistic gift echo: called on on-chain gift success
  const onGiftOptimistic = useCallback(
    ({ amount, message, voice, txHash }: { amount: number; message?: string; voice?: string; txHash?: string }) => {
      if (txHash) ownGiftHashesRef.current.add(String(txHash).toLowerCase());
      addLiveTip(amount);
      // The celebration the viewer just paid for plays now, on submission —
      // not when the backend has recorded it and echoed it back seconds
      // later. Their line is read out on the same beat, once.
      playGift({
        amount,
        message,
        selectedTier: tierFromAmount(amount).name,
        username: (user as any)?.displayName || (user as any)?.username || undefined,
        avatarImageUrl: user?.avatarImageUrl || undefined,
        address: user?.walletAddress || user?.address || undefined,
      }, true);
      speakTipMessage(message, voice);
      const address = ((user?.walletAddress || user?.address) as
        | string
        | undefined)?.toLowerCase();
      const id = `opt-tip-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
      addActivity({
        id,
        status: StreamActivityType.TIP,
        address,
        user: { displayName: (user as any)?.displayName, username: (user as any)?.username, avatarImageUrl: user?.avatarImageUrl },
        meta: { amount, message, transactionHash: txHash },
        optimistic: true,
      });
    },
    [user, addActivity, playGift, addLiveTip]
  );

  // Send a reaction via socket
  // The room hears at most one reaction from you every 350 ms: tapping is
  // applause and floats on your own screen every time, but the server keeps
  // 30 per 10 s and drops the rest, so more only wasted the socket.
  const liveLikeTotal = useLiveLikes(streamId);
  const lastReactionSentRef = useRef(0);
  const unsentTapsRef = useRef(0);
  const flushPrevious = useRef<{ type: ReactionType; send: () => void } | null>(null);
  const unsentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleSendReaction = useCallback((type: ReactionType) => {
    if (!streamId || !isLiveEffective || !isSignedIn || !connected) return;
    const now = Date.now();
    // Every tap counts toward the live's likes: the ones between two sends
    // ride along with the next, up to the limit the server holds too.
    if (flushPrevious.current && flushPrevious.current.type !== type) flushPrevious.current.send();
    unsentTapsRef.current += 1;
    const send = () => {
      if (unsentTimerRef.current) clearTimeout(unsentTimerRef.current);
      unsentTimerRef.current = null;
      flushPrevious.current = null;
      const taps = Math.min(6, unsentTapsRef.current);
      unsentTapsRef.current = 0;
      if (!taps) return;
      lastReactionSentRef.current = Date.now();
      // Render the room echo once, with the sender's server-resolved badge weight.
      socketEmitAuthed(LivestreamEvents.StreamReaction as any, { streamId, reactionType: type, taps });
    };
    flushPrevious.current = { type, send };
    const wait = 350 - (now - lastReactionSentRef.current);
    if (wait <= 0) send();
    // The last taps of a run go out once the gap has passed, so none are lost.
    else if (!unsentTimerRef.current) unsentTimerRef.current = setTimeout(send, wait);
  }, [streamId, isLiveEffective, isSignedIn, connected, socketEmitAuthed]);
  useEffect(() => () => {
    if (unsentTimerRef.current) clearTimeout(unsentTimerRef.current);
    unsentTimerRef.current = null;
    unsentTapsRef.current = 0;
    flushPrevious.current = null;
  }, [streamId]);

  // First-load redirect: if not ended and current user is owner, go to LiveProducer
  // Uses isOwner from streamEntity (set by backend) — no extra checkIfBroadcastOwner call needed
  const redirectCheckedRef = useRef(false);
  useEffect(() => {
    if (redirectCheckedRef.current) return;
    if (streamLoading) return;
    if (!streamEntity) return;
    redirectCheckedRef.current = true;
    const status = String(streamEntity.status || "").toUpperCase();
    if (status === "ENDED") {
      setOwnerStatus("viewer");
      return;
    }
    const isOwner = (streamEntity as any)?.isOwner === true;
    if (isOwner) {
      setOwnerStatus("owner");
      if (streamEntity.provider === "external") return;
      // Already on air, so another device is publishing it (a computer, most
      // often). Watch it here like a viewer, with chat; stream settings stay
      // on the broadcasting device. Opening the producer would start a second
      // publisher on the same key and knock the real one off air.
      if (embedded || status === "LIVE") return;
      navigation.replace(ScreenNames.LiveProducer as any, {
        streamId: streamEntity._id || streamId,
        tokenId: streamEntity.tokenId,
      });
    } else {
      setOwnerStatus("viewer");
    }
  }, [streamLoading, streamEntity, navigation, streamId, embedded]);

  // Reactions are the POST's, exactly as on the feed card and on web: the
  // same nine, the same counts, the same shared overlay. The heart used to
  // post to /api/live/:id/like — a counter on the stream document nothing
  // else reads — so a like here never showed anywhere else, and never showed
  // as pressed after a reload.
  // The feed card already holds the post, so its tokenId is known before the
  // stream request comes back — and it is the only source for a stream whose
  // details omit it.
  const postTokenId =
    streamEntity?.tokenId ?? tokenId ?? (nftProp as any)?.tokenId ?? null;
  const postReactions = useLivePostReactions({
    tokenId: postTokenId,
    userAddress: (user?.walletAddress || user?.address || "").toLowerCase() || undefined,
    requireAuth,
    onError: () => toastError(t("feedCard.reactionFailed")),
  });
  // A reaction on a live post is a post reaction, allowed whenever the post
  // exists — an ended stream is still a post, exactly as on web.
  const postHeart = useAppPrefs().postHeart || isLiveEffective;
  const lastHeartAt = useRef(0);
  const handleLiveLike = useCallback(() => {
    lastHeartAt.current = Date.now();
    requireAuth(() => {
      // The thumb floats the moment it is tapped, the way a tip's celebration
      // plays on submission. The room's copy still rides the socket echo, but
      // it is no longer the ONLY source: a viewer whose socket had dropped, or
      // who was never in the room, tapped and saw nothing at all.
      launchReaction(postHeart ? 'HEART' : 'LIKE', liveReactionWeight);
      if (streamId && isLiveEffective) bumpLiveLikes(streamId, liveReactionWeight);
      handleSendReaction(postHeart ? 'HEART' : 'LIKE');
    });
    // Tapping again is applause, never an unlike: the post's like is cast on
    // the first tap and kept. Taking it back is the hold strip's Unlike.
    if (!postReactions.isLiked) postReactions.react(postHeart ? "love" : "like");
  }, [postHeart, streamId, isLiveEffective, postReactions, requireAuth, handleSendReaction, launchReaction, liveReactionWeight]);

  // The hold strip's Unlike: the only way a live's like comes off.
  const handleLiveUnlike = useCallback(() => {
    const mine = postReactions.myReaction;
    if (mine) postReactions.react(mine);
  }, [postReactions]);

  // The long-press strip. It used to go straight to the socket and nowhere
  // else: the sender's own echo is dropped (see the reaction listener), so the
  // tap floated nothing, and with the socket down it did nothing at all. Now
  // it plays locally like the thumb does, reaches the room, and lands on the
  // post where the strip has a post reaction to match.
  const handleStripReaction = useCallback((type: ReactionType) => {
    requireAuth(() => {
      launchReaction(type, liveReactionWeight);
      if (streamId && isLiveEffective) bumpLiveLikes(streamId, liveReactionWeight);
      handleSendReaction(type);
    });
    const post = STRIP_TO_POST_REACTION[type];
    // react() toggles, so casting the reaction already worn would take it off.
    if (post && postReactions.myReaction !== post) postReactions.react(post);
  }, [postReactions, requireAuth, handleSendReaction, launchReaction, liveReactionWeight, streamId, isLiveEffective]);

  const sharePost = postReactions.post as Record<string, any>;
  const originalId = sharePost?.isQuotePost && !sharePost.quoteRevoked && !sharePost.quotedPost?.unavailable
    ? sharePost.quotedTokenId : undefined;
  const shareSlug = sharePost?.articleSlug ?? (streamEntity as { articleSlug?: string } | null)?.articleSlug;
  const shareVisibility = sharePost?.visibility ?? streamEntity?.visibility;
  const sharePublic = !shareVisibility || shareVisibility === "public";

  // The phone's own share sheet, now the "Share link" row of the drawer below.
  const handleNativeShare = useCallback(async () => {
    const postId = streamEntity?.tokenId ?? tokenId ?? streamId;
    if (postId == null) return;
    const url = withLiveShareRef(ShareLinks.stream(postId, shareSlug), sharePublic);
    // The same words the link preview uses (riftn-web server/live-share-copy.js):
    // a stream on air invites people to watch it live, a finished one with a
    // recording points at the replay.
    const name = String(creator?.displayName || creator?.username || "").trim();
    const intro = !name ? ""
      : isLiveEffective ? t("live.shareLive", { name, title: resolvedTitle })
      : replayUrl ? t("live.shareReplay", { name })
      : "";
    const message = intro
      ? `${intro}\n${url}`
      : t("copy.f6f435c8cbc6", { defaultValue: "Check out this stream {{value1}}", value1: url });
    await shareProfile(url, message, "live");
  }, [streamEntity?.tokenId, streamId, tokenId, t, creator?.displayName, creator?.username, isLiveEffective, replayUrl, resolvedTitle, sharePublic, shareSlug]);

  // Share opens the post's share drawer, as on a feed card: repost to your
  // profile, quote, send it in a message, copy the link, or the phone's own
  // sheet. Watching carries on underneath. A stream with no post id yet (just
  // started, details still loading) has nothing to repost, so it goes
  // straight to the phone's sheet as before.
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [showShareToDm, setShowShareToDm] = useState(false);
  const sharePostId = postTokenId != null && /^\d+$/.test(String(postTokenId)) ? Number(postTokenId) : null;
  const handleShare = useCallback(() => {
    if (sharePostId == null) {
      void handleNativeShare();
      return;
    }
    setShowShareSheet(true);
  }, [sharePostId, handleNativeShare]);

  const viewerAddress = (user?.walletAddress || user?.address || "").toLowerCase();
  const canShareToPublicChat = sharePublic && (isLiveEffective || !!replayUrl)
    && !videoNeedsAccess(sharePost) && !videoNeedsAccess(streamEntity ?? {}) && !videoNeedsAccess(nftProp ?? {});
  const streamMoment = canShareToPublicChat && sharePostId !== null && sharePostId > 0 && Number.isSafeInteger(sharePostId) && isFree
    && canShareToMoment({ ...sharePost, postType: "live", stream: streamEntity })
    ? () => requireAuth(() => openPostMoment(sharePostId, { ...sharePost, postType: "live", stream: streamEntity }))
    : undefined;
  const shareIsOwn = !!viewerAddress && String(sharePost?.minter || "").toLowerCase() === viewerAddress;
  const { data: linkCopyCount = 0 } = usePostLinkCopyCount(sharePostId);
  const trackLinkCopy = useTrackPostLinkCopy();

  const handleRepost = useCallback((next: boolean) => {
    if (sharePostId == null) return;
    const key = postReactions.engagementKey;
    const wasReposted = !!postReactions.isReposted;
    const prevCount = Number(postReactions.repostCount) || 0;
    const run = () => {
      applyEngagement(key, {
        isReposted: next,
        repostCount: next ? prevCount + 1 : Math.max(0, prevCount - 1),
      });
      if (next) toastSuccess(t("toasts.reposted"));
      const rollback = () => {
        revertEngagement(key, { isReposted: wasReposted, repostCount: prevCount });
        toastError(next ? t("copy.7527dc6722fc", { defaultValue: "Couldn't repost" }) : t("copy.06f3a3e5ca20", { defaultValue: "Couldn't remove repost" }));
      };
      toggleRepost(sharePostId)
        .then((res) => {
          if (isFailedResponse(res)) {
            rollback();
            return;
          }
          if (typeof res?.reposted === "boolean" && res.reposted !== next) {
            applyEngagement(key, { isReposted: res.reposted, repostCount: prevCount });
          }
        })
        .catch(rollback);
    };
    requireAuth(run);
  }, [sharePostId, postReactions.engagementKey, postReactions.isReposted, postReactions.repostCount, requireAuth, t]);

  const quoteId = quoteTargetId(sharePostId, sharePublic, sharePost?.quotePolicy, shareIsOwn);
  const handleQuote = useCallback(() => {
    if (quoteId == null) return;
    requireAuth(() => {
      navigation.navigate(ScreenNames.Upload as any, {
        quotedTokenId: quoteId,
        quotedPost: sharePost ? { ...sharePost, tokenId: quoteId } : undefined,
      });
    });
  }, [quoteId, sharePost, requireAuth, navigation]);

  const handleCopyLink = useCallback(() => {
    if (sharePostId == null) return;
    copyToClipboard(withLiveShareRef(ShareLinks.stream(sharePostId, shareSlug), sharePublic));
    toastSuccess(t("postOptions.linkCopied"));
    // A copy is a share: it counts once per actor per post, next to reposts.
    trackLinkCopy(sharePostId, viewerAddress, linkCopyCount);
  }, [sharePostId, sharePublic, shareSlug, t, trackLinkCopy, viewerAddress, linkCopyCount]);

  // Sound. A stream is opened on purpose, so it starts audible whether or not
  // the user has silenced the feed. The player used to seed itself from the
  // feed's shared mute cache, and with its own top row hidden behind
  // `hideTopControls` and no mute button in the header, a viewer who had
  // ever muted a feed card got a silent stream and nothing to press.
  const [isMuted, setIsMuted] = useState(() => restoredFromMini?.muted ?? embedded);
  const playbackMuted = isMuted || onScreen || clipPreviewing;

  // Muting the stream mutes the tip readings with it. They are spoken by the
  // phone's speech engine, so the player's own volume does not reach them; a
  // viewer who muted a stream in a quiet room would otherwise have tip
  // messages read out loud at them.
  useEffect(() => {
    setTipTtsEnabled(!playbackMuted);
    if (playbackMuted) stopGiftSounds();
  }, [playbackMuted]);
  // Leaving the live also ends the tip being read. A minimised live plays on,
  // so its reading may finish.
  useEffect(() => () => { if (!getLiveMini()) stopTipTts(); }, []);
  const giftVolume = useCallback(() => (playbackMuted ? 0 : 1), [playbackMuted]);
  const toggleMute = useCallback(() => setIsMuted((m) => !m), []);

  /*
   * The live picture, over WebRTC where that is possible.
   *
   * The self-hosted ingest remuxes rather than transcodes, so its HLS ladder
   * carries the Opus audio the broadcaster published — which Android decodes
   * and Apple does not, at any layer. An iPhone's HLS therefore comes from the
   * AAC copy the server makes on demand (see hlsUrlFor), and WebRTC stays the
   * first choice here for its latency. It is also the one the web app has
   * always preferred on this screen.
   *
   * Gated exactly like the URL above: a stream this viewer has not unlocked
   * never opens a session, so the paywall cannot be stepped around by changing
   * transport. Any failure — no route, a hostile network, a stream that is not
   * really on air — falls straight back to the HLS ladder.
   */
  /*
   * Pause, rewind and back-to-live. The server keeps the last few minutes of
   * every live, which the HLS player can move about in. WebRTC (iPhone) keeps
   * nothing behind the edge, so a pause or a rewind there swaps to HLS and
   * opens it at the same spot; back to live swaps WebRTC back in.
   */
  const liveControlRef = useRef<LiveControl | null>(null);
  const [liveStart, setLiveStart] = useState<LiveStart | null>(null);
  const timeshiftedRef = useRef(false);
  timeshiftedRef.current = timeshifted;
  // Back at live on HLS, with WebRTC opening out of sight to take over.
  const [rejoining, setRejoining] = useState(false);
  // WebRTC's last frame, held on screen until HLS shows the older moment.
  const [heldPicture, setHeldPicture] = useState<MediaStream | null>(null);
  // A finger is on the timeline: HLS loads ahead of the jump.
  const [warmHls, setWarmHls] = useState(false);
  const whepOnRef = useRef(false);
  const whepStreamRef = useRef<MediaStream | null>(null);
  const timeshiftOnRef = useRef(false);
  timeshiftOnRef.current = isLiveEffective && !isEndedEffective && !isPlayingReplay && !isPausedEffective && !!isPlayable;
  const startedAtRef = useRef<number | null>(null);
  startedAtRef.current = startedAtDate?.getTime() ?? null;
  const timeshift = useMemo(() => createLiveTimeshift({
    live: () => timeshiftOnRef.current,
    control: () => liveControlRef.current,
    onWebRtc: () => whepOnRef.current,
    windowSec: () => windowForAge(startedAtRef.current == null ? null : (Date.now() - startedAtRef.current) / 1000),
    toHls: (paused, behind) => {
      whepOnRef.current = false;
      timeshiftedRef.current = true;
      setHeldPicture(whepStreamRef.current);
      setLiveStart({ paused, behind, at: Date.now() });
      setTimeshifted(true);
    },
    stayOnHls: () => setRejoining(false),
    backToWebRtc: () => { if (timeshiftedRef.current) setRejoining(true); },
    prepare: () => { if (whepOnRef.current) setWarmHls(true); },
  }), []);
  useEffect(() => timeshift.dispose, [timeshift]);
  useEffect(() => {
    if (!warmHls) return;
    const timer = setTimeout(() => setWarmHls(false), WARM_HLS_MS);
    return () => clearTimeout(timer);
  }, [warmHls]);
  useEffect(() => {
    if (!heldPicture) return;
    const since = Date.now();
    const timer = setInterval(() => {
      const there = liveControlRef.current?.settled() && !timeshift.snapshot()?.loading;
      if (there || Date.now() - since > HELD_PICTURE_MAX_MS) setHeldPicture(null);
    }, 100);
    return () => clearInterval(timer);
  }, [heldPicture, timeshift]);

  const iosLiveUrl = Platform.OS === "ios" && isSignedIn && isLiveEffective && !isEndedEffective
    && !isPlayingReplay ? effectiveVideoUrl : null;
  // Take over a running feed player for the room. Decide when the source
  // arrives so a later change in the preview cannot switch transports.
  const keepSharedHls = useMemo(() => isSharedLivePlayerPlaying(iosLiveUrl), [iosLiveUrl]);
  // AVPlayer can refuse the self-hosted HLS outright (a 1080p60 copy with no
  // smaller rendition), failing again on every reload. Once it has, this live
  // goes to WebRTC instead, even when the feed's HLS player was handed over.
  const [hlsTroubleUrl, setHlsTroubleUrl] = useState<string | null>(null);
  const onHlsTrouble = useCallback(() => {
    if (lightOn) {
      lightRetryRef.current.failed();
      setReadyLight(null);
    }
    else if (Platform.OS === "ios" && iosLiveUrl) setHlsTroubleUrl(iosLiveUrl);
  }, [iosLiveUrl, lightOn, lightUrl]);
  const hlsFailedHere = !!iosLiveUrl && hlsTroubleUrl === iosLiveUrl;
  // An encoder that sends a keyframe every four seconds or more (OBS on
  // "auto") leaves WebRTC waiting that long for a picture, with HLS only
  // tried after the wait runs out. The server knows the gap: on such a live
  // HLS goes first. Decided before WebRTC has a picture and then kept, so a
  // late answer never takes a playing picture away.
  const slowKeyframeSec = useSlowLiveKeyframes(
    Platform.OS === "ios" && isLiveEffective && !isEndedEffective && !isPlayingReplay
      && streamEntity?.provider === "mediamtx" ? streamId : null,
  );
  const whepPicturedRef = useRef(false);
  const [skipWhepFor, setSkipWhepFor] = useState<string | null>(null);
  useEffect(() => {
    whepPicturedRef.current = false;
  }, [streamId]);
  useEffect(() => {
    if (slowKeyframeSec == null || !streamId || whepPicturedRef.current) return;
    liveViewerFellBack("slow keyframes", slowKeyframeSec);
    setSkipWhepFor(streamId);
  }, [slowKeyframeSec, streamId]);
  const skipWhep = !!streamId && skipWhepFor === streamId;
  const whepLive = useWhepStream({
    // HLS is playing already while WebRTC comes back: nothing to hurry for.
    standbyReady: () => !rejoining && !hlsFailedHere && isSharedLiveReady(iosLiveUrl),
    // Android plays this same HLS ladder in the home card. Prefer that proven
    // path here too: an attached WHEP track can negotiate without rendering a
    // frame, leaving the viewer black while the feed keeps playing.
    // A big event skips it on every platform: one WebRTC session per viewer
    // is the cost that mode exists to avoid.
    enabled: !external && Platform.OS !== "android" && isPlayable && isLiveEffective && !isPlayingReplay && (!timeshifted || rejoining)
      // The light copy carries AAC, which WebRTC cannot; it plays over HLS.
      && !lightOn
      && ((!keepSharedHls && !(restoredMiniPlaying && restoredFromMini?.url === effectiveVideoUrl)) || hlsFailedHere)
      // Slow keyframes: HLS first, unless AVPlayer has refused it here.
      && (!skipWhep || hlsFailedHere)
      && !bigEvent,
    focused: viewerFocused,
    stream: { playbackId, provider: streamEntity?.provider },
    muted: playbackMuted || rejoining,
    paused: isPausedEffective || refreshingPlayback,
    canFloat: () => {
      const mini = buildMiniRef.current();
      return !!mini && !mini.paused && !isMutedRef.current && !onScreenRef.current;
    },
    onFloatRefused: () => {
      const mini = buildMiniRef.current();
      if (mini && whepOnRef.current && !mini.paused && !isMutedRef.current) openLiveMini({ ...mini, mode: "away", release: null });
    },
  });
  hasPictureRef.current = () => whepLive.hasPicture
    || isSharedLivePlayerPlaying(effectiveVideoUrl) || isSharedLivePlayerPlaying(iosLiveUrl);
  // Time to the first picture of this room, whichever transport shows it.
  // The room's id often arrives after the screen has opened; only a swipe to
  // a different room starts the clock again.
  const clockRoomRef = useRef<string | null>(null);
  useEffect(() => {
    if (!viewerFocused) return;
    liveViewerOpened();
    return liveViewerClosed;
  }, [viewerFocused]);
  useEffect(() => {
    if (!streamId) return;
    if (viewerFocused && clockRoomRef.current && clockRoomRef.current !== streamId) liveViewerOpened();
    clockRoomRef.current = streamId;
  }, [streamId, viewerFocused]);
  useEffect(() => {
    if (keepSharedHls) liveViewerHandedOver();
  }, [keepSharedHls]);
  useEffect(() => {
    if (!whepLive.hasPicture) return;
    whepPicturedRef.current = true;
    liveFirstPicture("webrtc");
  }, [whepLive.hasPicture]);
  // WebRTC froze after it had shown the live: one interruption, like an HLS stall.
  useEffect(() => {
    if (whepLive.failed && whepPicturedRef.current) noteStall.current();
  }, [whepLive.failed]);
  useEffect(() => {
    if (!rejoining) return;
    if (whepLive.hasPicture) {
      setTimeshifted(false);
      setLiveStart(null);
      setHeldPicture(null);
      setRejoining(false);
    } else if (!whepLive.stream && !whepLive.pending && !whepLive.suspended) {
      // No WebRTC this time. HLS is already playing live: stay on it.
      setRejoining(false);
    }
  }, [rejoining, whepLive.hasPicture, whepLive.stream, whepLive.pending, whepLive.suspended]);
  // Give AVPlayer a head start on the AAC ladder, without starting playback.
  // VideoArea acquires this same player if WebRTC gives up. If WebRTC shows a
  // frame, release the standby.
  useSharedLivePlayer(!isPausedEffective && !refreshingPlayback
    && (whepLive.pending || (whepLive.stream && !whepLive.hasPicture) || warmHls) ? iosLiveUrl : null);

  /*
   * Minimise: the live keeps playing in a small window (or the listen bar)
   * while you use the rest of the app, and the audience seat goes with it so
   * the creator never sees a leave and a join. Only a live on air: a replay
   * or an ended stream just closes.
   */
  const canMinimise = !embedded && !!streamId && !!effectiveVideoUrl && isPlayable && isLiveEffective && !isPausedEffective && !isEndedEffective && !isPlayingReplay;
  const buildMini = (): Omit<LiveMini, "float" | "release"> | null => {
    if (!canMinimise || !streamId || !effectiveVideoUrl) return null;
    const handle = (creator?.username as string | undefined) || "";
    return {
      streamId,
      // A weak line that needed the light copy here needs it there too; the
      // small window keeps asking for it.
      url: effectiveVideoUrl,
      otherUrl: lightOn ? buildHlsFromPlayback(playbackId, streamEntity?.provider) : lightPick === "source" ? null : lightUrl,
      title: resolvedTitle,
      host: handle ? `@${handle}` : ((creator?.displayName as string | undefined) || ""),
      avatar: getAvatarUrl(creator?.avatarImageUrl) || undefined,
      params: { streamId, tokenId: (streamEntity?.tokenId as any) ?? tokenId, isLive: true },
      mode: "video",
      muted: isMuted,
      paused: !!timeshift.snapshot()?.paused,
      countsAsViewer: !!isSignedIn && ownerStatus === "viewer",
      // On iPhone the small window's HLS copy can take a while (or never) to
      // show a picture: let it use WebRTC, from the start if the viewer did.
      webrtc: Platform.OS === "ios" && !bigEvent ? { playbackId, provider: streamEntity?.provider } : null,
      webrtcOnScreen: whepOnRef.current,
    };
  };
  const buildMiniRef = useRef(buildMini);
  buildMiniRef.current = buildMini;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const handOffToMini = useCallback((float: boolean) => {
    const mini = buildMiniRef.current();
    if (!mini) return false;
    const seat = releasePresenceRef.current;
    releasePresenceRef.current = null;
    didLeaveRef.current = true;
    joinStreamSentKeyRef.current = null;
    openLiveMini({ ...mini, float, release: seat });
    return true;
  }, []);
  const minimise = useCallback((float: boolean) => {
    if (!handOffToMini(float)) return;
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate(ScreenNames.App);
  }, [navigation, handOffToMini]);
  const openAudienceProfile = useCallback((identifier: string) => {
    if (!navigation.isFocused()) return;
    if (!embedded && handOffToMini(false)) {
      // A profile in the navigation stack shares the mini-player's window.
      // Replace the full viewer so it releases its playback and keeps the seat.
      navigation.replace(ScreenNames.LiveAttendeeProfile, { identifier });
    } else {
      showUserProfile(identifier);
    }
  }, [navigation, handOffToMini, showUserProfile, embedded]);
  // Someone in a ranking on the picture: their profile, with the stream kept playing.
  const openRanked = useCallback((user: { username?: string; address?: string }) => {
    const identifier = user.username || user.address;
    if (identifier) openAudienceProfile(identifier);
  }, [openAudienceProfile]);
  const streamEffects = useStreamEffects();
  const minimiseLive = useCallback(() => minimise(false), [minimise]);
  const floatLive = useCallback(() => minimise(true), [minimise]);
  whepStreamRef.current = rejoining ? null : whepLive.stream;
  whepOnRef.current = !!whepStreamRef.current;

  const progress = useSharedValue(0);
  const scrubbingRef = useRef(false);
  const seekRef = useRef<((ratio: number) => void) | null>(null);
  const toggleReplayRef = useRef<(() => void) | null>(null);
  const [replayDurationMs, setReplayDurationMs] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  // The overlay uses the replay's actual playhead while the viewer previews a seek.
  const replayPositionRef = useRef(0);
  useEffect(() => {
    replayPositionRef.current = 0;
    progress.value = 0;
    setReplayDurationMs(0);
    setReplayPlaying(false);
  }, [replayUrl, progress]);
  const handleReplayReady = useCallback((durationMs: number) => {
    if (Number.isFinite(durationMs) && durationMs > 0) setReplayDurationMs(durationMs);
  }, []);
  const handleProgress = useCallback((positionMs: number, durationMs: number) => {
    replayPositionRef.current = positionMs;
    if (positionMs > 0) setReplayRuns(true);
    if (!Number.isFinite(durationMs) || durationMs <= 0) return;
    setReplayDurationMs(durationMs);
    if (!scrubbingRef.current) progress.value = getProgressRatio(positionMs, durationMs);
  }, [progress]);
  const handleScrubbingChange = useCallback((scrubbing: boolean) => {
    scrubbingRef.current = scrubbing;
  }, []);
  const handleSeek = useCallback((ratio: number) => {
    seekRef.current?.(ratio);
  }, []);
  // The timeline at the foot (replay scrubber or live timeshift) sits clear of
  // the home bar swipe (ViewerScrubBar); the room above it moves up with it.
  // A post that says it is over opens laid out as the replay it will be: the
  // message box stood low until the stream had loaded, then jumped up.
  const replayPending = !replayUrl && !isLiveEffective && (streamEntity ? isPlayable && isEndedEffective && (!replayState || replayState.phase === "pending") : opensAsReplay(props));
  const replayLayout = isPlayingReplay || replayPending;
  const hasTimeline = replayPending || isPlayable && (isPlayingReplay || (isLiveEffective && !isEndedEffective && !isPausedEffective));
  const timelineGap = hasTimeline ? bottomGestureGap(insets.bottom) : 0;
  // A replay's bar is the tall one (a whole thumb, lifted a little further):
  // the room above it climbs by the same amount.
  const tallTimeline = hasTimeline && replayLayout;
  const timelineLift = tallTimeline
    ? (timelineGap ? timelineGap + TALL_BAR_EXTRA_LIFT : 0) + TALL_BAR_EXTRA_HEIGHT
    : timelineGap;
  // The clock's row is kept from the start: the chat and the box jumped up
  // when the replay's length arrived.
  const bottomPadding = (replayLayout ? EDGE + 26 : LIVE_BAR_HEIGHT + 2) + timelineLift;
  const liveRoom = isLiveEffective && !isEndedEffective && !isPlayingReplay;
  const jumpReplay = useCallback((seconds: number) => {
    if (scrubbingRef.current || replayDurationMs <= 0) return;
    handleSeek(getProgressRatio(progress.value * replayDurationMs + seconds * 1000, replayDurationMs));
  }, [handleSeek, progress, replayDurationMs]);
  const toggleReplay = useCallback(() => toggleReplayRef.current?.(), []);

  /**
   * Tapping the open picture clears or restores the controls. With no other
   * room to browse, a swipe on the picture can also clear or restore them.
   */
  const [chromeHidden, setChromeHidden] = useState(props.startWithControlsHidden === true);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const liveTimeshiftTag = useMemo(() => <LiveTimeshiftTag timeshift={timeshift} />, [timeshift]);
  const chromeOpacity = useSharedValue(chromeHidden ? 0 : 1);
  useEffect(() => {
    chromeOpacity.value = withTiming(chromeHidden ? 0 : 1, { duration: 220 });
  }, [chromeHidden, chromeOpacity]);
  const chromeStyle = useAnimatedStyle(() => ({ opacity: chromeOpacity.value }));
  const hideStart = useSharedValue({ x: 0, y: 0 });
  // A tap on the picture while typing only puts the keyboard away; clearing
  // the screen as well took the message box with it.
  const clearOrCloseKeys = useCallback(() => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else setChromeHidden(true);
  }, []);
  // With nothing else to browse, a swipe down on a replay closes it, the way
  // a photo or a Short closes.
  const closeReplay = useCallback(() => {
    if (!navigation.isFocused()) return;
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate(ScreenNames.App);
  }, [navigation]);
  const onSwipeDown = useCallback(() => {
    if (isPlayingReplay && !Keyboard.isVisible()) closeReplay();
    else clearOrCloseKeys();
  }, [isPlayingReplay, closeReplay, clearOrCloseKeys]);
  const makeReplayClosePan = useCallback(() => Gesture.Pan().maxPointers(1)
    .activeOffsetY(LIVE_DRAG_CLAIM)
    .failOffsetX([-LIVE_DRAG_CLAIM, LIVE_DRAG_CLAIM])
    .onEnd((e, success) => {
      "worklet";
      if (success && e.translationY > LIVE_HIDE_SWIPE && e.translationY > Math.abs(e.translationX)) runOnJS(closeReplay)();
    }), [closeReplay]);
  // The iPhone back swipe: a drag in from the left edge closes the viewer.
  // The screen is a transparent modal, which has no edge swipe of its own.
  const addEdgeClose = useCallback((gesture: ReturnType<typeof Gesture.Race>) => {
    if (Platform.OS !== "ios") return gesture;
    const edge = Gesture.Pan().maxPointers(1)
      .hitSlop({ left: 0, width: LIVE_EDGE_WIDTH })
      .activeOffsetX(LIVE_DRAG_CLAIM)
      .failOffsetY([-LIVE_DRAG_CLAIM * 2, LIVE_DRAG_CLAIM * 2])
      .onEnd((e, success) => {
        "worklet";
        if (success && (e.translationX > LIVE_EDGE_CLOSE || e.velocityX > 600)) runOnJS(closeReplay)();
      });
    return Gesture.Race(edge, gesture);
  }, [closeReplay]);
  const hidePan = useMemo(
    () =>
      Gesture.Pan()
        .manualActivation(true)
        .onTouchesDown((e) => {
          "worklet";
          if (e.numberOfTouches !== 1) return;
          hideStart.value = { x: e.allTouches[0]?.x ?? 0, y: e.allTouches[0]?.y ?? 0 };
        })
        .onTouchesMove((e, state) => {
          "worklet";
          const touch = e.allTouches[0];
          if (!touch || e.numberOfTouches !== 1) return;
          const dy = touch.y - hideStart.value.y;
          const dx = Math.abs(touch.x - hideStart.value.x);
          // Anything but a downward drag stays with the chat list and buttons.
          if (dy < -LIVE_DRAG_RELEASE || dx > Math.abs(dy) + LIVE_DRAG_RELEASE) {
            state.fail();
            return;
          }
          if (dy > LIVE_DRAG_CLAIM && dy > dx) state.activate();
        })
        .onEnd((e, success) => {
          "worklet";
          if (success && e.translationY > LIVE_HIDE_SWIPE && e.translationY > Math.abs(e.translationX)) {
            runOnJS(onSwipeDown)();
          }
        }),
    [hideStart, onSwipeDown],
  );
  // Lives and replays, signed in or not. Only your own broadcast on air stays put.
  const browseLive = !embedded && !!streamId && (isLiveEffective ? ownerStatus !== "owner" : isEndedEffective || isPlayingReplay);
  const { data: broadcasts } = useQuery({
    ...liveStreamsQuery,
    enabled: browseLive,
    refetchInterval: browseLive ? 60_000 : false,
  });
  const blocksVersion = useBlockedAuthorsVersion();
  const rooms = useMemo(
    () => swipeRooms(liveStreamRows(broadcasts), isAuthorBlocked),
    [broadcasts, blocksVersion],
  );
  const roomIndex = rooms.findIndex((room) => room.streamId === streamId);
  // The lives that can stand beside this one: only from an open live on air.
  const { onWatchTwo } = props;
  const [pickingSecond, setPickingSecond] = useState(false);
  const viewerWallet = user?.walletAddress || user?.address;
  const duoLives = useMemo(
    () => (onWatchTwo && isSignedIn && canMinimise && ownerStatus !== "owner" && rooms[roomIndex]?.isLive
      ? duoChoices(liveStreamRows(broadcasts), isAuthorBlocked, { streamId, viewer: viewerWallet })
      : []),
    // blocksVersion re-runs the filter when the block list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onWatchTwo, isSignedIn, canMinimise, ownerStatus, rooms, roomIndex, broadcasts, blocksVersion, streamId, viewerWallet],
  );
  const [landscape, setLandscape] = useState(false);
  const { width, height } = useWindowDimensions();
  const availablePanelWidth = livePanelWidth(width, roomSize);
  const roomKey = String(streamId ?? tokenId ?? "");
  const [panelChoice, setPanelChoice] = useState<{ room: string; open: boolean } | null>(null);
  const panelOpen = showLivePanel(availablePanelWidth, liveRoom, roomKey, panelChoice);
  const togglePanel = () => setPanelChoice({ room: roomKey, open: !panelOpen });
  // Keep the side panel available on tablets. An on-air room starts over the
  // picture and has exactly one composer, whichever layout the viewer picks.
  const panelWidth = liveRoom && !panelOpen ? 0 : availablePanelWidth;
  const coverPortrait = !availablePanelWidth && !landscape && isLiveEffective && !isEndedEffective &&
    roomSize.width > 0 && roomSize.height > roomSize.width;
  const canSwitch = browseLive && !landscape && rooms.some((room) => room.streamId !== streamId);
  useEffect(() => {
    // The native modal's own downward drag otherwise competes with Previous.
    if (!embedded) navigation.setOptions({ gestureEnabled: !canSwitch });
  }, [canSwitch, navigation, embedded]);
  // Read the rooms above and below ahead of the swipe: their details and
  // their picture, so the next live opens on its own frame and starts at once.
  useEffect(() => {
    if (!canSwitch) return;
    const neighbours = [rooms[roomIndex + 1], rooms[roomIndex - 1]];
    for (const room of neighbours) {
      if (!room || room.streamId === streamId) continue;
      prefetchLiveStream(room.streamId);
      if (room.poster) void ExpoImage.prefetch(room.poster).catch(() => {});
    }
  }, [canSwitch, roomIndex, rooms, streamId]);
  const switching = useRef(false);
  // Nothing above or below: the picture gives a short bounce instead of wrapping round.
  const edgeBounce = useSharedValue(0);
  const edgeBounceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: edgeBounce.value }] }));
  const switchRoom = useCallback((direction: 1 | -1) => {
    if (!canSwitch || switching.current || !navigation.isFocused() || Keyboard.isVisible()) return;
    const index = liveSwipeNeighbour(rooms.length, roomIndex, direction);
    // Pulling down on the first one (nothing above it) closes the viewer.
    if (index === null && direction === -1) {
      closeReplay();
      return;
    }
    if (index === null) {
      edgeBounce.value = withSequence(
        withTiming(direction * -28, { duration: 120 }),
        withSpring(0, { damping: 30, stiffness: 220 }),
      );
      return;
    }
    switching.current = true;
    // Swap the room in place. Replacing the screen closed the whole sheet and
    // opened a new one, so Home flashed through between two lives.
    navigation.setParams({
      tokenId: undefined,
      streamKey: undefined,
      playbackId: undefined,
      nft: undefined,
      accessInfo: undefined,
      poster: undefined,
      title: undefined,
      description: undefined,
      minter: undefined,
      createdAt: undefined,
      ...rooms[index],
      swipeFrom: direction,
      startWithControlsHidden: chromeHidden,
    });
  }, [canSwitch, chromeHidden, closeReplay, edgeBounce, navigation, roomIndex, rooms]);
  // A one-time pointer to the swipe, the first time there is a next live.
  const [swipeHint, setSwipeHint] = useState(false);
  const hasNextRoom = canSwitch && roomIndex < rooms.length - 1;
  useEffect(() => {
    if (!hasNextRoom || chromeHidden) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    AsyncStorage.getItem(LIVE_SWIPE_HINT_KEY)
      .then((seen) => {
        if (!alive || seen) return;
        void AsyncStorage.setItem(LIVE_SWIPE_HINT_KEY, "1").catch(() => {});
        setSwipeHint(true);
        timer = setTimeout(() => setSwipeHint(false), 3500);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [hasNextRoom, chromeHidden]);

  const pictureInset = panelOpen ? panelWidth : 0;
  const pictureWidth = width - pictureInset;
  // Typing lifts the chat into the middle of the picture, so the paused mark
  // steps aside while the keyboard is up.
  const [keysUp, setKeysUp] = useState(false);
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, () => setKeysUp(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeysUp(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Subtitles, for the live this person is actually watching.
  const behindLive = useCallback(() => timeshift.snapshot()?.behind ?? 0, [timeshift]);
  const [payingCaptions, setPayingCaptions] = useState(false);
  const captionsOver = useCallback(() => { toastInfo(t("liveCaptions.over")); }, [t]);
  const captions = useLiveCaptions(streamId, !!isPlayable && isLiveEffective && !isEndedEffective && !isPausedEffective && !roomPreview, behindLive, user?.walletAddress ?? user?.address ?? null, captionsOver);
  const { offer: captionsOffer, ask: askCaptions, wanted: captionsWanted, on: captionsOn } = captions;
  const startCaptions = useCallback(() => {
    setPayingCaptions(false);
    if (captionsWanted) askCaptions();
    else setShowLiveCaptions(true);
  }, [captionsWanted, askCaptions]);
  const captionsKey = useMemo(
    () => (captionsOffer ? {
      on: captionsOn,
      onToggle: () => {
        if (captionsOn) return setShowLiveCaptions(false);
        requireAuth(() => {
          if (captionsOffer.busy) {
            toastInfo(t("liveCaptions.busy"));
            askCaptions();
          } else if (captionsOffer.leftSec > 0) startCaptions();
          else setPayingCaptions(true);
        });
      },
    } : null),
    [captionsOffer, captionsOn, askCaptions, startCaptions, requireAuth, t],
  );

  // No pause or skip buttons on the picture: one tap pauses or plays, a
  // double tap on the left or right of the middle jumps back or forward.
  // Taps above or below the middle still clear or restore the screen.
  const liveTaps = useLiveTapGestures({
    liveLike: streamId && isPlayable && isLiveEffective && !isPausedEffective && !roomPreview
      ? { streamId, like: handleLiveLike }
      : undefined,
    toggle: () => {
      if (!isPlayable) return;
      if (isPlayingReplay) toggleReplay();
      else timeshift.togglePlay();
    },
    jump: (side) => {
      if (!isPlayable) return false;
      if (isPlayingReplay) {
        if (replayDurationMs <= 0) return false;
        jumpReplay(side * SEEK_JUMP_SECONDS);
        return true;
      }
      return timeshift.jump(side * SEEK_JUMP_SECONDS);
    },
    onOutside: () => (chromeHidden ? setChromeHidden(false) : clearOrCloseKeys()),
  });
  // The two gesture surfaces have different origins. Use window coordinates
  // so a tap just above or below their seam lands in the same center zone.
  const onPictureTap = useCallback((x: number, y: number) => {
    if (Keyboard.isVisible()) return Keyboard.dismiss();
    // A thumb hammering the heart drifts up off the button. A tap in the band
    // just above the action bar, or right after a heart, is a missed heart,
    // not a request to clear the screen.
    if (!chromeHidden) {
      const barTop = height - bottomPadding - (barHeight ?? 56);
      if (!panelOpen && y >= barTop - HEART_SAFE_ZONE) return;
      if (Date.now() - lastHeartAt.current < HEART_SAFE_MS) return;
    }
    liveTaps.tap(x, y, pictureWidth, height);
  }, [chromeHidden, pictureWidth, height, bottomPadding, barHeight, panelOpen, liveTaps]);
  const makePictureTap = useCallback(() => Gesture.Tap().maxDistance(10)
    .onEnd((e, success) => {
      "worklet";
      if (success) runOnJS(onPictureTap)(e.absoluteX, e.absoluteY);
    }), [onPictureTap]);
  // Holding the picture opens the options drawer, where Clear screen lives.
  const onPictureHold = useCallback(() => {
    if (Keyboard.isVisible()) return Keyboard.dismiss();
    if (Date.now() - lastHeartAt.current < HEART_SAFE_MS) return;
    setShowOptionsMenu(true);
  }, []);
  const makePictureHold = useCallback(() => Gesture.LongPress().minDuration(400).maxDistance(10)
    .onStart(() => {
      "worklet";
      runOnJS(onPictureHold)();
    }), [onPictureHold]);
  const pictureGesture = useMemo(() => {
    const tap = Gesture.Race(makePictureHold(), makePictureTap());
    if (embedded) return Gesture.Race(tap);
    // A single live closes on a pull down too, the same as the first of several.
    if (!canSwitch) return addEdgeClose(isPlayingReplay || !landscape ? Gesture.Race(makeReplayClosePan(), tap) : Gesture.Race(tap));
    const pan = Gesture.Pan().maxPointers(1)
      .activeOffsetY([-LIVE_DRAG_CLAIM, LIVE_DRAG_CLAIM])
      .failOffsetX([-LIVE_DRAG_CLAIM, LIVE_DRAG_CLAIM])
      .onEnd((e, success) => {
        "worklet";
        const direction = liveSwipeDirection(e.translationX, e.translationY);
        if (success && direction) runOnJS(switchRoom)(direction);
      });
    return addEdgeClose(Gesture.Race(pan, tap));
  }, [embedded, canSwitch, makePictureTap, makePictureHold, switchRoom, isPlayingReplay, makeReplayClosePan, landscape, addEdgeClose]);
  const hideGesture = useMemo(() => addEdgeClose(Gesture.Race(hidePan, makePictureHold(), makePictureTap())), [hidePan, makePictureTap, makePictureHold, addEdgeClose]);

  // Rotate, only while cleared. The binary already ships expo-screen-orientation
  // (the old immersive mode used it); a failed lock just leaves the layout as is.
  useEffect(() => {
    if (embedded) return;
    const lock = landscape
      ? ScreenOrientation.OrientationLock.LANDSCAPE
      : ScreenOrientation.OrientationLock.PORTRAIT_UP;
    ScreenOrientation.lockAsync(lock).catch(() => {});
  }, [landscape, embedded]);
  useEffect(
    () => () => {
      if (embedded) return;
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      StatusBar.setHidden(false);
    },
    [embedded],
  );
  useEffect(() => {
    if (!embedded) StatusBar.setHidden(chromeHidden, "fade");
    if (!chromeHidden) setLandscape(false);
  }, [chromeHidden, embedded]);
  // Hardware back brings the chrome back before it leaves the stream.
  useEffect(() => {
    if (!chromeHidden) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setChromeHidden(false);
      return true;
    });
    return () => sub.remove();
  }, [chromeHidden]);

  const restoreGesture = useMemo(() => {
    const show = () => setChromeHidden(false);
    const swipeUp = Gesture.Pan()
      .activeOffsetY(-LIVE_DRAG_CLAIM)
      .failOffsetX([-30, 30])
      .onEnd((e) => {
        "worklet";
        if (e.translationY < -LIVE_HIDE_SWIPE) runOnJS(show)();
      });
    const tap = Gesture.Race(makePictureHold(), makePictureTap());
    return addEdgeClose(isPlayingReplay ? Gesture.Race(swipeUp, makeReplayClosePan(), tap) : Gesture.Race(swipeUp, tap));
  }, [isPlayingReplay, makeReplayClosePan, makePictureTap, makePictureHold, addEdgeClose]);

  // Who's here: host, top tippers, most active, and everyone watching.
  const [audienceOpen, setAudienceOpen] = useState(false);
  const { data: audience } = useLiveAudience(streamId, {
    open: audienceOpen,
    enabled: !chromeHidden || audienceOpen,
  });
  const audienceFaces = useMemo(
    () =>
      (audience?.here ?? []).slice(0, 3).map((a) => ({
        uri: getAvatarUrl(a.avatarImageUrl) || undefined,
        name: a.displayName || a.username || a.address || "?",
      })),
    [audience?.here],
  );

  // Gift modal state
  const [giftSubsOpen, setGiftSubsOpen] = useState(false);
  const giftCreatorAddress = String((streamEntity?.address as string) || (creator as any)?.walletAddress || (creator as any)?.address || "").toLowerCase();
  // Clip this moment: the sheet lives outside the options menu, which unmounts on select.
  const [clipOpen, setClipOpen] = useState(false);
  const [liveClip, setLiveClip] = useState<LiveClip | null>(null);
  const [clipStartError, setClipStartError] = useState<string | null>(null);
  const clipBusy = useRef(false);
  const clipMoment = (): ClipMoment => {
    if (isPlayingReplay) return { at: Math.round(replayPositionRef.current / 1000) };
    const behind = timeshift.snapshot()?.behind ?? 0;
    return behind > BEHIND_LIVE_SEC ? { behind: Math.round(behind) } : {};
  };
  const clipMomentRef = useRef(clipMoment);
  clipMomentRef.current = clipMoment;
  // A replay waits where the viewer left it while the clip plays in the sheet.
  const replayPlayingRef = useRef(false);
  replayPlayingRef.current = isPlayingReplay && replayPlaying;
  useEffect(() => {
    if (!clipPreviewing || !replayPlayingRef.current) return;
    toggleReplayRef.current?.();
    return () => { if (!replayPlayingRef.current) toggleReplayRef.current?.(); };
  }, [clipPreviewing]);
  const startClip = useCallback(() => {
    const id = (streamEntity?.tokenId as any) || (tokenId as any);
    if (!id) return;
    requireAuth?.(async () => {
      if (clipBusy.current) {
        setClipOpen(true);
        return;
      }
      clipBusy.current = true;
      setLiveClip(null);
      setClipStartError(null);
      setClipOpen(true);
      try {
        setLiveClip(await captureLiveClip(id, clipMomentRef.current()));
      } catch (e) {
        setClipStartError(errorLine(e, t("liveClips.failed", { defaultValue: "This clip could not be made." })));
      } finally {
        clipBusy.current = false;
      }
    });
  }, [streamEntity?.tokenId, tokenId, requireAuth, t]);
  // Channel points: the viewer's balance with this creator, and the rewards
  // they can spend it on. Only for a signed-in viewer of a stream on air.
  const pointsEnabled = !!streamId && isSignedIn && ownerStatus === "viewer" && isLiveEffective;
  const pointsQuery = useQuery({
    queryKey: ["live-points", streamId],
    queryFn: () => getMyStreamPoints(streamId!),
    enabled: pointsEnabled,
    refetchInterval: pointsEnabled ? 60_000 : false,
    staleTime: 30_000,
    retry: false,
  });
  const rewardsQuery = useQuery({
    queryKey: ["live-rewards", streamId],
    queryFn: () => getStreamRewards(streamId!),
    enabled: !!streamId && isLiveEffective,
    staleTime: 60_000,
    refetchInterval: isLiveEffective ? 60_000 : false,
  });
  const queryClient = useQueryClient();
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const pointsBalance = pointsEnabled && pointsQuery.data?.live ? pointsQuery.data.balance : null;
  const openRewards = useCallback(() => {
    void rewardsQuery.refetch();
    setRewardsOpen(true);
  }, [rewardsQuery]);
  const myAddress = String(user?.walletAddress || user?.address || "").toLowerCase();
  // A redemption is a line in the room; a creator editing rewards mid-stream refetches them.
  useEffect(() => {
    if (!streamId) return;
    const offReward = socketOn("stream.reward", (data: any) => {
      if (String(data?.streamId || "") !== String(streamId)) return;
      const r = data?.redemption;
      if (!r || typeof r.title !== "string") return;
      void queryClient.invalidateQueries({ queryKey: ["live-rewards", streamId] });
      addActivity({
        status: "SYSTEM",
        address: String(r.viewer?.address || "").toLowerCase(),
        user: r.viewer,
        meta: {
          kind: "reward",
          rewardTitle: String(r.title).slice(0, 60),
          content: String(r.text || "").slice(0, 200),
          username: r.viewer?.displayName || r.viewer?.username,
          avatarImageUrl: r.viewer?.avatarImageUrl,
        },
      });
    }) || (() => {});
    const offRewards = socketOn("stream.rewards.updated", (data: any) => {
      if (String(data?.streamId || "") === String(streamId)) void queryClient.invalidateQueries({ queryKey: ["live-rewards", streamId] });
    }) || (() => {});
    // One viewer gave another channel points: a line in the room.
    const offGift = socketOn("stream.points.gift", (data: any) => {
      if (String(data?.streamId || "") !== String(streamId)) return;
      const g = data?.gift;
      const amount = Math.round(Number(g?.amount) || 0);
      if (!g || amount <= 0) return;
      if (String(g.to?.address || "").toLowerCase() === myAddress) void queryClient.invalidateQueries({ queryKey: ["live-points", streamId] });
      addActivity({
        status: "SYSTEM",
        address: String(g.from?.address || "").toLowerCase(),
        user: g.from,
        meta: {
          kind: "pointsGift",
          pointsAmount: amount,
          recipientName: personName(g.to),
          username: g.from?.displayName || g.from?.username,
          avatarImageUrl: g.from?.avatarImageUrl,
        },
      });
    }) || (() => {});
    return () => { offReward(); offRewards(); offGift(); };
  }, [streamId, socketOn, addActivity, queryClient, myAddress]);
  const giving = rewardsQuery.data?.live && rewardsQuery.data.giving.enabled ? rewardsQuery.data.giving : null;
  const givingCreator = (rewardsQuery.data?.creator || "").toLowerCase();
  const [giveTarget, setGiveTarget] = useState<GiveTarget | null>(null);
  const [giveOpen, setGiveOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  // On iPhone, without the regular tip offer, a tip is paid with tip credits
  // bought through Apple.
  const showPurchaseOffer = usePurchaseOfferVisible();
  const creditTips = !showPurchaseOffer && RIFT_TIP_PURCHASES_AVAILABLE;
  const appTokensOn = useAppTokensEnabled();
  const handleGiftPress = useCallback(() => {
    if (!isLiveEffective) return;
    requireAuth?.(() => setGiftOpen(true));
  }, [isLiveEffective, requireAuth]);

  // Chat send handler
  // The stream's chat room, keyed by the post's tokenId — the room the web
  // app joins for the same post. Messages used to ride the livestream
  // gateway's own room and store, which no web client ever read: a phone
  // and a browser watching the same stream were in two different chats,
  // and the phone's had no avatars because that gateway sends none.
  const chatRoomId = postTokenId != null ? `stream:${postTokenId}` : undefined;
  const liveChat = useLiveChat(chatRoomId, { requireRoom: true });
  // Only a scene that shows the chat reads this, so nothing is mapped for anyone else.
  const chatOnPicture = usesFx(streamOverlay?.widgets);
  const overlayChat = useMemo(
    () => chatOnPicture
      ? liveChat.messages.filter((m) => m.messageType === "text" && !!m.content).slice(-12).map((m) => ({
        id: m._id,
        text: m.content,
        user: roomUser({ ...m.sender, avatarImageUrl: m.sender?.avatarUrl, address: m.senderAddress }),
      }))
      : undefined,
    [chatOnPicture, liveChat.messages],
  );
  // Drawn into the video they are part of the picture, and there is nothing here to switch off.
  const canToggleEffects = !!streamId && !!streamOverlay && streamOverlay.version > 0 && streamOverlay.renderIn === "app" && chatOnPicture && (isLiveEffective || isPlayingReplay);

  // A copied message link to this stream's chat: light the line up when it is
  // among the lines the room holds.
  const [linkLitId, flashLinkLine] = useLinkHighlight();
  useLinkedMessage(
    postTokenId != null ? `stream:${postTokenId}` : null,
    liveChat.messages.length > 0,
    (id) => {
      if (!liveChat.messages.some((m) => m._id === id)) return false;
      flashLinkLine(id);
      return true;
    },
  );

  // One list for the chat overlay: the room's messages, plus the join/gift/
  // system moments the livestream socket still carries.
  // Lines this viewer removed with "Delete for me", as in Public Chat.
  const hiddenLines = useHiddenLines(String(user?.walletAddress || user?.address || "").toLowerCase() || null);
  const chatActivities = useMemo<Activity[]>(() => {
    // One "joined" per viewer, and it is the FIRST one. The socket re-emits
    // JoinStream on every reconnect and every background/foreground, and
    // keeping the latest copy moved a viewer's arrival below the tip they
    // sent minutes earlier. Each reconnect also sends a LEFT first, so a LEFT
    // must not clear the slot either, or every network blip shows the same
    // viewer joining again.
    // A whale is the exception: `arrival` means they opened the live just now,
    // so that line stands in for whatever was recorded while it played in a feed.
    const arrivals = new Set<string>();
    const greeted = greetedArrivals(activities);
    const moments = activities.filter((a) => {
      if (a.status === StreamActivityType.MESSAGE) return false;
      // The reply box already says the stream ended.
      if (a.status === StreamActivityType.END) return !isEndedEffective;
      if (a.status !== StreamActivityType.JOINED) return true;
      const who = (a.address || a.user?.address || a.user?.username || a.meta?.username || "").toLowerCase();
      if (!who) return true;
      if (greeted.has(who)) return greeted.get(who) === a;
      if (arrivals.has(who)) return false;
      arrivals.add(who);
      return true;
    });
    if ((isLiveEffective || isEndedEffective) && !moments.some((a) => a.status === StreamActivityType.START)) {
      moments.unshift(STREAM_START_LINE);
    }
    const messages = liveChat.messages.filter((m) => !hiddenLines.has(m._id)).map((m): Activity => chatLineFor(m));
    return [...moments, ...messages].sort((a, b) => {
      if (a.status === StreamActivityType.START) return b.status === StreamActivityType.START ? 0 : -1;
      if (b.status === StreamActivityType.START) return 1;
      return a.createdAt - b.createdAt;
    });
  }, [activities, liveChat.messages, isLiveEffective, isEndedEffective, hiddenLines]);

  // Screen cleared: the newest thing somebody said stays, small, at the foot.
  const clearedLine = useMemo(() => newestSpokenLine(chatActivities), [chatActivities]);

  // The line a held "Reply" answers; shown over the composer until sent or cleared.
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string; content: string } | null>(null);
  useEffect(() => { setReplyingTo(null); }, [chatRoomId]);
  // Your own line being edited in the composer, the way a Requests comment is.
  const [editingLine, setEditingLine] = useState<{ id: string; content: string } | null>(null);
  useEffect(() => { setEditingLine(null); }, [chatRoomId]);
  const handleSaveEdit = useCallback(
    async (content: string): Promise<boolean> => {
      if (!editingLine || !content.trim()) return false;
      const ok = await liveChat.editMessage(editingLine.id, content.trim());
      if (!ok) toastError(t("liveChat.editFailed"));
      return ok;
    },
    [editingLine, liveChat, t]
  );
  const handleSendMessage = useCallback(
    async (content: string): Promise<boolean> => {
      if (!content.trim() || !chatRoomId || !canChat) return false;
      // No optimistic row: the gateway re-broadcasts the message to the room,
      // sender included, within the round trip, and a refused send comes back
      // on its error channel instead of vanishing.
      const target = replyingTo;
      // Off the box with its line, so the next line is not a reply as well.
      setReplyingTo(null);
      const ok = await liveChat.sendMessage({ content: content.trim(), messageType: "text", ...(target ? { replyTo: target.id } : {}) });
      if (!ok && target) setReplyingTo((current) => current ?? target);
      return ok;
    },
    [chatRoomId, canChat, liveChat, replyingTo]
  );
  // The creator's !commands as tap buttons over the chat box, when their chat bot is on.
  const streamBotTokenId = (streamEntity?.tokenId as any) || (tokenId as any) || null;
  const { data: streamBot } = useQuery({
    queryKey: ["stream-bot", String(streamBotTokenId)],
    queryFn: () => getStreamBot(streamBotTokenId),
    enabled: !!streamBotTokenId && /^\d+$/.test(String(streamBotTokenId)) && !!isLiveEffective,
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
  const streamBotCommands = useMemo(
    () => (streamBot?.commandButtons ? streamBot.commands.map((c) => c.command) : undefined),
    [streamBot]
  );
  const handleSendGif = useCallback((url: string) => {
    if (!chatRoomId || !canChat || !url) return;
    liveChat.sendMessage({ content: url, messageType: "gif", media: [{ url, type: "gif" }] });
  }, [chatRoomId, canChat, liveChat]);

  // A long press on a chat line: Translate / Show original when it is in
  // another language, and for the creator and the moderators they appointed,
  // time out, ban from these streams, make moderator on other people's lines.
  const isStreamOwner = ownerStatus === "owner" || (streamEntity as any)?.isOwner === true;
  const canModerate = !!postTokenId && (isStreamOwner || liveChat.isModerator);
  // A stream timeout quiets this viewer until it runs out, then lets go.
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const left = liveChat.mutedUntil ? liveChat.mutedUntil - Date.now() : 0;
    setMuted(left > 0);
    if (left <= 0) return;
    const id = setTimeout(() => setMuted(false), left);
    return () => clearTimeout(id);
  }, [liveChat.mutedUntil]);
  // Holding any chat line opens the hold sheet: reactions, Reply, Copy,
  // Translate, and Moderate for the creator and their moderators. It used to
  // open only for moderators or a foreign-language line, so for everyone else
  // a hold did nothing and there was no way to reply or react.
  type HeldLine = { activity: ChatActivity; translate?: TranslateToggle; layout: ChatHoldLayout | null };
  const lineActions = useMessageMenu<HeldLine>();
  const [liftingChat, setLiftingChat] = useState(false);
  const [lineMenu, setLineMenu] = useState<{ address: string; name: string; canModerate: boolean } | null>(null);
  const modTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (modTimer.current) clearTimeout(modTimer.current); }, []);
  const openLineMenu = useCallback((activity: ChatActivity, translate?: TranslateToggle, layout?: ChatHoldLayout) => {
    if (!activity?.id && !translate && !canModerate) return;
    lineActions.open({ activity, translate, layout: layout ?? null });
  }, [canModerate, lineActions]);
  // The held line slides up with the chat so it clears the hold sheet; the
  // newest lines sit at the foot of the screen, right where the sheet opens.
  const holdLift = useSharedValue(0);
  const holdLiftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -holdLift.value }] }));
  const handleHoldLift = useCallback((px: number) => {
    holdLift.value = withTiming(px, px ? HOLD_LIFT_TIMING : HOLD_SETTLE_TIMING);
  }, [holdLift]);
  const me = String(user?.walletAddress || user?.address || "").toLowerCase();
  const coStreamAction = useLiveCoStream({
    streamId,
    owner: streamEntity?.address,
    wallet: isSignedIn ? me : "",
    username: user?.username,
    enabled: viewerFocused && isLiveEffective && !isEndedEffective && isPlayable && !isStreamOwner,
    onSignIn: () => requireAuth(() => undefined),
  });
  // Your name exactly as your own chat line draws it.
  const flyerName: string = (user as any)?.displayName || (user as any)?.username || "";
  // The viewer's own line whose "who reacted" list is open.
  const [reactorsFor, setReactorsFor] = useState<string | null>(null);
  // Every emoji (the arrow after the quick reactions), and Delete's question.
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const closeReactors = useCallback(() => setReactorsFor(null), []);
  // The menu owns its selection. A hold must not re-render the video player
  // or rebuild the activity list, even when the audience is changing.
  const canReply = !!isSignedIn && !!liveChat.connected && !!canChat && !liveChat.isBanned && !muted;
  const replyToLine = useCallback((activity: ChatActivity) => {
    if (!activity.id) return;
    setReplyingTo({
      id: activity.id,
      name: activity.user?.displayName || activity.user?.username || activity.meta?.username || "",
      content: activity.meta?.gifUrl ? "GIF" : String(activity.meta?.content || ""),
    });
  }, []);
  const renderLineActions = (held: HeldLine | null, close: () => void) => {
    const afterClose = (next: () => void, delay = 350) => {
      close();
      if (modTimer.current) clearTimeout(modTimer.current);
      if (Platform.OS === "android") next();
      else modTimer.current = setTimeout(next, delay);
    };
    const heldId = held?.activity.id;
    const heldMessage = heldId ? liveChat.messages.find((m) => m._id === heldId) : undefined;
    const heldAddress = String(held?.activity.user?.address || held?.activity.address || "").toLowerCase();
    const heldName = held?.activity.user?.displayName || held?.activity.user?.username || held?.activity.meta?.username || "";
    const heldText = String(held?.activity.meta?.content || "");
    const heldCanModerate = canModerate && !!heldAddress && heldAddress !== me && liveChat.canModerateUser(heldAddress);
    const canInteract = !!isSignedIn && !!heldId && !!liveChat.connected;
    const holdTiles: HoldTile[] = [];
    if (held) {
      if (canReply && heldId) holdTiles.push({
        key: "reply", icon: "Reply", prime: true, label: t("liveChat.reply"),
        onPress: () => {
          replyToLine(held.activity);
          close();
        },
      });
      if (canInteract && heldAddress === me && heldText && !held.activity.meta?.gifUrl && !liveChat.isBanned && !muted) holdTiles.push({
        key: "edit", icon: "Pencil", label: t("common.edit"),
        onPress: () => {
          setReplyingTo(null);
          setEditingLine({ id: heldId!, content: heldText });
          close();
        },
      });
      if (heldText && !held.activity.meta?.gifUrl) holdTiles.push({
        key: "copy", icon: "Copy", label: t("common.copy"),
        onPress: () => { copyToClipboard(heldText); close(); },
      });
      // Channel points giving, when the creator has it on.
      if (giving && pointsEnabled && heldAddress && heldAddress !== me && heldAddress !== givingCreator) holdTiles.push({
        key: "give-points", icon: "Star", label: t("livePoints.give.title"),
        onPress: () => {
          const target = { to: held.activity.user?.username || heldAddress, name: heldName || someone() };
          afterClose(() => { setGiveTarget(target); setGiveOpen(true); });
        },
      });
      if (postTokenId != null && canLinkMessage(heldId)) holdTiles.push({
        key: "copy-link", icon: "Link", label: copyLinkLabel(),
        onPress: () => { copyChatMessageLink({ kind: "stream", tokenId: postTokenId }, heldId!); close(); },
      });
      if (held.translate) {
        const tr = held.translate;
        holdTiles.push({
          key: "translate", icon: tr.isTranslated ? "RotateCcw" : "Languages",
          label: tr.isTranslated ? t("common.showOriginal") : t("common.translate"),
          onPress: () => { close(); tr.toggle(); },
        });
      }
      // Anyone signed in can report another viewer’s line.
      if (isSignedIn && heldAddress && heldAddress !== me) holdTiles.push({
        key: "report", icon: "Flag", label: t("postOptions.report"), destructive: true, secondary: true,
        onPress: () => {
          const report = { userId: heldAddress, userName: heldName || undefined, where: "Live stream chat", messageId: heldId, text: heldText };
          afterClose(() => openMessageReport(report));
        },
      });
      // Delete, as in Public Chat: your own line, or any line for the creator
      // and their moderators, for everyone; anyone can take a line off their own screen.
      if (isSignedIn && heldId) holdTiles.push({
        key: "delete", icon: "Trash2", label: t("common.delete"), destructive: true, secondary: true,
        onPress: () => {
          const id = heldId;
          const forEveryone = heldAddress === me || canModerate;
          afterClose(() => setDeleteRequest(resolveDelete({
            count: 1,
            canDeleteForEveryone: forEveryone,
            onDelete: (scope) => {
              if (scope === "everyone" && forEveryone) liveChat.deleteMessage(id);
              else hideLineForMe(me, id);
            },
          })));
        },
      });
      if (heldCanModerate) holdTiles.push({
        key: "moderate", icon: "ShieldCheck", label: t("liveChatModeration.title"),
        onPress: () => {
          const target = { address: heldAddress, name: heldName, canModerate: true };
          afterClose(() => setLineMenu(target));
        },
      });
    }
    const heldReactions = held && canInteract
      ? recentFirst(LIVE_HOLD_REACTIONS).map((emoji) => ({
          key: emoji,
          emoji,
          selected: !!me && (heldMessage?.reactions?.[emoji] ?? []).some((a) => a?.toLowerCase() === me),
        }))
      : null;
    // Who reacted: one row above the tiles, opening the people list.
    const heldReacted = Object.entries(heldMessage?.reactions ?? {}).filter(([, who]) => (who?.length ?? 0) > 0).sort((a, b) => b[1].length - a[1].length);
    const heldPeople = new Set(heldReacted.flatMap(([, who]) => who.map((a) => a?.toLowerCase()))).size;
    const heldSummary = heldId && heldPeople > 0
      ? {
          emojis: heldReacted.map(([emoji]) => emoji),
          label: t("reactions.count", { count: heldPeople }),
          onPress: () => { const id = heldId; afterClose(() => setReactorsFor(id), 300); },
        }
      : null;
    const handleHeldReaction = (emoji: string) => {
      if (!heldId) return;
      const mine = !!me && (heldMessage?.reactions?.[emoji] ?? []).some((a) => a?.toLowerCase() === me);
      if (mine) liveChat.removeReaction(heldId, emoji);
      else liveChat.addReaction(heldId, emoji);
      close();
    };
    return (
      <HoldSheet
        preview={{ sender: heldName || someone(), text: held?.activity.meta?.gifUrl ? "GIF" : heldText }}
        inline={Platform.OS === "android"}
        keyboardInset="auto"
        visible={!!held}
        layout={held?.layout ?? null}
        onClose={close}
        reactions={heldReactions}
        onReaction={(emoji) => { pushRecent(emoji); handleHeldReaction(emoji); }}
        tiles={holdTiles}
        summary={heldSummary}
        onMore={heldReactions ? () => {
          const id = heldId ?? null;
          afterClose(() => setMoreFor(id));
        } : undefined}
        scrollActions
        onLift={handleHoldLift}
      />
    );
  };

  const moderate = useCallback(async (choice: string) => {
    const target = lineMenu;
    setLineMenu(null);
    if (!target) return;
    if (!target.canModerate || postTokenId == null) return;
    try {
      if (choice === "ban") {
        await banFromStreams(postTokenId, target.address);
        toastSuccess(t("liveChatModeration.banned"));
      } else if (choice === "moderator") {
        await addStreamModerator(target.address);
        toastSuccess(t("liveChatModeration.madeModerator"));
      } else {
        await timeOutInStream(postTokenId, target.address, Number(choice));
        toastSuccess(t("liveChatModeration.timedOut"));
      }
    } catch {
      toastError(t("liveChatModeration.failed"));
    }
  }, [lineMenu, postTokenId, t]);


  // Determine status overlay type
  const overlayStatus = useMemo(() => {
    // No answer yet, or every read so far failed: still connecting, never Offline.
    if (!streamEntity) return "loading" as const;
    if (isPausedEffective && isLiveEffective) return "paused" as const;
    // A replay covers the ended card: the stream is over, but there is a
    // recording playing underneath and an overlay would sit on top of it.
    if (isEndedEffective) return isPlayingReplay ? null : ("ended" as const);
    if (isScheduledEffective) return "scheduled" as const;
    if (isOfflineEffective) return offlineConfirmed ? ("offline" as const) : ("loading" as const);
    return null;
  }, [streamEntity, isPausedEffective, isLiveEffective, isEndedEffective, isPlayingReplay, isScheduledEffective, isOfflineEffective, offlineConfirmed]);

  // A panel with a button stands where the picture would be: sign in, unlock
  // or subscribe. It goes over the picture's own taps, or its button would
  // never get one, and the room's chat stays out of its way.
  const gated = !!streamEntity && !overlayStatus && !onScreen && !whepLive.stream && !whepLive.pending
    && (isPlayable ? isLiveEffective && !isSignedIn && !!effectiveVideoUrl : isLiveEffective || isPlayingReplay);

  // Give the controls their measured space in the band below a screen share.
  const band = liveChatInset(pictureWidth, viewportHeight || height, roomSize, !!coverPortrait);
  const wideRoom = !availablePanelWidth && roomSize.width > roomSize.height && roomSize.height > 0;
  const chatHeight = liveChatHeight(viewportHeight || height, keysUp,
    wideRoom ? band - bottomPadding - (barHeight ?? 56) - 6 : null);
  const conversation = (
    <>
      {/* On a phone the lane beside the list stays free for picture gestures. */}
      {gated && !panelWidth ? null : <Animated.View style={[holdLiftStyle, panelWidth ? { flex: 1, minHeight: 0 } : { flexShrink: 1, minHeight: 0, marginRight: liveRoom || canSwitch ? EDGE + 64 : 0 }]} pointerEvents="box-none">
        <LiveViewerChat fillPanel={!!panelWidth} overlayHeight={chatHeight} activities={chatActivities} onHold={openLineMenu} onReply={canReply && !editingLine ? replyToLine : undefined} holding={liftingChat} myAddress={me} onShowReactors={setReactorsFor} highlightId={linkLitId} onClearScreen={panelWidth || chromeHidden || roomPreview ? undefined : clearOrCloseKeys} />
      </Animated.View>}
      <SettingsOptionModal
        visible={!!lineMenu}
        onClose={() => setLineMenu(null)}
        title={lineMenu?.name || t("liveChatModeration.title")}
        value=""
        options={[
          ...(lineMenu?.canModerate
            ? [
                { value: "60", label: t("liveChatModeration.timeout1m") },
                { value: "600", label: t("liveChatModeration.timeout10m") },
                { value: "3600", label: t("liveChatModeration.timeout1h") },
                { value: "ban", label: t("liveChatModeration.ban") },
                ...(isStreamOwner ? [{ value: "moderator", label: t("liveChatModeration.makeModerator") }] : []),
              ]
            : []),
        ]}
        onSelect={(choice) => void moderate(choice)}
      />
      <CommentLikersSheet visible={!!reactorsFor} onClose={closeReactors} commentId={null} chatMessageId={reactorsFor} />
      <EmojiSheet
        visible={!!moreFor}
        onClose={() => setMoreFor(null)}
        selected={moreFor && me
          ? Object.entries(liveChat.messages.find((m) => m._id === moreFor)?.reactions ?? {})
              .filter(([, who]) => who?.some((a) => a?.toLowerCase() === me))
              .map(([emoji]) => emoji)
          : undefined}
        onSelect={(emoji) => {
          if (!moreFor) return;
          const mine = !!me && (liveChat.messages.find((m) => m._id === moreFor)?.reactions?.[emoji] ?? []).some((a) => a?.toLowerCase() === me);
          if (mine) liveChat.removeReaction(moreFor, emoji);
          else liveChat.addReaction(moreFor, emoji);
        }}
      />
      <DeleteMessageSheet request={deleteRequest} onClose={() => setDeleteRequest(null)} />

      <View pointerEvents="box-none" onLayout={({ nativeEvent }) => setBarHeight(nativeEvent.layout.height)}>
        {isLiveEffective && rewardsQuery.data?.live && <StreamChatRewards summary={rewardsQuery.data} />}
        {isLiveEffective ? <LiveTypingLine typers={liveChat.typingUsers} /> : null}
        {/* Say something, or do something: one row of it. */}
        <LiveViewerActionBar
          draftScope={chatRoomId ? `stream:${chatRoomId}:composer` : null}
          viewportHeight={viewportHeight}
          canSend={!!canChat && !liveChat.isBanned && !muted}
          blockedReason={liveChat.isBanned ? "banned" : muted ? "timedOut" : null}
          chatEnabled={liveChatEnabled}
          isLive={isLiveEffective}
          isEnded={isEndedEffective || (!streamEntity && opensAsReplay(props))}
          isScheduled={isScheduledEffective}
          onSendMessage={handleSendMessage}
          onSendGif={handleSendGif}
          onTyping={liveChat.setTyping}
          replyingTo={replyingTo}
          onCancelReply={() => setReplyingTo(null)}
          editing={editingLine}
          onSaveEdit={handleSaveEdit}
          onCancelEdit={() => setEditingLine(null)}
          onReact={handleStripReaction}
          postHeart={postHeart}
          onLike={handleLiveLike}
          onUnlike={handleLiveUnlike}
          onShare={handleShare}
          onGiftPress={handleGiftPress}
          coStreamAction={coStreamAction}
          likeCount={postReactions.likeCount}
          isLiked={postReactions.isLiked}
          actionsDisabled={!isSignedIn || !isLiveEffective}
          commands={streamBotCommands}
        />
      </View>
      {/* Your words on their way from the box into the chat. */}
      {flyerName ? (
        <LiveChatFlyer name={flyerName} nameColor={colorForUser(flyerName)} avatarUri={getAvatarUrl((user as any)?.avatarImageUrl) || undefined} />
      ) : null}
    </>
  );

  // What the picture's place holds, under WebRTC's own picture.
  const surface: "video" | "poster" | "none" | null =
    whepLive.stream && !rejoining ? null
    // The shared HLS player is loading while WebRTC tries. Only the
    // winning transport plays, so the picture cannot start over.
    : whepLive.pending && !rejoining && !isPausedEffective ? "poster"
    : onScreen || (whepLive.suspended && !rejoining) || gated ? null
    : (isLiveEffective || isEndedEffective) && effectiveVideoUrl ? "video"
    : overlayStatus === "loading" ? "poster" : "none";
  // The player is black until its first picture, so the cover stays over it.
  // Also for a player the card had moving already: on this page's own view it
  // starts black again.
  const pictureWaits = surface === "video" && !!loadingPoster && !isPausedEffective && drawnUrl !== effectiveVideoUrl;
  const markDrawn = useCallback(() => setDrawnUrl(effectiveVideoUrl ?? null), [effectiveVideoUrl]);

  const videoArea = (
    <VideoArea
      key={isPlayingReplay ? 'replay' : playbackAttempt}
      isTranscoding={false}
      isLockedOrPPV={!!isLockedOrPPV}
      lockedFetchLoading={streamLoading && isLockedOrPPV}
      /*
       * A gated stream is handed no URL at all, which is what makes
       * VideoArea render its unlock panel instead of the player.
       *
       * An uploaded video is gated by the backend withholding its URL;
       * a live stream is served from a public playbackId, so the URL is
       * always there and the gate has to be applied here. Without this a
       * PPV stream played for everyone.
       */
      effectiveVideoUrl={isPlayable ? effectiveVideoUrl : undefined}
      accessInfo={resolvedAccessInfo}
      streamInfo={streamEntity?.streamInfo as any}
      minter={(streamEntity?.address as any) || (minterProp as any)}
      tokenId={(streamEntity?.tokenId as any) || (tokenId as any)}
      onProgress={isPlayingReplay ? handleProgress : undefined}
      seekRef={isPlayingReplay ? seekRef : undefined}
      replayControls={isPlayingReplay ? {
        visible: false,
        togglePlayRef: toggleReplayRef,
        onPlayStateChange: setReplayPlaying,
        onReady: handleReplayReady,
      } : undefined}
      liveControlRef={isPlayingReplay ? undefined : liveControlRef}
      liveStart={isPlayingReplay ? null : liveStart}
      onPlaybackTrouble={isPlayingReplay ? undefined : onHlsTrouble}
      /* A replay is a finished file: it gets a scrubber, a live stream does not. */
      isLive={!isPlayingReplay}
      suppressLoadingFeedback={isPausedEffective || refreshingPlayback}
      onPictureDrawn={markDrawn}
      fullscreen
      hideTopControls
      muted={playbackMuted}
      pictureFit={coverPortrait ? "cover" : "contain"}
      onVideoSize={onVideoSize}
      onPPVSuccess={refreshDoor}
    />
  );

  const whepPictures = [heldPicture, whepLive.stream].filter(
    (stream, i, all): stream is MediaStream => !!stream && all.indexOf(stream) === i,
  );

  return (
    <View className="flex-1 dark-surface bg-black"
      onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}>
      {/* Shrink the picture and all its controls together without replacing the player. */}
      <Animated.View style={[StyleSheet.absoluteFill, { right: pictureInset }, edgeBounceStyle]}>
        {surface === "video" ? videoArea : surface === "none" ? <View className="flex-1 dark-surface bg-black" /> : null}
        {/* The opening picture, one and the same from the tap until the video is drawn. */}
        <FirstFramePoster up={surface === "poster" || pictureWaits} cut={surface !== "video"} still={replayRuns}
          uri={loadingPoster} card={card} fit={roomSize.width > 0 ? (coverPortrait ? "cover" : "contain") : undefined} />
        {/* WebRTC's picture. The chrome below is drawn over whatever renders
            it, so it swaps in and out without touching any of it. The last
            one stays up while HLS opens an older moment; a new one loads out
            of sight on the way back to live. */}
        {whepPictures.map((stream) => (
          <View
            key={stream.toURL()}
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, stream !== heldPicture && rejoining && styles.outOfSight]}
          >
            <LiveWebRtcView
              stream={stream}
              objectFit={coverPortrait ? "cover" : "contain"}
              floats={stream !== heldPicture && !rejoining && canMinimise && !isMuted}
              onVideoSize={(size) => { whepLive.onPicture(size); onVideoSize(size); }}
            />
          </View>
        ))}
      </Animated.View>

      {externalUrl && isPlayable && isLiveEffective && trustedUrl !== externalUrl && (
        <View style={{ position: "absolute", top: "35%", left: 24, right: 24, zIndex: 110 }} className="bg-black/90 p-5 rounded-xl">
          <Text className="text-white text-center">{t("externalLive.privacy", { host: new URL(externalUrl).hostname })}</Text>
          <Pressable accessibilityRole="button" onPress={() => setTrustedUrl(externalUrl)} className="mt-4 rounded-full bg-white p-3">
            <Text className="text-black text-center font-semibold">{t("externalLive.watch")}</Text>
          </Pressable>
        </View>
      )}
      {external && isStreamOwner && isLiveEffective && streamId && (
        <Pressable accessibilityRole="button" style={{ position: "absolute", top: insets.top + 60, right: 16, zIndex: 120 }}
          className="rounded-[10px] bg-red-700 px-4 py-2"
          onPress={() => Alert.alert(t("externalLive.confirm"), t("externalLive.keep"), [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("externalLive.end"), style: "destructive", onPress: async () => {
              try {
                await updateStreamSettings(streamId, { status: "ended" });
                setSocketStatus("ENDED");
                refetchStream();
              } catch {
                toastError(t("externalLive.failed"));
              }
            } },
          ])}>
          <Text className="text-white font-semibold">{t("externalLive.end")}</Text>
        </Pressable>
      )}
      {/* Overlay container on top of video */}
      <View style={[StyleSheet.absoluteFill, { right: pictureInset }]} pointerEvents="box-none">
        {isPlayable && !gated && !keysUp && !roomPreview && (isPlayingReplay
          ? <ReplayPausedMark paused={replayDurationMs > 0 && !replayPlaying} />
          : <LivePausedMark timeshift={timeshift} />)}
        {!roomPreview && <LiveSeekFlashMark flash={liveTaps.seekFlash} top={height / 2} />}
        {isPlayingReplay && isPlayable && !keysUp && (
          <ViewerScrubBar
            progress={progress}
            onSeek={handleSeek}
            enabled={replayDurationMs > 0}
            replayDurationMs={chromeHidden ? undefined : replayDurationMs || undefined}
            onScrubbingChange={handleScrubbingChange}
            tall
          />
        )}
        {/* A live's timeline: the last few minutes, live at the red end. */}
        {!keysUp && !gated && !isPlayingReplay && isLiveEffective && !isEndedEffective && !isPausedEffective && isPlayable ? (
          <LiveScrubBar timeshift={timeshift} />
        ) : null}

        {swipeHint && hasNextRoom && !chromeHidden && !gated ? (
          <View pointerEvents="none" testID="live-swipe-hint" style={{ position: "absolute", left: 24, right: 24, top: "40%", alignItems: "center", zIndex: 5 }}>
            <View className="dark-surface" style={{ borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "rgba(0,0,0,0.65)" }}>
              <Text style={{ color: "#fff", fontSize: 14, fontWeight: "500" }}>{t("live.swipeHint")}</Text>
            </View>
          </View>
        ) : null}
        {/* The picture takes room swipes wherever chat and controls leave it
            exposed. The lower clear gesture is only needed in a single room. */}
        {!chromeHidden && !roomPreview && (
          <>
            <GestureDetector gesture={pictureGesture}>
              <View
                collapsable={false}
                style={embedded || canSwitch ? StyleSheet.absoluteFill : { position: "absolute", left: 0, right: 0, top: 0, height: "45%" }}
              />
            </GestureDetector>
            {!embedded && !canSwitch && (
              <GestureDetector gesture={hideGesture}>
                <View
                  collapsable={false}
                  style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: "45%" }}
                />
              </GestureDetector>
            )}
          </>
        )}
        {gated ? <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>{videoArea}</View> : null}

        <Animated.View
          style={[StyleSheet.absoluteFill, chromeStyle, roomPreview && PUT_AWAY]}
          pointerEvents={chromeHidden || roomPreview ? "none" : "box-none"}
        >
          {/* Top gradient for readability */}
          <LinearGradient
            colors={["rgba(0,0,0,0.75)", "rgba(0,0,0,0.55)", "rgba(0,0,0,0)"]}
            locations={[0, 0.55, 1]}
            style={{ height: 150 + insets.top, position: "absolute", top: 0, left: 0, right: 0 }}
            pointerEvents="none"
          />
  
          {/* Bottom gradient for readability */}
          {gated ? null : (
            <LinearGradient
              colors={["rgba(0,0,0,0)", liveRoom ? "rgba(0,0,0,0.60)" : "rgba(0,0,0,0.85)"]}
              style={{ height: 320, position: "absolute", bottom: 0, left: 0, right: 0 }}
              pointerEvents="none"
            />
          )}
  
          {/* Main content layout */}
          <View className="flex-1" pointerEvents="box-none">
            {/* Only controls clear the notch. The header already adds EDGE,
                and the window still protects the bottom gesture bar. */}
            <View className="flex-1" pointerEvents="box-none" style={{ paddingTop: embedded ? 0 : insets.top }}>
              {/* Header: Creator info + LIVE badge + viewers + close */}
              <LiveViewerHeader
                onCloseRoom={onCloseRoom}
                creator={creator}
                creatorLoading={creatorLoading}
                isFollowing={isFollowing}
                followLoading={followLoading}
                onFollow={handleFollow}
                onUnfollow={handleUnfollow}
                viewerAddress={(user?.walletAddress || user?.address) as string}
                startedAt={startedAtDate}
                startedPending={!streamEntity}
                isLive={isLiveEffective && !isEndedEffective}
                isMuted={isMuted}
                onToggleMute={toggleMute}
                fallbackMinter={minterProp}
                onOptionsPress={panelOpen ? undefined : () => setShowOptionsMenu(true)}
                onMinimise={canMinimise ? minimiseLive : undefined}
              />
  
              {/* State, elapsed time and title, on one scrollable line. */}
              <LiveViewerPills
                isLive={isLiveEffective}
                isPaused={isPausedEffective}
                isEnded={isEndedEffective}
                isScheduled={isScheduledEffective}
                startedAt={startedAtDate}
                title={isAutoLiveTitle(resolvedTitle, creator?.username, creator?.displayName) ? undefined : resolvedTitle}
                // A viewer watching a live is one of its audience, so never "0 here".
                viewerCount={Math.max(liveViewers ?? 0, audience?.watching ?? 0, ownerStatus === "viewer" && isLiveEffective ? 1 : 0)}
                giftTotal={resolvedTotalTips}
                likeTotal={liveLikeTotal}
                likesFor={streamId || undefined}
                pointsBalance={pointsBalance}
                onPointsPress={openRewards}
                faces={audienceFaces}
                onOpenAudience={() => setAudienceOpen(true)}
                liveTag={isPlayable ? liveTimeshiftTag : undefined}
                captions={captionsKey}
              />

              {!!originalId && (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => navigation.navigate(ScreenNames.PostResolver, { tokenId: String(originalId) })}
                  style={{ marginLeft: EDGE, marginTop: 6, maxWidth: "80%" }}
                  className="self-start rounded-lg bg-black/60 px-3 py-2"
                >
                  <Text className="text-white text-sm" numberOfLines={1}>
                    {t("converter.viewPost")} · {sharePost.quotedPost?.name || sharePost.quotedPost?.description || "#" + originalId}
                  </Text>
                </Pressable>
              )}
              {/* A hype train is the room's: drawn for anyone watching, under the pills. */}
              {isLiveEffective && !isEndedEffective ? (
                <HypeTrainBar streamId={streamId} socketOn={socketOn} style={{ marginHorizontal: EDGE, marginTop: 8 }} />
              ) : null}

              <View className="flex-1" pointerEvents="box-none"
                onLayout={({ nativeEvent }) => setPetTop(nativeEvent.layout.y)}
                style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", paddingHorizontal: EDGE, paddingBottom: 8 }}>
                {/* Your StreamWich meter: only on your own live, bottom-left. */}
                {isStreamOwner && isSignedIn && isLiveEffective && !isEndedEffective ? (
                  <StreamWichMeterChip onPress={() => navigation.navigate(ScreenNames.StreamWich)} />
                ) : null}
              </View>
  
              {/* Bottom section: shop + chat + reactions + input */}
              <View pointerEvents="box-none" style={{ paddingBottom: bottomPadding, flexShrink: 1, minHeight: 0 }}>
                {/* A soft shade exactly as tall as the lines, so chat reads over
                    a bright or busy picture (a shared screen) and an empty room
                    leaves the picture alone. */}
                {!panelWidth && !gated && (
                  <LinearGradient
                    testID="live-chat-shade"
                    colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.56)", "rgba(0,0,0,0.56)"]}
                    locations={[0, 0.16, 1]}
                    style={{ position: "absolute", top: -44, bottom: 0, left: 0, right: 0 }}
                    pointerEvents="none"
                  />
                )}
                {/* Whatever the host has put "on air", above the chat so a busy
                    room cannot scroll it away. Renders nothing when the stream
                    has no products attached. */}
                <StreamShopOverlay
                  tokenId={(streamEntity?.tokenId as any) || (tokenId as any)}
                />
  
                {/* The creator's affiliate board. Its own button rather than a
                    row inside the products overlay above: that one is a store
                    checkout and this one leaves the app, and folding them
                    together would put "buy here" and "buy somewhere else" behind
                    one tap. `applyLiveAccess` flattens the token's board onto the
                    stream row, so it arrives with the stream. */}
                <ShopBoard
                  tokenId={(streamEntity?.tokenId as any) || (tokenId as any)}
                  links={(streamEntity as any)?.shopLinks}
                  listingCount={(streamEntity as any)?.shopListingCount}
                />
  
                {/* TikTok-style join/gift banners */}
                <LiveEventBanner joinEvent={joinEvent} giftEvent={giftEvent} />
  
                {!panelWidth && conversation}
              </View>
              {streamId && liveRoom && !gated && petTop != null && (panelWidth || barHeight != null) ? (
                <View pointerEvents="box-none" style={{
                  position: "absolute", left: EDGE, right: EDGE,
                  top: petTop + 8, // Above the chat, whose top edge clears the screen when held.
                  bottom: bottomPadding + (panelWidth ? 0 : (barHeight ?? 0) + chatHeight) + 8,
                }}>
                  <StreamPetCorner
                    key={streamId}
                    streamId={streamId}
                    socketOn={socketOn}
                    own={!!myAddress && myAddress === giftCreatorAddress}
                    signedIn={isSignedIn}
                    onSignIn={() => requireAuth?.(() => undefined)}
                  />
                </View>
              ) : null}
            </View>
          </View>
        </Animated.View>

        {/* Keep browsing in portrait with the controls cleared. */}
        {chromeHidden && (
          <>
            <GestureDetector gesture={embedded || canSwitch ? pictureGesture : restoreGesture}>
              <View collapsable={false} style={StyleSheet.absoluteFill} testID="live-cleared" />
            </GestureDetector>
            {!embedded && <LiveRotateButton onPress={() => setLandscape((v) => !v)} />}
            {!embedded && clearedLine ? <LiveClearedLine line={clearedLine} /> : null}
          </>
        )}

        {captionsOffer && streamId ? (
          <LiveCaptionsPaySheet visible={payingCaptions} streamId={streamId} price={captionsOffer.price} onClose={() => setPayingCaptions(false)} onPaid={startCaptions} onRefused={askCaptions} />
        ) : null}
        {captionsOffer ? (
          <LiveCaptionLine
            leftSec={captionsOffer.leftSec}
            onAsk={askCaptions}
            text={keysUp ? null : captions.line?.text ?? null}
            bottom={chromeHidden || panelWidth ? Math.max(insets.bottom + 8, 16) + 40 : bottomPadding + (barHeight ?? 0) + chatHeight + 8}
          />
        ) : null}
        {/* Floating Reaction Bubbles - right side */}
        <ReactionOverlay flow={reactionFlow} counterFor={streamId || undefined} />

        {/* The creator's widgets, placed against the picture. Mounted only for
            a creator who has saved an overlay at least once (version > 0), so a
            stream with none binds nothing. Under the cleared state too: the
            overlay is part of the stream, not the app's chrome. */}
        {streamOverlay && streamOverlay.version > 0 && streamId && isLiveEffective && !isPlayingReplay ? (
          <LiveOverlayLayer
            streamId={streamId}
            overlay={streamOverlay}
            videoSize={overlayVideoSize}
            cover={coverPortrait}
            initialViewers={liveViewers ?? 0}
            creator={creator?.walletAddress || creator?.address}
            chat={overlayChat}
            sound={giftVolume}
            effects={streamEffects}
            onPerson={openRanked}
          />
        ) : null}
        {streamOverlay && streamOverlay.version > 0 && streamId && isPlayingReplay ? (
          <ReplayOverlayLayer streamId={streamId} overlay={streamOverlay} videoSize={overlayVideoSize} positionRef={replayPositionRef} onGift={playGift} sound={giftVolume} effects={streamEffects} />
        ) : null}

        {/* The gift a tip plays: see playGift for when a creator's overlay stands in. */}
        <GiftShowOverlay items={tipEffects} warm={isLiveEffective} sound={giftVolume} />
        <TipCoinFlight items={tipEffects} />

        {streamEntity?.privateLive?.status === "accepted" && streamId ? (
          <PrivateLiveWatch streamId={streamId} onShownOut={refreshDoor} />
        ) : null}

        {/* Status overlays: paused/ended/scheduled/offline/loading */}
        <LiveViewerStatusOverlay
          status={overlayStatus === "loading" ? null : overlayStatus}
          graceCountdown={graceCountdown}
          scheduledForDate={scheduledForDate}
          endedAtDate={endedAtDate}
          startedAtDate={startedAtDate}
          replayLabel={replayLabel(replayState?.phase, t)}
        />
      </View>

      {panelWidth > 0 && (
        <LiveWatchPanel width={panelWidth} open={panelOpen}
          verticalInset={band}
          onOptions={() => setShowOptionsMenu(true)}
          onToggle={togglePanel}>
          {conversation}
        </LiveWatchPanel>
      )}

      <MessageMenuHost menu={lineActions} key={chatRoomId}
        onVisibilityChange={Platform.OS === "android" ? undefined : setLiftingChat}>
        {renderLineActions}
      </MessageMenuHost>

      {/* Options sheet — the same one the feed card and the shorts viewer
          open. A stream is a post, and this was the only post surface in the
          app with no way to save, share, report, block or (for the owner of an
          ended stream) delete it. Mounted here rather than inside the header
          for the usual reason: the header is memoised chrome, and the sheet
          owns modals of its own. */}
      <LiveWhosHereSheet
        visible={audienceOpen}
        onClose={() => setAudienceOpen(false)}
        onOpenProfile={openAudienceProfile}
        audience={audience}
      />

      {showOptionsMenu && (
        <PostOptionsMenu
          visible={showOptionsMenu}
          onClose={() => setShowOptionsMenu(false)}
          tokenId={(streamEntity?.tokenId as any) || (tokenId as any)}
          isOwner={ownerStatus === "owner" || (streamEntity as any)?.isOwner === true}
          isHidden={!!(streamEntity as any)?.isHidden}
          liveSharePublic={sharePublic}
          creatorDisplayName={
            (creator?.displayName || creator?.username || "") as string
          }
          creatorIdentifier={
            (creator?.walletAddress ||
              creator?.address ||
              creator?.username ||
              minterProp ||
              "") as string
          }
          isFollowing={isFollowing}
          currentTitle={resolvedTitle || ""}
          currentDescription={(streamEntity?.description as string) || ""}
          // The host renames the live here, while it runs or on the replay:
          // the title is the post's name. Needs the post id, as the report does.
          hideEdit={!/^\d+$/.test(String(streamEntity?.tokenId || tokenId))}
          hideReportContent={isLiveEffective && !/^\d+$/.test(String(streamEntity?.tokenId || tokenId))}
          onClip={!external && isPlayable && ((isLiveEffective && !isEndedEffective) || isPlayingReplay) ? startClip : undefined}
          onFloat={canMinimise ? floatLive : undefined}
          onWatchTwo={duoLives.length ? () => {
            if (modTimer.current) clearTimeout(modTimer.current);
            // iPhone opens a sheet only once the one before it is gone.
            modTimer.current = setTimeout(() => setPickingSecond(true), Platform.OS === "ios" ? 350 : 0);
          } : undefined}
          clearScreen={{ cleared: chromeHidden, onToggle: () => setChromeHidden((hidden) => !hidden) }}
          streamEffects={canToggleEffects ? { on: streamEffects, onToggle: () => setStreamEffects(!streamEffects) } : undefined}
          chatPanel={availablePanelWidth ? { visible: panelOpen, onToggle: togglePanel } : undefined}
          lighterVideo={lightUrl && isLiveEffective && !isEndedEffective
            ? { pick: lightPick, select: setLightChoice }
            : undefined}
          onFollowChange={(following) => setIsFollowing(following)}
          onDeleteSuccess={() => {
            if (onCloseRoom) return onCloseRoom();
            if (navigation.canGoBack()) navigation.goBack();
          }}
          // Blocking the streamer leaves the stream, as deleting it does.
          onBlockChange={(blocked) => {
            if (blocked && onCloseRoom) return onCloseRoom();
            if (blocked && navigation.canGoBack()) navigation.goBack();
          }}
        />
      )}

      {onWatchTwo ? (
        <LiveDuoPicker visible={pickingSecond} lives={duoLives} onClose={() => setPickingSecond(false)}
          onPick={(partner) => {
            setPickingSecond(false);
            if (modTimer.current) clearTimeout(modTimer.current);
            modTimer.current = setTimeout(() => {
              if (!streamEntity) return;
              holdStreamSeat(socketEmitAuthed, isCoreConnected, connectionEpoch, streamId);
              onWatchTwo(streamEntity, partner);
            }, Platform.OS === "ios" ? 350 : 220);
          }} />
      ) : null}

      {showShareSheet && sharePostId != null && (
        <ShareSheet
          visible={showShareSheet}
          onClose={() => setShowShareSheet(false)}
          isReposted={!!postReactions.isReposted}
          onRepost={() => handleRepost(true)}
          onUndoRepost={() => handleRepost(false)}
          onQuote={handleQuote}
          canQuote={quoteId != null}
          canRepost={sharePublic}
          onCopyLink={handleCopyLink}
          screenshotTokenId={isFree && canScreenshotPost({ ...streamEntity, ...sharePost, tokenId: sharePostId, visibility: shareVisibility }) ? sharePostId : undefined}
          onSendToDm={sharePublic ? () => requireAuth(() => setShowShareToDm(true)) : undefined}
          onShareToPublicChat={canShareToPublicChat && sharePostId > 0
            ? () => requireAuth(() => navigation.navigate(ScreenNames.LiveChat, { sharedLiveTokenId: String(sharePostId) }))
            : undefined}
          onShareToMoment={streamMoment}
          onShareLink={() => { void handleNativeShare(); }}
          shareUrl={withLiveShareRef(ShareLinks.stream(sharePostId, shareSlug), sharePublic)}
          embedTokenId={sharePublic ? sharePostId : undefined}
        />
      )}

      {showShareToDm && sharePostId != null && (
        <ShareToDmSheet
          visible={showShareToDm}
          onClose={() => setShowShareToDm(false)}
          url={ShareLinks.stream(sharePostId, shareSlug)}
          postTitle={resolvedTitle || undefined}
        />
      )}

      <LiveClipSheet
        visible={clipOpen}
        onClose={() => setClipOpen(false)}
        clip={liveClip}
        error={clipStartError}
        onRetry={startClip}
        onPreviewing={setClipPreviewing}
        wallet={(user?.walletAddress || user?.address || null) as string | null}
      />

      {/* Gift Modal. Live gifts pay on chain, so wherever Tokens are on (and
          the iPhone build that sells Tokens through Apple) the streamer is
          tipped from the Tokens balance instead. */}
      {IOS_TOKEN_STORE || appTokensOn ? (
        giftOpen ? (
          <GlassTipSheet
            visible={giftOpen}
            giftTiers
            onClose={() => setGiftOpen(false)}
            toAddress={((streamEntity?.address as string) || (minterProp as string) || "") as string}
            tokenId={((streamEntity?.tokenId as number) || (tokenId as number)) || undefined}
            recipientName={(streamEntity as any)?.user?.displayName || (streamEntity as any)?.user?.username || undefined}
            recipientAvatar={getAvatarUrl((streamEntity as any)?.user?.avatarImageUrl)}
            tipContext={((streamEntity?.tokenId as number) || (tokenId as number)) ? "content" : "user"}
            onSuccess={(amount, txHash, paid) => {
              // A gift paid on chain (USDC, USDT): play it here at the size
              // its dollars buy. The room hears of it from the chain.
              if (!paid?.receipt && txHash) {
                try {
                  onGiftOptimistic({ amount: paid?.giftAmount ?? amount, txHash });
                } catch {}
                return;
              }
              // A Tokens gift: play it here and record it on the stream with
              // the tip's receipt, so the rest of the room sees it too.
              const receipt = paid?.receipt;
              if (!receipt) return;
              try {
                onGiftOptimistic({ amount, message: paid?.message, voice: paid?.voice, txHash: receipt });
              } catch {}
              if (!streamId) return;
              recordGiftWithRetry(String(streamId), {
                address: String(user?.walletAddress || user?.address || "").toLowerCase(),
                amount,
                message: paid?.message,
                voice: paid?.voice,
                recipient: ((streamEntity?.address as string) || (minterProp as string) || "") as string,
                selectedTier: tierFromAmount(amount).name,
                tokenAddress: "app-dhb",
                tokenId: ((streamEntity?.tokenId as number) || (tokenId as number)) || undefined,
                transactionHash: receipt,
                timestamp: Date.now(),
              });
            }}
          />
        ) : null
      ) : creditTips ? (
        giftOpen ? (
          <RiftTipCreditSheet
            visible={giftOpen}
            onClose={() => setGiftOpen(false)}
            target={{
              to: ((streamEntity?.address as string) || (minterProp as string) || "") as string,
              tokenId: ((streamEntity?.tokenId as number) || (tokenId as number)) || undefined,
              name: (streamEntity as any)?.user?.displayName || (streamEntity as any)?.user?.username || undefined,
            }}
          />
        ) : null
      ) : <GiftModal
        open={giftOpen}
        onOpenChange={setGiftOpen}
        tokenId={((streamEntity?.tokenId as number) || (tokenId as number)) || 0}
        toAddress={((streamEntity?.address as string) || (minterProp as string) || "") as string}
        stream={streamEntity || { _id: streamId }}
        onSent={({ amount, message, txHash }) => {
          try {
            onGiftOptimistic({ amount, message, txHash });
          } catch {}
        }}
        onGiftSubs={ownerStatus === "viewer" && giftCreatorAddress ? () => setGiftSubsOpen(true) : undefined}
      />}
      {rewardsOpen && streamId && pointsQuery.data ? (
        <RewardsSheet
          visible={rewardsOpen}
          onClose={() => setRewardsOpen(false)}
          streamId={streamId}
          balance={pointsQuery.data}
          rewards={rewardsQuery.data?.rewards ?? []}
          loading={rewardsQuery.isLoading}
          onRetry={rewardsQuery.isLoadingError ? rewardsQuery.refetch : undefined}
          onGive={giving ? () => {
            setRewardsOpen(false);
            if (modTimer.current) clearTimeout(modTimer.current);
            modTimer.current = setTimeout(() => { setGiveTarget(null); setGiveOpen(true); }, 350);
          } : undefined}
        />
      ) : null}
      {giveOpen && streamId && giving ? (
        <GivePointsSheet
          visible={giveOpen}
          onClose={() => setGiveOpen(false)}
          streamId={streamId}
          balance={pointsQuery.data?.balance}
          dailyCap={giving.dailyCap}
          target={giveTarget}
        />
      ) : null}
      {giftSubsOpen && giftCreatorAddress ? (
        <GiftSubsSheet
          visible={giftSubsOpen}
          onClose={() => setGiftSubsOpen(false)}
          creatorAddress={giftCreatorAddress}
          creatorName={(creator?.displayName || creator?.username || "") as string}
          streamId={isLiveEffective && !isEndedEffective ? streamId : null}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  outOfSight: { opacity: 0 },
});

export default LiveStreamPlayer;
