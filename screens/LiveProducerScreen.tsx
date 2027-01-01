import { MessageMenuHost, useMessageMenu } from "../components/Chat/MessageMenuHost";
import { useTranslation as _useCopy } from 'react-i18next';
import { confirmChatDelivery } from '../libs/chat-delivery';
import React, { useCallback, useMemo, useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  InteractionManager,
  Platform,
  StatusBar,
  AppState,
  Linking,
  StyleSheet,
} from "react-native";
import Icon from "../components/ui/Icon";
import type { LiveGame } from "../libs/arcade-live";
import { useNavigation, useRoute } from "@react-navigation/native";
import NetInfo from "@react-native-community/netinfo";
import { LinearGradient } from "expo-linear-gradient";
import { useKeepScreenOn } from "../libs/keepAwake";
import { inProducerRoom, ownsLivePublisher } from "../libs/live-producer";
import { useLive } from "../hooks/use-live";
import { useWebSocket } from "../context/WebSocketContext";
import { useCameraPermissions } from "expo-camera";
import WebRTCPublisher from "../components/LiveProducer/WebRTCPublisher";
import VideoLookSheet from "../components/LiveProducer/VideoLookSheet";
import StudioSheet from "../components/LiveProducer/StudioSheet";
import { usePhoneStudio } from "../hooks/usePhoneStudio";
import { useLiveChat } from "../hooks/useLiveChat";
import { roomUser } from "../libs/live-overlay/roomEvents";
import ProducerChatHold, { type ProducerHeld } from "../components/LiveProducer/ProducerChatHold";
import type { ProducerChatActivity } from "../components/LiveProducer/ProducerFloatingChat";
import type { ChatHoldLayout } from "../components/LiveViewer/LiveViewerChat";
import CommentLikersSheet from "../components/Comments/CommentLikersSheet";
import { useHiddenLines } from "../libs/public-chat-hidden";
import { liveScreenShareSupported } from "../modules/media-bridge";
import {
  videoLooksSupported,
  type VideoLookId,
} from "../components/LiveProducer/videoLooks";
import ExternalStreamingOverlay, { useProducerCredentials } from "../components/LiveProducer/ExternalStreamingOverlay";
import LiveFeedPreview from "../components/common/LiveFeedPreview";
import Wifi from "lucide-react-native/dist/esm/icons/wifi";
import { hlsUrlFor } from "../libs/live-ingest";
import TipCoinFlight from "../components/LiveProducer/TipCoinFlight";
import GiftShowOverlay from "../components/LiveProducer/GiftShowOverlay";
import { coinFlightPlan } from "../libs/coin-flight";
import ReactionOverlay from "../components/LiveProducer/ReactionOverlay";
import LiveEventBanner from "../components/LiveViewer/LiveEventBanner";
import type { EventBannerData } from "../components/LiveViewer/LiveEventBanner";
import ProducerHeader from "../components/LiveProducer/ProducerHeader";
import BroadcasterViewersSheet from "../components/LiveProducer/BroadcasterViewersSheet";
import { useSwipeBackAction } from '../hooks/useSwipeBack';
import ProducerFloatingChat from "../components/LiveProducer/ProducerFloatingChat";
import ProducerBottomBar from "../components/LiveProducer/ProducerBottomBar";
import ProducerShopButton from "../components/LiveProducer/ProducerShopButton";
import CoHostButton, { GuestOutputContext } from "../components/LiveProducer/CoHostButton";
import type { GuestOutput } from "../services/hostedLiveRoom";
import StreamWichMeterChip from "../components/games/StreamWichMeterChip";
import PetInvite from "../components/Pet/PetInvite";
import StreamDetailsTooltip from "../components/LiveProducer/StreamDetailsTooltip";
import { useTipAnimations } from "../hooks/useTipAnimations";
import { useStreamOverlay } from "../hooks/useStreamOverlay";
import { createHostTipReader } from "../libs/tipTts";
import { useReactions } from "../hooks/useReactions";
import { useStreamDetails } from "../hooks/useStreamDetails";
import { LIVE_GRACE_SECONDS, missedResume } from "../libs/live-status";
import GlassModal from "../components/ui/GlassModal";
import { appendReaction, capChatRows, confirmChatTip, isAnonymousTip, tipChatSender, localRowId, replayReactionRows } from "../libs/live-chat-moments";
import { LivestreamEvents, StreamActivityType } from "../services/enums/livestream.enum";
import { toastSuccess, toastError, toastInfo } from "../libs/toast";
import { closeLiveMini } from "../libs/live-mini";
import { ScreenNames } from "../navigation/ScreenNames";
import { createViewCountUpdater, seedViewerStats } from "../libs/viewers.util";
import PrivateLiveRequestsButton from "../components/LiveProducer/PrivateLiveRequests";
import { updateStreamSettings, getIngestUrl, fallbackToLivepeer } from "../services/live.service";
import { getNFT } from "../services/nft.service";
import { removeIfNeverAired } from "../libs/live-never-aired";
import { useQuery } from "@tanstack/react-query";
import { resolveLikeCount } from "../libs/reactions";
import { useUser, useAuthState } from "../context/AuthContext";
import { useTranslation } from "react-i18next";
import { useStreamerProgress } from "../hooks/useStreamerProgress";
import { useGateToHome } from "../hooks/useGateToHome";
import { formatClockTime, shortDay } from "../libs/date.util";
import { translateCopy as _translateCopy } from "../i18n/copy";
import { personName } from "../libs/person-name";
import { useAutoStartLive } from "../hooks/useAutoStartLive";

type RouteParams = {
  streamId?: string;
  tokenId?: number;
  ingestUrl?: string;
  streamKey?: string;
  /** The creator chose OBS in the live menu; open on the ingest details. */
  startExternal?: boolean;
  /** Go on air as soon as the picture is ready, with no second Go Live tap. */
  autoStart?: boolean;
  /** Devices picked on the post screen. Unset means off. */
  cameraOn?: boolean;
  /** Which camera opens the live; the flip button takes over from there. */
  cameraSide?: "front" | "back";
  micOn?: boolean;
  /**
   * Set by useUploadLive for an immediate (non-scheduled) launch: leaving the
   * producer without ever airing discards the freshly minted post instead of
   * stranding a dead live card in the feed.
   */
  discardIfNeverLive?: boolean;
  /** Started from an arcade game: obtain screen consent before going on air, offer "Back to game". */
  game?: LiveGame;
  /** The phone's screen instead of a camera, picked on the post screen. */
  screenOnly?: boolean;
  /** Minted: the replay is kept whole. Unset when opened again, where nobody knows. */
  keepsWhole?: boolean;
};

/*
 * When the outgoing picture counts as starved.
 *
 * Under about five frames a second a viewer is watching a slideshow, not a
 * stream; under ~150 kbit/s the encoder has abandoned the picture to protect
 * the voice, which is what WebRTC gives up first. Deliberately far below
 * "not great" — this is for a broadcast that is failing, not a soft one.
 */
/** A tip stays for as long as its coins take to reach the streamer. */
const coinFlightDuration = (amount: number) => coinFlightPlan(amount).totalMs;
const STARVED_FPS = 5;
const STARVED_KBPS = 150;
/** Consecutive bad samples before it is called (2s each — see WebRTCPublisher). */
const STARVED_SAMPLES = 2;
const POST_LIKES_REFRESH_MS = 15_000;

/** Quieter for the host: their microphone is open, and viewers hear the gift on their own phone. */
const hostGiftVolume = () => 0.5;

const LiveProducerScreen: React.FC = () => {
  const { t: _copy } = _useCopy();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const user = useUser();
  const { isSignedIn, needsUsername } = useAuthState();
  const { t } = useTranslation();
  // Going live yourself stops a live you were still listening to.
  useEffect(() => { closeLiveMini(); }, []);
  // Where this broadcast lands on the streamer ladder, shown before Start so
  // the ten-minute / one-viewer rule is in front of the creator rather than
  // discovered after the bar did not move.
  const { data: streamerProgress } = useStreamerProgress(
    (user as any)?.walletAddress || (user as any)?.address || null
  );
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);
  const { streamId, tokenId, ingestUrl, streamKey, startExternal, discardIfNeverLive, game, screenOnly, keepsWhole = true, autoStart, cameraOn = false, micOn = false, cameraSide = "front" } =
    (route.params || {}) as RouteParams;
  // A game or a picked screen: the screen is the picture, the camera never opens.
  const onScreen = !!game || !!screenOnly;
  const {
    on: socketOn,
    emitAuthed: socketEmitAuthed,
    coreConnected: connected,
    connectionEpoch,
  } = useWebSocket();
  // console.log("LiveProducers", { connected });
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);

  // Legacy simulated messages removed; real chat handled inside ProducerFloatingChat
  const [startedAt, setStartedAt] = useState<number | null>(null);
  // Unseen chat badge removed (panel itself can manage highlighting later)
  // Only the creator's own tap may add a device, before going live or during
  // it. Studio scenes can silence an existing track, never opt into a missing one.
  const [micEnabled, setMicEnabled] = useState(micOn);
  const [cameraEnabled, setCameraEnabled] = useState(!onScreen && cameraOn);
  const [previewRequested, setPreviewRequested] = useState(!!autoStart);
  const cancelAutoStartRef = useRef<() => void>(() => {});
  const [micPaused, setMicMuted] = useState(false);
  const [cameraPaused, setCameraOff] = useState(false);
  const micMuted = !micEnabled || micPaused;
  const cameraOff = !onScreen && (!cameraEnabled || cameraPaused);
  const [previewReady, setPreviewReady] = useState(false);
  // Sharing the phone's screen instead of the camera (only while live).
  const [screenSharing, setScreenSharing] = useState(false);
  const [guestOutput, setGuestOutput] = useState<GuestOutput | null>(null);
  const [hasGuests, setHasGuests] = useState(false);
  const [gameRequested, setGameRequested] = useState(false);
  const [externalMode, setExternalMode] = useState(!!startExternal);
  // The encoder setup card, reopened from the chip while streaming from OBS.
  const [encoderCardOpen, setEncoderCardOpen] = useState(false);
  // The camera waits for this: a stream already on air from OBS is only being
  // watched over here, and asking for the camera looked like a new broadcast.
  const [streamChecked, setStreamChecked] = useState(false);
  /**
   * The mint hands the ingest URL down as a route param, but a producer screen
   * reached any other way (a resumed stream, a deep link) arrives without one,
   * and the overlay must not fall back to a host this stream does not live on.
   */
  const [fetchedIngest, setFetchedIngest] = useState<{ id: string; url: string } | null>(null);
  const fetchedIngestUrl = fetchedIngest && fetchedIngest.id === streamId ? fetchedIngest.url : null;
  const [cameraFacing, setCameraFacing] = useState<"front" | "back">(cameraSide);
  const [videoLook, setVideoLook] = useState<VideoLookId>("none");
  const [looksOpen, setLooksOpen] = useState(false);
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const {
    streamEntity,
    streamLoading,
    streamError,
    streamKeyValue,
    streamKeyLoading,
    streamKeyError,
    refetchStream,
  } = useStreamDetails(streamId);
  const {
    stage,
    start,
    end,
    bindSocket,
    hydrate,
    publisherFailed,
    setPublisherConnected,
    publisherConnected,
    markLive,
    streamKey: hydratedKey,
  } = useLive({
    livepeerId: streamEntity?.livepeerId,
    // The self-hosted ingest is invisible to Livepeer, so the hook needs to
    // know which one this stream is on to interpret the publisher connecting.
    provider: (streamEntity as any)?.provider,
  });
  const startedFromThisDeviceRef = useRef(false);
  const localPublisher = ownsLivePublisher(startedFromThisDeviceRef.current, externalMode);
  const localPublisherRef = useRef(localPublisher);
  localPublisherRef.current = localPublisher;
  // The hook changes the stage independently of the producer UI listeners.
  useEffect(() => {
    bindSocket((evt, handler) => socketOn(evt, inProducerRoom(streamId, handler)));
  }, [bindSocket, socketOn, streamId]);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [sourceRect, setSourceRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [uiHidden, setUiHidden] = useState(false);
  const uiTimerRef = useRef<NodeJS.Timeout | null>(null);
  const {
    items: tipEffects,
    enqueueFromGift,
    clearAll,
  } = useTipAnimations({ maxConcurrent: 2, durationMs: coinFlightDuration });
  const { flow: reactionFlow, addReaction, clearReactions } = useReactions();
  // Stream paused/resumed state
  const [streamPaused, setStreamPaused] = useState(false);
  const { data: voiceOverlay, refetch: refreshVoiceOverlay } = useStreamOverlay(streamId, stage === "live");
  const tipVoice = useRef<ReturnType<typeof createHostTipReader> | null>(null);
  const voiceAllowed = useRef(false);
  useEffect(() => {
    if (!streamId) return;
    const reader = createHostTipReader();
    tipVoice.current = reader;
    return () => {
      tipVoice.current = null;
      reader.stop();
    };
  }, [streamId]);
  useEffect(() => {
    voiceAllowed.current = stage === "live" && !streamPaused && !!voiceOverlay && !voiceOverlay.controls?.readAloudMuted;
    if (!voiceAllowed.current) tipVoice.current?.stop();
  }, [stage, streamPaused, voiceOverlay]);
  useEffect(() => {
    if (!streamId || stage !== "live") return;
    const off = socketOn(LivestreamEvents.OverlayUpdated, (data: any) => {
      if (String(data?.streamId) === String(streamId)) void refreshVoiceOverlay();
    });
    return () => { off?.(); };
  }, [stage, streamId, socketOn, refreshVoiceOverlay]);
  // Grace period countdown for PAUSED state
  const [graceCountdown, setGraceCountdown] = useState<number>(0);
  const graceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [liveChatEnabled, setLiveChatEnabled] = useState(true);
  // Scheduled stream info
  const isScheduled = (streamEntity as any)?.status?.toUpperCase?.() === 'SCHEDULED' ||
    !!((streamEntity as any)?.scheduledFor && new Date((streamEntity as any)?.scheduledFor).getTime() > Date.now());
  const scheduledForDate = (streamEntity as any)?.scheduledFor
    ? new Date((streamEntity as any).scheduledFor) : null;

  // Sync liveChatEnabled from stream entity settings
  useEffect(() => {
    const chatSetting = (streamEntity as any)?.settings?.chat?.enabled ??
      (streamEntity as any)?.settings?.enableChat;
    if (typeof chatSetting === 'boolean') setLiveChatEnabled(chatSetting);
  }, [streamEntity]);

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

  // The reconnect that ends a pause can come back before this phone's own
  // socket does, and then "resumed" is never heard: ask until it is back.
  const pausedAtRef = useRef<number | null>(null);
  useEffect(() => {
    pausedAtRef.current = streamPaused ? Date.now() : null;
    if (!streamPaused) return;
    const timer = setInterval(() => refetchStream(true), 10_000);
    return () => clearInterval(timer);
    // refetchStream is remade with the language only; the pause drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamPaused]);
  useEffect(() => {
    if (!missedResume(streamEntity, pausedAtRef.current)) return;
    setStreamPaused(false);
    setGraceCountdown(0);
  }, [streamEntity]);

  // Centralized chat activity list for ProducerFloatingChat
  const [chatActivities, setChatActivities] = useState<
    Array<{
      status: any;
      address?: string;
      createdAt?: number;
      meta?: any;
      optimistic?: boolean;
      user?: any;
    }>
  >([]);

  // The stream's chat room, keyed on the post: the room every viewer sits in
  // (app LiveStreamPlayer, web GoLive + watch page). This screen used to read
  // and write the livestream gateway's own room, which no current viewer
  // joins, so the creator's replies reached nobody and viewers' lines never
  // showed here. Tips, joins and other stream events still come from there.
  const chatTokenId = tokenId ?? (streamEntity as any)?.tokenId;
  const { data: postLikes } = useQuery({
    queryKey: ["live-broadcast-post-likes", chatTokenId],
    queryFn: async () => resolveLikeCount((await getNFT(chatTokenId)).result),
    enabled: chatTokenId != null && stage === "live",
    refetchInterval: POST_LIKES_REFRESH_MS,
    staleTime: POST_LIKES_REFRESH_MS,
  });
  const liveChat = useLiveChat(chatTokenId != null ? `stream:${chatTokenId}` : undefined, { requireRoom: true });
  // The producer can connect before the post is available. If that first
  // join went unanswered, try the same room once after the stream goes live.
  const { connected: chatConnected, room: joinedRoom, reconnect: rejoinChat } = liveChat;
  useEffect(() => {
    if (stage !== "live" || chatTokenId == null || !chatConnected || joinedRoom) return;
    const retry = setTimeout(rejoinChat, 4000);
    return () => clearTimeout(retry);
  }, [stage, chatTokenId, chatConnected, joinedRoom, rejoinChat]);
  // Hold a line in your own chat: reactions, who reacted, Copy, Moderate, Delete.
  const me = String(user?.walletAddress || user?.address || "").toLowerCase();
  const hiddenLines = useHiddenLines(me || null);
  const lineActions = useMessageMenu<ProducerHeld>();
  const [reactorsFor, setReactorsFor] = useState<string | null>(null);
  const openHeldLine = useCallback((activity: ProducerChatActivity, layout: ChatHoldLayout | null) => lineActions.open({ activity, layout }), [lineActions]);
  const reactionsOf = useCallback((id: string) => liveChat.messages.find((m) => m._id === id)?.reactions, [liveChat.messages]);
  const roomChatActivities = useMemo(
    () =>
      liveChat.messages
        .filter((m) => !m.isDeleted && m.messageType !== "system" && !hiddenLines.has(m._id))
        .map((m) => {
          const sender = m.sender;
          const address = String(m.senderAddress || sender?.address || "").toLowerCase();
          const content =
            m.content ||
            (m.messageType === "gif" ? "GIF" : m.messageType === "audio" || m.messageType === "voice" ? "\u{1F3A4}" : m.media?.length ? "\u{1F5BC}\u{FE0F}" : "");
          return {
            status: StreamActivityType.MESSAGE,
            address,
            createdAt: Date.parse(m.createdAt) || Date.now(),
            user: sender
              ? { address, username: sender.username, displayName: sender.displayName, avatarImageUrl: sender.avatarUrl }
              : undefined,
            meta: { username: sender?.displayName || sender?.username, content, avatarImageUrl: sender?.avatarUrl, messageId: m._id },
            id: m._id,
            reactions: m.reactions,
          };
        })
        .filter((a) => !!a.meta.content),
    [liveChat.messages, hiddenLines],
  );
  const mergedChatActivities = useMemo(
    () =>
      roomChatActivities.length
        ? capChatRows(chatActivities.concat(roomChatActivities).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)))
        : chatActivities,
    [chatActivities, roomChatActivities],
  );

  // The phone studio: scenes, background, an image or logo, widgets in the
  // video. Off while streaming from an encoder, where there is no camera.
  const [studioOpen, setStudioOpen] = useState(false);
  const overlayChat = useMemo(
    () => liveChat.messages.filter((m) => m.messageType === "text" && !!m.content).slice(-12).map((m) => ({
      id: m._id,
      text: m.content,
      user: roomUser({ ...m.sender, avatarImageUrl: m.sender?.avatarUrl, address: m.senderAddress }),
    })),
    [liveChat.messages],
  );
  const [shareId, setShareId] = useState<string | null>(null);
  const studio = usePhoneStudio({
    streamId,
    enabled: !externalMode && !onScreen,
    startedAt,
    micMuted,
    setMicMuted,
    creator: me,
    chat: overlayChat,
  });

    // Keep a small rolling memory of recent optimistic messages to dedupe server echoes
  const recentOptimisticRef = useRef<Array<{ key: string; ts: number }>>([]);
  const rememberOptimistic = useCallback((key: string) => {
    const now = Date.now();
    recentOptimisticRef.current = recentOptimisticRef.current
      .filter((it) => now - it.ts < 15000)
      .concat({ key, ts: now })
      .slice(-50);
  }, []);
  const hasRecentOptimistic = useCallback((key: string) => {
    const now = Date.now();
    recentOptimisticRef.current = recentOptimisticRef.current.filter((it) => now - it.ts < 15000);
    return recentOptimisticRef.current.some((it) => it.key === key);
  }, []);

  // TikTok-style join / gift banners
  const [joinEvent, setJoinEvent] = useState<EventBannerData | null>(null);
  const [giftEvent, setGiftEvent] = useState<(EventBannerData & { amount: number; message?: string }) | null>(null);

  const addChatActivity = useCallback((a: any) => {
    // If this is an optimistic local message, remember it for echo dedupe
    if (
      a?.optimistic === true &&
      a?.status === StreamActivityType.MESSAGE &&
      (a?.meta?.content || '').trim()
    ) {
      const key = `${String((a.address || a?.meta?.username || '')).toLowerCase()}::${String(
        (a?.meta?.content || '').trim()
      )}`;
      try { rememberOptimistic(key); } catch {}
    }
    setChatActivities((prev) =>
      capChatRows(prev.concat({ ...a, rowKey: a?.rowKey ?? localRowId(String(a?.status)), createdAt: a?.createdAt ?? Date.now() }))
    );
  }, [rememberOptimistic]);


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
    const mapStatus = (s: any): StreamActivityType | 'SYSTEM' => {
      const u = String(s || '').toUpperCase();
      switch (u) {
        case 'MESSAGE':
          return StreamActivityType.MESSAGE;
        case 'JOINED':
        case 'JOIN':
        case 'ENTER':
          return StreamActivityType.JOINED;
        case 'REACTION':
          return StreamActivityType.REACTION;
        case 'LEFT':
        case 'LEAVE':
        case 'EXIT':
          return StreamActivityType.LEFT;
        case 'TIP':
        case 'GIFT':
          return StreamActivityType.TIP;
        case 'START':
        case 'STREAM_START':
          return StreamActivityType.START;
        case 'END':
        case 'ENDED':
        case 'STREAM_END':
          return StreamActivityType.END;
        default:
          return 'SYSTEM';
      }
    };
    const initial = (rawAct as any[])
      .map((it: any) => ({
        status: mapStatus(it?.status),
        anonymous: isAnonymousTip(it),
        address: (it?.address as string | undefined) || (it?.user?.address as string | undefined),
        createdAt: it?.createdAt ? new Date(it.createdAt).getTime() : Date.now(),
        // REST activities carry `account` as the userReferenceProjection
        user: it?.account || it?.user || undefined,
        meta: it?.meta || it?.message?.meta || {
          username: it?.user?.username || it?.account?.username,
          content: it?.message?.content,
          amount: it?.gift?.meta?.amount,
          avatarImageUrl: it?.user?.avatarImageUrl || it?.account?.avatarImageUrl,
        },
      }))
      .sort((a: any, b: any) => (a.createdAt || 0) - (b.createdAt || 0));
    // Recorded likes come back as their "sent 10x" lines.
    const replayed = replayReactionRows(initial) as typeof initial;
    setChatActivities((prev) => capChatRows([...replayed, ...prev]));
    seededInitialActivitiesRef.current = sid;
  }, [streamEntity, streamId]);
  // Single-capture: WebRTCPublisher handles preview + publish
  // Realtime dynamic counters (decoupled from initial streamEntity)
  const [liveViewers, setLiveViewers] = useState<number>(0);
  const [peakViewers, setPeakViewers] = useState<number>(0);
  const peakViewersRef = useRef<number>(0);
  useEffect(() => { peakViewersRef.current = peakViewers; }, [peakViewers]);
  const [liveLikes, setLiveLikes] = useState<number>(
    typeof streamEntity?.likes === "number"
      ? (streamEntity?.likes as number)
      : typeof (streamEntity as any)?.likesCount === "number"
      ? ((streamEntity as any)?.likesCount as number)
      : 0
  );
  const [totalTips, setTotalTips] = useState<number>(0);
  // Shared viewer update utils
  // Hydrate live hook with fetched stream details (streamKeyValue etc.)
  useEffect(() => {
    if (streamKeyValue || streamId || ingestUrl) {
      hydrate({ streamId, ingestUrl, streamKey: streamKeyValue || streamKey });
    }
  }, [streamKeyValue, streamId, ingestUrl, streamKey, hydrate]);

  // Join stream room (producer presence) once after hydrate (avoid duplicates)
  const joinedRoomRef = useRef(false);
  useEffect(() => {
    if (!streamId || joinedRoomRef.current === true) return;
    console.log("[LiveProducer] emit JoinRoom (once)", streamId);
    socketEmitAuthed(LivestreamEvents.JoinRoom, { streamId });
    joinedRoomRef.current = true;
  }, [streamId, socketEmitAuthed]);

  // Rejoin on reconnect. Keyed on the connection epoch rather than on a
  // boolean: a socket replaced underneath the screen never shows a false, and
  // the host would have spent the rest of the broadcast outside their own room.
  useEffect(() => {
    if (!connected || !streamId) return;
    console.log("[LiveProducer] Reconnected, rejoin room");
    socketEmitAuthed(LivestreamEvents.JoinRoom, { streamId });
    // don't JoinStream as streamer, only join room.
    // if (stage === 'starting' || stage === 'live') {
    //   socketEmitAuthed(LivestreamEvents.JoinStream, { streamId });
    // }
  }, [connected, connectionEpoch, streamId, stage, socketEmitAuthed]);

  // Socket event listeners: start, end, view count, like, tip
  useEffect(() => {
    if (!streamId) return;
    console.log("[LiveProducer] binding socket listeners", { streamId });
    const subs: Array<() => void> = [];
    const make = (evt: LivestreamEvents, handler: (d: any) => void) => {
      console.log("[LiveProducer] socket.on bind", evt);
      const off = socketOn(evt, inProducerRoom(streamId, handler)) || (() => {});
      subs.push(off);
    };

    make(LivestreamEvents.StartStream, (data) => {
      console.log('[producer] frontend received', LivestreamEvents.StartStream, data);
      console.log("[LiveProducer] Socket StartStream event", data);
      setStartedAt((prev) => prev || Date.now());
      // Clear any paused state on stream start/resume
      setStreamPaused(false);
      setGraceCountdown(0);
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
      addChatActivity({
        status: StreamActivityType.START,
        meta: { message: _copy("copy.9ec39f767fbb", { defaultValue: "Stream has started." }) },
      });
    });
    make(LivestreamEvents.EndStream, (data) => {
      console.log('[producer] frontend received', LivestreamEvents.EndStream, data);
      console.log("[LiveProducer] Socket EndStream event", data);
      // Clear paused state on end
      setStreamPaused(false);
      setGraceCountdown(0);
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
      // Stage change handled by hook via bind, but we can snapshot viewers
      addChatActivity({
        status: StreamActivityType.END,
        meta: { message: _copy("copy.f9f4ff9b77f5", { defaultValue: "Stream has ended." }) },
      });
    });
    const updater = createViewCountUpdater({
      setLive: setLiveViewers,
      setPeak: setPeakViewers,
      getPeak: () => peakViewersRef.current,
      debounceMs: 500,
    });
    make(LivestreamEvents.ViewCountUpdate, ({ streamId: updatedStreamId, viewerCount }: any) => {
      if (updatedStreamId !== streamId) return;
      console.log('[producer] frontend received', LivestreamEvents.ViewCountUpdate, { viewerCount });
      updater.onViewCount(typeof viewerCount === 'number' ? viewerCount : 0);
    });
    make(LivestreamEvents.LikeStream, (payload: any) => {
      console.log('[producer] frontend received', LivestreamEvents.LikeStream, payload);
      console.log("[LiveProducer] Socket LikeStream event", payload);
      if (typeof payload?.likes === "number") setLiveLikes(payload.likes);
    });
    make(LivestreamEvents.TipConfirmed, (payload: any) => {
      if (String(payload?.streamId) !== String(streamId)) return;
      setChatActivities(prev => confirmChatTip(prev, payload));
      if (voiceAllowed.current) tipVoice.current?.confirmed(payload);
    });
    make(LivestreamEvents.TipStreamer, (payload: any) => {
      if (String(payload?.gift?.streamId ?? payload?.streamId) !== String(streamId)) return;
      const amt = Number(payload?.gift?.meta?.amount || 0);
      if (!isNaN(amt) && amt > 0) setTotalTips((t) => t + amt);
      // Also reflect in chat activity
      const gift = payload?.gift;
      const { user: tipUserRef, address, anonymous } = tipChatSender(payload);
      const tipUsername = tipUserRef?.displayName || tipUserRef?.username;
      // Enqueue visual effect per tier
      enqueueFromGift({
        amount: gift?.meta?.amount,
        message: gift?.meta?.message,
        username: tipUsername,
        avatarImageUrl: tipUserRef?.avatarImageUrl,
        address,
        selectedTier: gift?.meta?.selectedTier,
      } as any);
      // Update gift banner
      setGiftEvent({ id: `${Date.now()}-${tipUserRef?.address || tipUsername}`, displayName: tipUsername || '', avatarUrl: tipUserRef?.avatarImageUrl, amount: amt, message: gift?.meta?.message });
      addChatActivity({
        status: StreamActivityType.TIP,
        address,
        user: tipUserRef,
        meta: {
          anonymous,
          transactionHash: gift?.meta?.transactionHash,
          amount: Number(gift?.meta?.amount) || 0,
        },
      });
    });
    // Chat message and presence events
    make(LivestreamEvents.SendMessage, (payload: any) => {
      const m = payload?.message || payload;
      const meta = m?.meta || payload?.meta || {};
      const content = meta?.content || m?.content || m?.meta?.content;
      const username = m?.user?.username || meta?.username;
      const addr = m?.user?.address || meta?.address;
      // Prefer nested user object (userReferenceProjection), fallback to account
      const userRef = m?.user || m?.account || payload?.user || payload?.account || undefined;
      if (!content) return;
      const key = `${(addr || username || '').toLowerCase()}::${String(content).trim()}`;
      // If we have a recent optimistic with the same key, confirm it instead of adding a duplicate
      if (hasRecentOptimistic(key)) {
        setChatActivities((prev) => {
          const copy = prev.slice();
          const idx =
            copy
              .map((a, i) => ({ a, i }))
              .reverse()
              .find((x) =>
                x.a.optimistic &&
                x.a.status === StreamActivityType.MESSAGE &&
                ((x.a.address || '').toLowerCase() === (addr || '').toLowerCase() ||
                  (x.a.meta?.username || '').toLowerCase() === (username || '').toLowerCase()) &&
                String(x.a.meta?.content || '').trim() === String(content).trim()
              )?.i ?? -1;
          if (idx >= 0) {
            const existing = copy[idx];
            copy[idx] = { ...existing, optimistic: false, user: userRef || existing.user } as any;
            return copy;
          }
          return prev;
        });
        return;
      }
      addChatActivity({
        status: StreamActivityType.MESSAGE,
        address: addr,
        user: userRef,
        meta: {
          username,
          content,
          avatarImageUrl: userRef?.avatarImageUrl || meta?.avatarImageUrl,
        },
      });
    });
    make(LivestreamEvents.Follow, (data: any) => {
      if (String(data?.streamId || "") !== String(streamId)) return;
      const user = data?.user;
      const username = user?.displayName || user?.username;
      if (!username) return;
      addChatActivity({
        status: "SYSTEM",
        address: user.address,
        user,
        meta: { kind: "follow", username, avatarImageUrl: user.avatarImageUrl },
      });
    });
    make(LivestreamEvents.JoinStream, (data: any) => {
      if (data?.streamId && data.streamId !== streamId) return;
      const userRef = data?.user || data?.account || undefined;
      const joinName = userRef?.displayName || userRef?.username || data?.username || '';
      const joinAvatar = userRef?.avatarImageUrl;
      setJoinEvent({ id: `${Date.now()}-${joinName}`, displayName: joinName, avatarUrl: joinAvatar });
      addChatActivity({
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
    make(LivestreamEvents.AnonJoinStream, (data: any) => {
      if (data?.streamId && data.streamId !== streamId) return;
      addChatActivity({
        status: StreamActivityType.JOINED,
        meta: { username: _translateCopy("copy.cf9f5896322a", { defaultValue: "Visitor" }) },
      });
    });
    make(LivestreamEvents.LeaveStream, (data: any) => {
      const userRef = data?.user || data?.account || undefined;
      addChatActivity({
        status: StreamActivityType.LEFT,
        address: userRef?.address || data?.address,
        user: userRef,
        meta: {
          username: userRef?.username || data?.username,
          avatarImageUrl: userRef?.avatarImageUrl,
        },
      });
    });
    // Reaction events from viewers
    make(LivestreamEvents.StreamReaction, (data: any) => {
      if (data?.streamId && data.streamId !== streamId) return;
      setChatActivities(prev => appendReaction(prev, data));
      const type = data?.reactionType as import('../components/LiveProducer/ReactionOverlay').ReactionType;
      const username = data?.user?.displayName || data?.user?.username;
      if (type) addReaction(type, username, data?.weight, Math.floor(Number(data?.taps)) || 1);
    });
    // Settings update (echoed back when we PATCH, or from admin)
    make(LivestreamEvents.SettingsUpdate, (data: any) => {
      console.log('[producer] frontend received', LivestreamEvents.SettingsUpdate, data);
      const settings = data?.settings;
      if (settings) {
        const chatEnabled = settings?.chat?.enabled ?? settings?.enableChat;
        if (typeof chatEnabled === 'boolean') setLiveChatEnabled(chatEnabled);
      }
    });
    // Stream paused/resumed (e.g. temporary ingest interruption) with grace period
    make(LivestreamEvents.StreamPaused, (data: any) => {
      console.log('[producer] stream paused', data);
      setStreamPaused(true);
      const grace = typeof data?.gracePeriodSeconds === 'number' ? data.gracePeriodSeconds : LIVE_GRACE_SECONDS;
      setGraceCountdown(grace);
    });
    make(LivestreamEvents.StreamResumed, () => {
      console.log('[producer] stream resumed');
      setStreamPaused(false);
      setGraceCountdown(0);
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
    });
    return () => {
      console.log("[LiveProducer] unbinding socket listeners");
      subs.forEach((u) => {
        try {
          u();
        } catch {}
      });
      clearAll();
      clearReactions();
      try { updater.dispose(); } catch {}
    };
  }, [streamId, socketOn]);

  // A viewer spending channel points on one of your rewards: a line in your
  // chat, so you see it without leaving the stream. The queue is in Live Studio.
  useEffect(() => {
    if (!streamId) return;
    const off = socketOn("stream.reward", (data: any) => {
      if (String(data?.streamId || "") !== String(streamId)) return;
      const r = data?.redemption;
      if (!r || typeof r.title !== "string") return;
      addChatActivity({
        status: "SYSTEM",
        address: String(r.viewer?.address || "").toLowerCase(),
        user: r.viewer,
        createdAt: Date.now(),
        meta: {
          kind: "reward",
          rewardTitle: String(r.title).slice(0, 60),
          content: String(r.text || "").slice(0, 200),
          username: r.viewer?.displayName || r.viewer?.username,
          avatarImageUrl: r.viewer?.avatarImageUrl,
        },
      });
    }) || (() => {});
    // One viewer gave another channel points on your channel.
    const offGift = socketOn("stream.points.gift", (data: any) => {
      if (String(data?.streamId || "") !== String(streamId)) return;
      const g = data?.gift;
      const amount = Math.round(Number(g?.amount) || 0);
      if (!g || amount <= 0) return;
      addChatActivity({
        status: "SYSTEM",
        address: String(g.from?.address || "").toLowerCase(),
        user: g.from,
        createdAt: Date.now(),
        meta: {
          kind: "pointsGift",
          pointsAmount: amount,
          recipientName: personName(g.to),
          username: g.from?.displayName || g.from?.username,
          avatarImageUrl: g.from?.avatarImageUrl,
        },
      });
    }) || (() => {});
    return () => { off(); offGift(); };
  }, [streamId, socketOn, addChatActivity]);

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
    seededViewersRef.current = sid;
  }, [streamEntity, streamId]);

  // Mirror likes from stream details when it loads/changes
  useEffect(() => {
    const nextLikes =
      (typeof streamEntity?.likes === "number"
        ? (streamEntity?.likes as number)
        : undefined) ??
      (typeof (streamEntity as any)?.likesCount === "number"
        ? ((streamEntity as any)?.likesCount as number)
        : undefined);
    if (typeof nextLikes === "number") setLiveLikes(nextLikes);
  }, [streamEntity?.likes, (streamEntity as any)?.likesCount]);
  const [publishStats, setPublishStats] = useState<{
    fps?: number;
    bitrateKbps?: number;
    dropped?: number;
  }>({});

  // Whether this stream ever actually aired — stage reached 'live' from this
  // device, or it was already LIVE on load (external encoder). An immediate
  // launch that never did leaves a post advertising a stream nobody can ever
  // watch, so every exit path discards it with the same soft delete the card
  // menu runs. discardIfNeverLive comes from useUploadLive and is false for
  // scheduled streams, which legitimately exist before they air.
  const everLiveRef = useRef(false);
  const discardedRef = useRef(false);
  const discardDeadLaunch = () => {
    if (!discardIfNeverLive || everLiveRef.current || discardedRef.current) return;
    // Belt and braces: if the backend saw this stream air at all (an encoder
    // pointed at the ingest out-of-band counts), the post stays.
    const backendStatus = (
      (streamEntity as any)?.status as string | undefined
    )?.toLowerCase();
    if (
      backendStatus === "live" ||
      backendStatus === "paused" ||
      backendStatus === "ended"
    )
      return;
    const tid = tokenId ?? (streamEntity as any)?.tokenId;
    if (tid == null) return;
    discardedRef.current = true;
    // This screen's own flags can be behind, so the server has the last word.
    removeIfNeverAired(tid, streamId ? String(streamId) : undefined).catch(() => {});
  };
  // Read through a ref so the unmount cleanup (whose closure is frozen at
  // mount) sees the current streamEntity/tokenId.
  const discardDeadLaunchRef = useRef(discardDeadLaunch);
  useEffect(() => {
    discardDeadLaunchRef.current = discardDeadLaunch;
  });

  const onStart = useCallback(() => {
    console.log("[LiveProducer] onStart invoked. Current stage:", stage);
    // Mark that this device started the stream
    startedFromThisDeviceRef.current = true;
    // Camera turned off in the preview stays off once live: the streamer
    // chose to go live without video, so don't switch it back on.
    if (externalMode) {
      // External mode: signal publisher as "connected" so live polling can begin
      // (The actual video ingest comes from external software)
      setPublisherConnected(true);
    }
    start()
      .then(() => {
        console.log(
          "[LiveProducer] start() promise resolved. (Stage will likely be starting/live soon)",
          stage
        );
        setStartedAt(Date.now());
      })
      .catch((err) => {
        console.log("[LiveProducer] start() promise rejected:", err);
      });
  }, [start, stage, externalMode, setPublisherConnected]);

  const onEnd = useCallback(() => {
    console.log("[LiveProducer] onEnd invoked. Current stage:", stage);
    // Emit stream.end to server so all viewers get notified
    if (streamId) {
      try { socketEmitAuthed(LivestreamEvents.EndStream, { streamId }); } catch {}
    }
    // Fire-and-forget end; don't wait for Livepeer.
    end().catch(() => {});
    // Mark ended so the stage-transition effect doesn't also toast + goBack
    endedRef.current = true;
    discardDeadLaunchRef.current();
    toastSuccess(t("goLive.livestreamEnded"));
    // A broadcast that aired has a recap waiting in Live Studio.
    if (streamId && everLiveRef.current) navigation.replace(ScreenNames.LiveStudio as any, { recap: String(streamId) });
    else navigation.goBack();
  }, [end, navigation, stage, streamId, socketEmitAuthed]);

  const openEndConfirm = useCallback(() => {
    setShowEndConfirm(true);
  }, []);

  const requestClose = useCallback(() => {
    // Swiping back follows the header. Leaving a monitor never stops its encoder.
    if (localPublisher && (stage === "starting" || stage === "live" || stage === "ending")) {
      openEndConfirm();
      return;
    }
    discardDeadLaunchRef.current();
    navigation.goBack();
  }, [navigation, stage, localPublisher, openEndConfirm]);

  useSwipeBackAction(requestClose);

  // Toggle chat enabled while live (PATCH /live/:streamId/settings)
  const [settingsUpdating, setSettingsUpdating] = useState(false);
  const handleToggleLiveChat = useCallback(async () => {
    const sid = streamId || (streamEntity as any)?._id;
    if (!sid || stage !== 'live') return;
    const newVal = !liveChatEnabled;
    setSettingsUpdating(true);
    // Optimistic
    setLiveChatEnabled(newVal);
    try {
      await updateStreamSettings(sid, { chat: { enabled: newVal } });
      toastInfo(newVal ? t("goLive.chatEnabled") : t("goLive.chatDisabled"));
    } catch (e: any) {
      // Revert
      setLiveChatEnabled(!newVal);
      toastError(e?.message || t("goLive.failedToUpdateSettings"));
    } finally {
      setSettingsUpdating(false);
    }
  }, [streamId, streamEntity, stage, liveChatEnabled]);

  // Send chat message from floating chat
  const handleSendChatMessage = useCallback(async (content: string): Promise<boolean> => {
    if (!content || stage !== "live") return false;
    // Once the public stream room is known, wait for it to reconnect. The
    // legacy gateway uses a separate room that current viewers do not read.
    if (chatTokenId != null) {
      return liveChat.sendMessage({ content, messageType: "text" });
    }
    const tempId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    addChatActivity({
      status: StreamActivityType.MESSAGE,
      address: (user as any)?.address,
      meta: { username: (user as any)?.username || t("copy.08b041935798", { defaultValue: "You" }), content, tempId },
      createdAt: Date.now(),
      optimistic: true,
    });
    const target = streamId || (streamEntity as any)?._id;
    return confirmChatDelivery({
      listen: (event, handler) => socketOn(event, handler) || (() => {}),
      emit: () => { socketEmitAuthed(LivestreamEvents.SendMessage, { streamId: target, content }); },
      messageEvent: LivestreamEvents.SendMessage, errorEvent: LivestreamEvents.StreamError,
      matches: payload => {
        const message = payload?.message || payload;
        const meta = message?.meta || payload?.meta || {};
        const address = message?.user?.address || message?.account?.address || meta?.address;
        const room = message?.streamId || payload?.streamId;
        return (!room || String(room) === String(target)) &&
          String(address || '').toLowerCase() === String(user?.address || user?.walletAddress || '').toLowerCase() &&
          (meta.content || message?.content) === content;
      },
    });
  }, [stage, user, addChatActivity, socketEmitAuthed, socketOn, streamId, streamEntity, t, chatTokenId, liveChat.sendMessage]);

  const closeEndConfirm = useCallback(() => setShowEndConfirm(false), []);

  const handleConfirmEnd = useCallback(() => {
    closeEndConfirm();
    onEnd();
  }, [closeEndConfirm, onEnd]);

  // WebRTC publisher callbacks (stable refs to avoid anonymous fns in JSX)
  const handlePublishStats = useCallback(
    (s: { fps?: number; bitrateKbps?: number; dropped?: number }) => {
      // Bytes on the wire is the strongest proof this broadcast aired, and it
      // does not depend on the backend telling us so. See everLiveRef below.
      if ((s.bitrateKbps ?? 0) > 0) everLiveRef.current = true;
      setPublishStats(s);
    },
    []
  );

  const handlePublisherConnected = useCallback(() => {
    console.log("[LiveProducer] WebRTC connected");
    // This device is publishing, which is the thing discardDeadLaunch is
    // actually asking about. Until now the only answers came from `stage`,
    // which flips on a socket event from the backend, or from a Livepeer
    // poll a self-hosted stream is never in — so a broadcast that ran fine
    // but never got that event had its post deleted on exit.
    everLiveRef.current = true;
    // Give the backend snapshot a chance to catch up too: it is read once at
    // mount, before anything has aired, and discardDeadLaunch consults it.
    refetchStream();
    setPublisherConnected(true);
  }, [setPublisherConnected, refetchStream]);

  // Set when the self-hosted ingest could not carry this broadcast and the
  // stream was moved onto Livepeer before it aired. It outranks the key and
  // provider the screen loaded with until the refetched entity agrees.
  const [ingestOverride, setIngestOverride] = useState<{
    streamKey: string;
    playbackId?: string | null;
    provider?: string | null;
  } | null>(null);

  const handleSelfHostedUnreachable = useCallback(async () => {
    const sid = streamId || (streamEntity as any)?._id;
    // The lock is on our own server: a private live never moves off it.
    if (!sid || streamEntity?.privateLive) return null;
    console.log("[LiveProducer] self-hosted ingest unreachable; moving stream to Livepeer");
    const moved = await fallbackToLivepeer(String(sid));
    if (!moved?.streamKey) return null;
    setIngestOverride({
      streamKey: moved.streamKey,
      playbackId: moved.playbackId,
      provider: moved.provider,
    });
    // Viewers and the producer's own UI read the stream entity; bring it up
    // to the new provider and playbackId.
    refetchStream();
    return moved;
  }, [streamId, streamEntity, refetchStream]);

  const handlePublisherError = useCallback(
    (err: any) => {
      console.log("[LiveProducer] WebRTCPublisher error escalated:", err);
      const reason = typeof err === "string" ? err : err?.message || t("copy.89661a0a6f9d", { defaultValue: "Publisher error" });
      setPublisherConnected(false);
      // From here on only a tap goes on air.
      cancelAutoStartRef.current();
      if (stage === "starting") {
        // It never got on air: back to the preview with the reason, so Go Live
        // can be pressed again. Ending it here threw the whole post away.
        publisherFailed?.(reason);
      } else if (stage === "live") {
        setCameraOff(true);
        end().catch(() => {});
      } else {
        toastError(reason);
        setPreviewRequested(false);
      }
    },
    [publisherFailed, setPublisherConnected, stage, end, t]
  );

  const needsEncoder = externalMode || showDetailsModal;
  const credentials = useProducerCredentials(
    needsEncoder && !!(streamEntity || ingestOverride || ingestUrl),
    ingestOverride ? "livepeer" : (streamEntity as any)?.provider,
    ingestOverride ? null : ingestUrl || fetchedIngestUrl,
    ingestOverride?.streamKey || streamKeyValue || streamKey,
  );

  // Only on demand: the URL is owner-only and nobody who stays on the camera
  // ever needs it.
  useEffect(() => {
    if (!needsEncoder || ingestOverride || !streamId || ingestUrl || fetchedIngestUrl) return;
    let cancelled = false;
    getIngestUrl(streamId)
      .then((res: any) => {
        if (!cancelled && res?.ingestUrl) setFetchedIngest({ id: streamId, url: res.ingestUrl });
      })
      .catch(() => {
        /* The overlay shows an em dash rather than a wrong address. */
      });
    return () => {
      cancelled = true;
    };
  }, [needsEncoder, ingestOverride, streamId, ingestUrl, fetchedIngestUrl]);

  const handleExitExternal = useCallback(() => {
    setExternalMode(false);
  }, []);

  // The hook only reads the permission on mount, so a grant made in system
  // settings would stay invisible until the screen was reopened.
  useEffect(() => {
    if (permission?.granted) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") getPermission();
    });
    return () => sub.remove();
  }, [permission?.granted, getPermission]);

  const choosingDevices = !onScreen && !externalMode && (stage === "idle" || stage === "creating" || stage === "ready");
  const choosingMic = choosingDevices || (onScreen && !gameRequested && !externalMode);
  const toggleMic = useCallback(() => {
    if (choosingMic && !micPaused) {
      cancelAutoStartRef.current();
      setPreviewRequested(false);
      setMicEnabled(value => !value);
    } else if (!micEnabled) {
      // Left off at the start: the publisher opens it and puts it on air.
      setMicMuted(false);
      setMicEnabled(true);
    } else setMicMuted(value => !value);
  }, [choosingMic, micPaused, micEnabled]);
  const toggleCamera = useCallback(() => {
    if (!choosingDevices) {
      if (cameraEnabled) {
        setCameraOff(value => !value);
        return;
      }
      // Asked first: without the permission nothing about the live may change.
      void (async () => {
        const answer = permission?.granted ? permission : await requestPermission().catch(() => null);
        if (!answer?.granted) {
          toastError(t("liveViewer.guestNoCamera"));
          return;
        }
        setCameraOff(false);
        setCameraEnabled(true);
      })();
      return;
    }
    cancelAutoStartRef.current();
    setPreviewRequested(false);
    setCameraEnabled(value => !value);
  }, [choosingDevices, cameraEnabled, permission, requestPermission, t]);
  const requestPreview = useCallback(() => {
    if (!choosingDevices || !streamChecked || (!cameraEnabled && !micEnabled)) return;
    setPreviewRequested(true);
    if (cameraEnabled && permission?.status === "undetermined") void requestPermission();
  }, [choosingDevices, streamChecked, cameraEnabled, micEnabled, permission?.status, requestPermission]);
  // A device that would not open goes back to off, and the live carries on.
  const handleDeviceRefused = useCallback((kind: "camera" | "mic") => {
    if (kind === "camera") setCameraEnabled(false);
    else setMicEnabled(false);
    toastError(t(kind === "camera" ? "liveViewer.guestNoCamera" : "liveViewer.guestNoMic"));
  }, [t]);
  // A new preview per choice, but one publisher for the whole broadcast.
  const publisherKeyRef = useRef("");
  if (choosingDevices) publisherKeyRef.current = `${cameraEnabled}:${micEnabled}`;
  const canAddDevice = stage === "live" && localPublisher;
  const toggleScreenShare = useCallback(() => {
    if (hasGuests && !screenSharing) {
      toastError(t("coHost.stopFirst", "Remove guests before sharing your screen."));
      return;
    }
    setScreenSharing(v => !v);
  }, [hasGuests, screenSharing, t]);
  const handleScreenShareEnded = useCallback(() => setScreenSharing(false), []);
  const canShareScreen = liveScreenShareSupported();
  // A share does not outlive the broadcast.
  useEffect(() => {
    if (stage !== "live") setScreenSharing(false);
  }, [stage]);
  const stopGame = useCallback(() => {
    if (endedRef.current) return;
    setGameRequested(false);
    if (startedFromThisDeviceRef.current) {
      if (!navigation.isFocused()) navigation.goBack();
      onEnd();
    } else {
      endedRef.current = true;
      requestClose();
    }
  }, [navigation, onEnd, requestClose]);
  const backToGame = useCallback(() => {
    if (!game) return;
    // Pushed on top: this screen stays mounted underneath and keeps the
    // stream going; the game's LIVE pill comes back here.
    navigation.navigate(ScreenNames.ArcadeGame, { slug: game.slug, onAir: true });
  }, [game, navigation]);
  const toggleExternal = useCallback(() => {
    setPreviewRequested(false);
    setExternalMode(prev => !prev);
  }, []);
  const lastFlipRef = useRef(0);
  const flipCamera = useCallback(() => {
    const now = Date.now();
    if (now - lastFlipRef.current < 1000) return; // stronger debounce to avoid jitter
    lastFlipRef.current = now;
    setCameraFacing((prev) => (prev === "front" ? "back" : "front"));
  }, []);

  const openDetails = useCallback(() => {
    if (!streamEntity) return;
    // Position the tooltip near the top of the screen (below header)
    setSourceRect({ x: 16, y: 80, width: 200, height: 30 });
    setShowDetailsModal(true);
  }, [streamEntity]);

  const closeDetails = useCallback(() => {
    setShowDetailsModal(false);
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  }, []);

  // Auto-dismiss after inactivity (5s) once opened
  useEffect(() => {
    if (showDetailsModal) {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = setTimeout(() => {
        setShowDetailsModal(false);
      }, 3000);
    }
    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
        inactivityTimerRef.current = null;
      }
    };
  }, [showDetailsModal]);

  const registerActivity = useCallback(() => {
    if (!showDetailsModal) return;
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = setTimeout(() => {
      setShowDetailsModal(false);
    }, 3000);
  }, [showDetailsModal]);

  // Copy handlers now internal to tooltip / overlay components

  // positioning now handled inside tooltip component

  // UI inactivity hide (controls auto-hide after 5s inactivity)
  const bumpUiTimer = useCallback(() => {
    setUiHidden(false);
    if (uiTimerRef.current) clearTimeout(uiTimerRef.current);
    uiTimerRef.current = setTimeout(() => {
      setUiHidden(true);
      setShowDetailsModal(false);
    }, 5000);
  }, []);

  useEffect(() => {
    bumpUiTimer();
    return () => {
      if (uiTimerRef.current) clearTimeout(uiTimerRef.current);
    };
  }, [bumpUiTimer]);

  // Debug: log stage transitions
  const prevStageRef = useRef(stage);
  // Track latest stage for unmount cleanup without re-running effect
  const latestStageRef = useRef(stage);
  const endedRef = useRef(false);
  // Keep a stable reference to end() so unmount cleanup doesn't depend on end identity
  const endRef = useRef(end);
  useEffect(() => {
    endRef.current = end;
  }, [end]);
  useEffect(() => {
    if (prevStageRef.current !== stage) {
      console.log(
        "[LiveProducer] stage transition:",
        prevStageRef.current,
        "->",
        stage
      );
      prevStageRef.current = stage;
    }
    latestStageRef.current = stage;
    if (stage === "live") everLiveRef.current = true;
    // On ended, notify and leave the screen automatically
    // Guard with endedRef so the toast only fires once (not also from onEnd)
    if (stage === "ended" && !endedRef.current) {
      endedRef.current = true;
      discardDeadLaunchRef.current();
      toastSuccess(t("goLive.livestreamEnded"));
      navigation.goBack();
    }
  }, [stage]);

  const prevPermissionRef = useRef(permission?.granted);
  useEffect(() => {
    if (prevPermissionRef.current !== permission?.granted) {
      console.log(
        "[LiveProducer] camera permission changed ->",
        permission?.granted
      );
      prevPermissionRef.current = permission?.granted;
    }
  }, [permission?.granted]);

  /*
   * Whether viewers are getting a picture at all.
   *
   * The preview on this screen is the CAMERA, not the broadcast, so it stays
   * perfect while the encoder starves — and a host has no way to tell the two
   * apart. A web broadcast on 2026-09-01 published 74 frames in 77 seconds at
   * ~37 kbit/s: its one viewer watched a frozen frame, left after seventeen
   * seconds, and the console showed a healthy stream the whole time. The kbps
   * readout was already here; what it lacked was anything saying that number
   * is bad.
   *
   * Two consecutive samples before it is called (2s each) — a keyframe request
   * or a camera flip dips briefly, and a warning that blinks on every hiccup
   * is one a host learns to ignore. A camera the host switched off sends
   * nothing and is not a fault.
   */
  const [starved, setStarved] = useState(false);
  const badStatsRef = useRef(0);
  useEffect(() => {
    if (stage !== "live" || cameraOff) {
      badStatsRef.current = 0;
      setStarved(false);
      return;
    }
    const { fps, bitrateKbps } = publishStats;
    if (typeof bitrateKbps !== "number") return;
    const bad =
      bitrateKbps < STARVED_KBPS || (typeof fps === "number" && fps < STARVED_FPS);
    badStatsRef.current = bad ? badStatsRef.current + 1 : 0;
    setStarved(badStatsRef.current >= STARVED_SAMPLES);
  }, [publishStats, stage, cameraOff]);

  // Debug: publish stats changes (bitrate/fps/dropped)
  const lastStatsRef = useRef(publishStats);
  useEffect(() => {
    if (publishStats !== lastStatsRef.current) {
      const { fps, bitrateKbps, dropped } = publishStats;
      // console.log("[LiveProducer] publish stats update:", {
      //   fps,
      //   bitrateKbps,
      //   dropped,
      // });
      lastStatsRef.current = publishStats;
    }
  }, [publishStats]);

  // Debug: details tooltip open/close events
  const prevDetailsVisibleRef = useRef(showDetailsModal);
  useEffect(() => {
    if (prevDetailsVisibleRef.current !== showDetailsModal) {
      console.log(
        "[LiveProducer] stream details tooltip visibility ->",
        showDetailsModal
      );
      prevDetailsVisibleRef.current = showDetailsModal;
    }
  }, [showDetailsModal]);

  // Debug: external mode toggles
  const prevExternalModeRef = useRef(externalMode);
  useEffect(() => {
    if (prevExternalModeRef.current !== externalMode) {
      console.log("[LiveProducer] externalMode changed ->", externalMode);
      prevExternalModeRef.current = externalMode;
    }
  }, [externalMode]);

  // Debug: camera facing changes
  const prevFacingRef = useRef(cameraFacing);
  useEffect(() => {
    if (prevFacingRef.current !== cameraFacing) {
      console.log("[LiveProducer] cameraFacing changed ->", cameraFacing);
      prevFacingRef.current = cameraFacing;
    }
  }, [cameraFacing]);

  // Disable swipe/gesture dismiss for this screen
  useEffect(() => {
    navigation.setOptions?.({ gestureEnabled: false });
    return () => {
      // component unmount (navigation away) -> ensure end
      const s = latestStageRef.current;
      if (
        localPublisherRef.current && !endedRef.current &&
        (s === "starting" || s === "live" || s === "ending")
      ) {
        console.log("[LiveProducer] unmount cleanup ending stream");
        const fn = endRef.current;
        if (typeof fn === "function") {
          Promise.resolve(fn()).catch(() => {});
        }
      }
      // Navigating away without ever airing follows the same rule as an
      // explicit close: the post advertises a stream that never existed.
      discardDeadLaunchRef.current();
    };
  }, [navigation]);

  // gestureEnabled only stops the iOS swipe. Android back / the back gesture
  // would unmount the screen, and the cleanup above ends the broadcast for
  // every viewer. While on air, route it through the same confirm the
  // on-screen close uses; every deliberate exit sets endedRef first.
  useEffect(() => {
    const unsubscribe = navigation.addListener?.("beforeRemove", (e: any) => {
      const s = latestStageRef.current;
      if (!localPublisherRef.current || endedRef.current || (s !== "starting" && s !== "live")) return;
      e.preventDefault();
      setShowEndConfirm(true);
    });
    return unsubscribe;
  }, [navigation]);

  // A phone on a tripod nobody touches would hit the screen timeout, Android
  // would pause the app and take the camera, and the stream would die.
  useKeepScreenOn(stage === "starting" || stage === "live", "live-producer");

  // no camera handoff delay needed
  // Defer heavy publisher mount until after initial interactions to render instantly
  const [mountPublisher, setMountPublisher] = useState(false);
  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => {
      setMountPublisher(true);
    });
    return () => {
      // @ts-ignore types don't include cancel on web
      task?.cancel?.();
    };
  }, []);

  // If stream is already live or ended, redirect to viewer instead of producer
  // Also detect if the stream started externally (LIVE on load but we never pressed Go Live)
  const [redirecting, setRedirecting] = useState(false);
  const initialRedirectCheckedRef = useRef(false);

  useEffect(() => {
    // Only evaluate redirect once, on first load resolution
    if (initialRedirectCheckedRef.current) return;
    if (streamLoading) return;
    initialRedirectCheckedRef.current = true;
    const status = (
      (streamEntity as any)?.status as string | undefined
    )?.toLowerCase();
    if (status === "ended") {
      // Stream already ended — redirect to viewer for recap
      setRedirecting(true);
      console.log("[LiveProducer] redirecting to LiveViewer due to ENDED status");
      navigation.replace(ScreenNames.LiveViewer as any, {
        tokenId: tokenId || (streamEntity as any)?.tokenId,
        streamKey: streamKeyValue || streamKey,
        streamId: streamEntity?._id,
      });
    } else if (status === "live" || status === "paused") {
      // Stream is already LIVE on load and we didn't start it from this device
      // → must have been started externally (OBS/streaming software)
      if (!startedFromThisDeviceRef.current) {
        console.log("[LiveProducer] stream already LIVE on load — entering external monitoring mode");
        // An externally started stream has aired by definition — it must
        // never be treated as a dead launch on exit.
        everLiveRef.current = true;
        const realStart = (streamEntity as any)?.startedAt
          ? new Date((streamEntity as any).startedAt).getTime()
          : Date.now();
        setStartedAt(realStart);
        setExternalMode(true);
        setPublisherConnected(true);
        markLive();
      }
    }
    setStreamChecked(true);
  }, [
    streamLoading,
    streamEntity,
    streamKeyValue,
    tokenId,
    streamKey,
    navigation,
    markLive,
  ]);

  // Network offline detection: show warning but do NOT end the stream.
  // The backend grace period (LIVE_GRACE_SECONDS) handles temporary disconnections.
  // If the streamer reconnects within the grace window, Livepeer will
  // fire stream.started → backend resumes → viewers see stream.resumed.
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      if (state.isConnected === false || state.isInternetReachable === false) {
        if (stage === "live" || stage === "starting") {
          console.log(
            "[LiveProducer] network offline detected -> stream will be paused by backend grace period"
          );
          toastInfo(t("goLive.networkLostReconnecting"));
        }
      }
    });
    return () => unsub();
  }, [stage]);

  // Switching apps mid-broadcast costs the camera on Android. The publisher
  // re-acquires it on return; this only tells the creator why the picture
  // blinks, so they don't end the stream thinking it froze.
  const liveOnCameraRef = useRef(false);
  liveOnCameraRef.current = stage === "live" && !externalMode && !onScreen;
  const externalLivePicture =
    externalMode && stage === "live"
      ? hlsUrlFor({ playbackId: streamEntity?.playbackId, provider: (streamEntity as any)?.provider } as any)
      : null;
  useEffect(() => {
    let wasLiveInBackground = false;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        wasLiveInBackground = liveOnCameraRef.current;
      } else if (state === "active" && wasLiveInBackground) {
        wasLiveInBackground = false;
        toastInfo(t("goLive.cameraReconnecting"));
      }
    });
    return () => sub.remove();
  }, [t]);

  // Once the camera prompt is permanently denied, asking again is a no-op;
  // the only way back is the system settings page.
  const cameraCanAskAgain = permission?.canAskAgain !== false;
  const onGrantPermission = useCallback(() => {
    if (cameraCanAskAgain) requestPermission();
    else Linking.openSettings().catch(() => {});
  }, [cameraCanAskAgain, requestPermission]);

  // The permission overlay covers the header's close button, so it carries its
  // own way out. Same rule as the header: never end a broadcast unconfirmed.
  const closeFromPermission = useCallback(() => {
    if (stage === "starting" || stage === "live" || stage === "ending") openEndConfirm();
    else requestClose();
  }, [stage, openEndConfirm, requestClose]);

  const onGlobalPress = useCallback(() => {
    bumpUiTimer();
  }, [bumpUiTimer]);

  // console.log({stage, streamKeyValue})

  const hasInput = cameraEnabled || micEnabled;
  const canPreview = previewRequested && hasInput && (!cameraEnabled || !choosingDevices || permission?.granted);
  const startDisabled = gameRequested || !streamKeyValue || !streamEntity?.livepeerId ||
    (choosingDevices && (!streamChecked || !hasInput || (previewRequested && !previewReady)));

  // Picked on the post screen, so the phone's own question comes up by itself.
  const screenAsked = useRef(false);
  const screenReady = !!screenOnly && !startExternal && !externalMode && streamChecked && stage === "ready" && !startDisabled;
  useEffect(() => {
    if (!screenReady || screenAsked.current) return;
    screenAsked.current = true;
    setGameRequested(true);
  }, [screenReady]);

  const cancelAutoStart = useAutoStartLive({
    enabled: !!autoStart,
    waiting: choosingDevices,
    streamChecked,
    needsCameraPrompt: cameraEnabled && permission?.status === "undetermined",
    requestCamera: requestPermission,
    canStart: stage === "ready" && !!hydratedKey && previewReady && !startDisabled,
    onStart,
  });
  cancelAutoStartRef.current = cancelAutoStart;

  const bottomBarProps: React.ComponentProps<typeof ProducerBottomBar> = {
    stage,
    screenOnly: onScreen && !externalMode,
    systemMic: onScreen && Platform.OS === "ios",
    canToggleMic: !externalMode && (choosingMic || micEnabled || canAddDevice),
    canToggleCamera: !externalMode && (choosingDevices || cameraEnabled || canAddDevice),
    needsInput: choosingDevices && !hasInput,
    onPreview: choosingDevices && !previewRequested ? requestPreview : undefined,
    onStart: onScreen && !externalMode ? () => setGameRequested(true) : onStart,
    onEnd: openEndConfirm,
    micMuted,
    cameraOff,
    onToggleMic: toggleMic,
    onToggleCamera: toggleCamera,
    onFlipCamera: flipCamera,
    externalMode,
    onToggleExternal: toggleExternal,
    ...(cameraEnabled && canShareScreen && !externalMode ? { onToggleScreenShare: toggleScreenShare, screenSharing } : null),
    startDisabled,
    ...(cameraEnabled && videoLooksSupported && !externalMode
      ? { onOpenLooks: () => setLooksOpen(true), looksActive: videoLook !== "none" }
      : null),
    ...(!onScreen && studio.supported && !externalMode
      ? { onOpenStudio: () => setStudioOpen(true), studioActive: studio.anyOn }
      : null),
  };
  // Keep the composer and its actions in place as the other overlays time out.
  const liveRow = stage === "live" || stage === "ending";
  const productToken = tokenId ?? streamEntity?.tokenId;
  const liveId = String(streamId || streamEntity?._id || "");
  const canHostGuests = allow && stage === "live" && localPublisher && !onScreen && !externalMode && !screenSharing
    && !streamEntity?.privateLive && !!liveId && !!me && streamEntity?._id === liveId
    && streamEntity.address?.toLowerCase() === me;
  const mixHost = useMemo(() => canHostGuests ? {
    identity: { wallet: me, streamId: liveId, username: user?.username ?? null },
    onOutput: setGuestOutput,
  } : undefined, [canHostGuests, me, liveId, user?.username]);
  const roomLikes = postLikes ?? liveLikes;

  return (
    <Pressable
      onPressIn={onGlobalPress}
      className="flex-1"
      android_disableSound
    >
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="light-content"
      />
      <View className="flex-1 dark-surface bg-black">
        {/* Full-screen camera/publisher as background */}
        <View className="absolute inset-0">
          {redirecting ? (
            <View className="flex-1 items-center justify-center">
              <Text className="text-white/70 text-xs">{t("goLive.openingViewer")}</Text>
            </View>
          ) : mountPublisher && streamChecked && !externalMode && (onScreen ? gameRequested : canPreview) ? (
            <WebRTCPublisher
              mixHost={mixHost}
              streamKey={ingestOverride?.streamKey || streamKey || streamKeyValue || ""}
              playbackId={ingestOverride ? ingestOverride.playbackId : streamEntity?.playbackId}
              provider={ingestOverride ? ingestOverride.provider : (streamEntity as any)?.provider}
              onSelfHostedUnreachable={handleSelfHostedUnreachable}
              active={
                (stage === "starting" || stage === "live") && localPublisher
              }
              facing={cameraFacing}
              micMuted={micMuted}
              cameraOff={cameraOff}
              screenSharing={screenSharing}
              onExtensionShare={setShareId}
              key={onScreen ? "game" : publisherKeyRef.current}
              onDeviceRefused={handleDeviceRefused}
              onPreviewReady={setPreviewReady}
              onGameReady={onScreen ? onStart : undefined}
              onScreenShareEnded={onScreen ? stopGame : handleScreenShareEnded}
              videoLook={videoLook}
              studio={{ ...studio.chain, compositing: studio.compositing }}
              onStats={handlePublishStats}
              onConnected={handlePublisherConnected}
              onError={onScreen ? stopGame : handlePublisherError}
              debug={true}
            />
          ) : externalLivePicture ? (
            // On air from an encoder: the owner watches their own stream here,
            // the same way it shows on their feed card.
            <LiveFeedPreview
              url={externalLivePicture}
              active
              isOwner
              streamId={streamEntity?._id}
              thumbnail={(streamEntity as any)?.thumbnail}
            />
          ) : (
            <View className="flex-1 bg-zinc-900" />
          )}
        </View>

        {/* External streaming overlay: the full setup card before going live;
            once live it folds into a chip so the stream, chat and controls show. */}
        {externalMode && (stage !== "live" || encoderCardOpen) ? (
          <View className="absolute inset-0 bg-zinc-900 items-center justify-center z-10">
            <ExternalStreamingOverlay
              {...credentials}
              streamKeyLoading={streamKeyLoading}
              onExitExternal={handleExitExternal}
              isLive={stage === "live"}
              streamId={(streamEntity as any)?._id || streamId}
              onHide={stage === "live" ? () => setEncoderCardOpen(false) : undefined}
            />
          </View>
        ) : null}

        {/* Permission overlay (not in encoder mode, which needs no camera) */}
        {onScreen && !externalMode && !gameRequested ? (
          <View pointerEvents="none" className="absolute inset-0 items-center justify-center px-8">
            <Text className="text-center text-white">{t("live.screenShare.anyApp")}</Text>
          </View>
        ) : null}
        {streamChecked && previewRequested && cameraEnabled && !onScreen && !externalMode && !permission?.granted ? (
          <View className="absolute inset-0 dark-surface bg-black/80 items-center justify-center z-20">
            <Text className="text-zinc-400 mb-3 text-sm">
              {t("goLive.cameraPermissionRequired")}
            </Text>
            <TouchableOpacity
              onPress={onGrantPermission}
              className="px-5 py-2.5 rounded-[10px] bg-white/10"
              activeOpacity={0.8}
            >
              <Text className="text-white text-xs font-medium">
                {cameraCanAskAgain
                  ? t("goLive.grantPermission")
                  : t("player.openSettings")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleCamera} accessibilityRole="button" className="mt-3 px-5 py-2.5">
              <Text className="text-white text-sm">{t("live.cameraOffAction")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={closeFromPermission}
              className="mt-3 px-5 py-2.5"
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <Text className="text-zinc-400 text-xs">{t("common.goBack")}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Overlay container */}
        <View className="absolute inset-0" pointerEvents="box-none">
          {/* Top gradient */}
          <LinearGradient
            colors={["rgba(0,0,0,0.6)", "rgba(0,0,0,0)"]}
            style={{
              height: 100,
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
            }}
            pointerEvents="none"
          />

          {/* Bottom gradient — now the only thing holding the chat up. The
              messages lost their per-line bubbles, so this shade is what makes
              them readable over a bright frame: it starts higher and ramps
              through a mid stop so the top of the message column is already
              sitting on something. */}
          <LinearGradient
            colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.22)", "rgba(0,0,0,0.60)"]}
            locations={[0, 0.5, 1]}
            style={{
              height: 420,
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
            }}
            pointerEvents="none"
          />

          {/* Main layout */}
          <View className="flex-1" pointerEvents="box-none">
            <View className="flex-1" pointerEvents="box-none">
              {/* The audience opens stats. Closing a local broadcast still asks first. */}
              {!uiHidden || stage === "live" ? (
                <ProducerHeader
                  stage={stage}
                  startTimestamp={startedAt}
                  keepsWhole={keepsWhole}
                  bitrateKbps={publishStats.bitrateKbps || 0}
                  viewers={
                    typeof liveViewers === "number" ? liveViewers : 0
                  }
                  monitor={!localPublisher}
                  starved={starved}
                  micMuted={micMuted}
                  cameraOff={cameraOff}
                  startingHint={
                    stage === "starting"
                      ? publisherConnected
                        ? t("goLive.waitingForLivepeer")
                        : externalMode
                        ? t("goLive.waitingForExternalSource")
                        : t("goLive.settingUpPublisher")
                      : undefined
                  }
                  onRequestClose={requestClose}
                  onShowViewers={() => setViewersOpen(true)}
                  onRequestEndConfirmation={localPublisher ? openEndConfirm : requestClose}
                />
              ) : null}

              {streamEntity?.privateLive?.status === "host" && streamId && stage !== "ended" && !uiHidden ? (
                <View className="flex-row justify-end px-4" pointerEvents="box-none">
                  <PrivateLiveRequestsButton streamId={String(streamId)} />
                </View>
              ) : null}

              {/* Streaming from an encoder: its key and setup stay one tap away. */}
              {externalMode && stage === "live" && !uiHidden ? (
                <View className="items-center mt-2" pointerEvents="box-none">
                  <TouchableOpacity
                    onPress={() => setEncoderCardOpen(true)}
                    className="flex-row items-center gap-2 px-3 h-8 rounded-lg bg-black/60"
                    activeOpacity={0.85}
                    accessibilityRole="button"
                  >
                    <Wifi color="#FFFFFF" size={14} />
                    <Text className="text-white text-xs font-semibold">
                      {t("goLive.encoderChip", "Streaming from your encoder")}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Scheduled banner */}
              {isScheduled &&
              stage !== "live" &&
              stage !== "starting" &&
              !uiHidden ? (
                <View
                  className="mx-4 mt-1"
                  pointerEvents="none"
                >
                  <View className="dark-surface bg-black/60 rounded-xl px-4 py-2.5 items-center">
                    <Text className="text-white font-semibold text-xs">
                      {t("goLive.scheduledStream")}
                    </Text>
                    {scheduledForDate ? (
                      <Text className="text-white/80 text-xs mt-0.5">
                        {t("goLive.scheduledAt", {
                          date: shortDay(scheduledForDate),
                          time: formatClockTime(scheduledForDate),
                        })}
                      </Text>
                    ) : null}
                    <Text className="text-white/60 text-[10px] mt-0.5">
                      {t("goLive.pressGoLiveWhenReady")}
                    </Text>
                  </View>
                </View>
              ) : null}

              {/* Stream title overlay (tap to see stream details). Only while
                  setting up: once live the creator knows what they're
                  streaming and the title just covers the picture. */}
              {!uiHidden && stage !== "live" && stage !== "ending" && streamEntity?.title ? (
                <TouchableOpacity
                  className="px-4 mt-2"
                  activeOpacity={0.7}
                  onPress={openDetails}
                >
                  <Text
                    className="text-white text-sm font-semibold"
                    numberOfLines={1}
                    style={{
                      textShadowColor: "rgba(0,0,0,0.8)",
                      textShadowOffset: { width: 0, height: 1 },
                      textShadowRadius: 3,
                    }}
                  >
                    {streamEntity.title}
                  </Text>
                  {streamEntity.description ? (
                    <Text
                      className="text-white/60 text-[11px] mt-0.5"
                      numberOfLines={1}
                    >
                      {streamEntity.description}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              ) : null}

              {game && stage === "live" && !uiHidden ? (
                <View className="px-3 mt-2 flex-row" pointerEvents="box-none">
                  <Pressable
                    onPress={backToGame}
                    accessibilityRole="button"
                    accessibilityLabel={t("arcade.goLive.backToGame", { defaultValue: "Back to game" })}
                    style={({ pressed }) => [liveGameStyles.backToGame, pressed && { opacity: 0.85 }]}
                  >
                    <Icon name="Gamepad2" size={16} color="#0B0B0D" />
                    <Text style={liveGameStyles.backToGameLabel} numberOfLines={1}>
                      {t("arcade.goLive.backToGame", { defaultValue: "Back to game" })}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {/* Middle spacer */}
              <View className="flex-1" pointerEvents="box-none" />

              {/* Bottom section: Chat + Controls */}
              <View
                pointerEvents="box-none"
                style={{ paddingBottom: 8, flexShrink: 1, minHeight: 0 }}
              >
                {/* TikTok-style join/gift banners */}
                <LiveEventBanner joinEvent={joinEvent} giftEvent={giftEvent} />

                {liveRow ? (
                  shopOpen && <ProducerShopButton tokenId={productToken}
                    controlled={{ open: true, onClose: () => setShopOpen(false) }} />
                ) : (
                  <View className="flex-row justify-end px-3 mb-2" pointerEvents="box-none">
                    <ProducerShopButton tokenId={productToken} visible={!uiHidden} />
                  </View>
                )}

                {/* Floating chat messages + input */}
                <ProducerFloatingChat
                  draftScope={`stream:${streamId || (streamEntity as any)?._id}:producer`}
                  activities={mergedChatActivities}
                  isLive={stage === "live"}
                  canSend={stage === "live" && liveChatEnabled}
                  onSendMessage={handleSendChatMessage}
                  onTyping={liveChat.setTyping}
                  typers={liveChat.typingUsers}
                  onHold={chatTokenId != null && me ? openHeldLine : undefined}
                  onShowReactors={setReactorsFor}
                  me={me}
                  trailing={liveRow ? (
                    <ProducerBottomBar {...bottomBarProps} compact
                      monitor={!localPublisher}
                      liveChat={{ enabled: liveChatEnabled, updating: settingsUpdating, toggle: handleToggleLiveChat }}
                      onOpenShop={productToken != null ? () => setShopOpen(true) : undefined}
                      coHost={mixHost ? (
                        <GuestOutputContext.Provider value={guestOutput}>
                          <CoHostButton host={mixHost.identity} onGuests={setHasGuests} />
                        </GuestOutputContext.Provider>
                      ) : null}
                    />
                  ) : undefined}
                />
                <CommentLikersSheet visible={!!reactorsFor} onClose={() => setReactorsFor(null)} commentId={null} chatMessageId={reactorsFor} />

                {/* Controls: flip, mic, camera, go live / end */}
                {!uiHidden && !liveRow ? (
                  <View className="mt-3">
                    {(stage === "idle" || stage === "creating" || stage === "ready") && streamerProgress ? (
                      <View className="mx-3 mb-2 rounded-xl bg-black/40 px-3 py-2">
                        <Text className="text-white text-xs" numberOfLines={2}>
                          {t("live.progress.level", { level: streamerProgress.level })}
                          {" · "}
                          {t("live.progress.toNext", {
                            minutes: Math.max(0, streamerProgress.nextLevelXp - streamerProgress.xp),
                            level: streamerProgress.level + 1,
                          })}
                        </Text>
                      </View>
                    ) : null}
                    {stage === "idle" || stage === "creating" || stage === "ready" ? <PetInvite /> : null}
                    <ProducerBottomBar {...bottomBarProps} />
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* Floating Reaction Bubbles */}
          <ReactionOverlay flow={reactionFlow} />

          {/* Tip Animations Overlay */}
          <GiftShowOverlay items={tipEffects} warm={stage === "live"} sound={hostGiftVolume} />
          <TipCoinFlight items={tipEffects} />

          {/* Stream paused overlay with countdown */}
          {streamPaused && stage === "live" ? (
            <View
              className="absolute inset-0 z-30 items-center justify-center dark-surface bg-black/70"
              pointerEvents="box-none"
            >
              <View className="mx-8 items-center">
                <Text className="text-white font-semibold text-sm">
                  {t("goLive.connectionInterrupted")}
                </Text>
                <Text className="text-white/70 text-xs mt-1 text-center">
                  {t("goLive.streamPausedReconnecting")}
                </Text>
                {graceCountdown > 0 ? (
                  <View className="mt-3 items-center">
                    <Text className="text-white font-bold text-2xl">
                      {Math.floor(graceCountdown / 60)}:
                      {String(graceCountdown % 60).padStart(2, "0")}
                    </Text>
                    <Text className="text-white/70 text-xs mt-1">
                      {t("goLive.streamWillEnd")}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>

        {/* Stream details tooltip */}
        <StreamDetailsTooltip
          visible={showDetailsModal && !uiHidden}
          sourceRect={sourceRect}
          streamEntity={streamEntity}
          streamKeyValue={credentials.encoderKey}
          serverUrl={credentials.serverUrl}
          streamKeyLoading={streamKeyLoading}
          streamKeyError={streamKeyError}
          onClose={closeDetails}
          onInteract={registerActivity}
        />

        {/* End stream confirmation */}
        <GlassModal
          visible={showEndConfirm}
          onClose={closeEndConfirm}
          backdropScope="panel"
        >
          <View className="mx-8 p-6">
            <Text className="text-white font-bold text-lg mb-2">
              {t("goLive.endStreamConfirmTitle")}
            </Text>
            <Text className="text-white/70 text-xs leading-5 mb-5">
              {t("goLive.endStreamConfirmBody")}
            </Text>
            <View className="flex-row justify-end">
              <TouchableOpacity
                onPress={closeEndConfirm}
                className="px-4 h-10 rounded-[10px] items-center justify-center bg-white/10 mr-3"
                activeOpacity={0.85}
              >
                <Text className="text-white text-xs font-semibold">
                  {t("common.continue")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmEnd}
                className="px-5 h-10 rounded-[10px] items-center justify-center bg-white"
                activeOpacity={0.9}
              >
                <Text className="text-black text-xs font-semibold">
                  {t("postOptions.endStream")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </GlassModal>

        <MessageMenuHost menu={lineActions} key={chatTokenId}>
          {(heldLine, close) => (
            <ProducerChatHold
              held={heldLine}
              onClose={close}
              me={me}
              tokenId={chatTokenId}
              reactionsOf={reactionsOf}
              addReaction={liveChat.addReaction}
              removeReaction={liveChat.removeReaction}
              deleteMessage={liveChat.deleteMessage}
              canModerateUser={liveChat.canModerateUser}
            />
          )}
        </MessageMenuHost>

        {/* Camera looks. Rendered last so it sits over the preview, and only
            where native processors exist to back it. */}
        {videoLooksSupported ? (
          <VideoLookSheet
            visible={looksOpen}
            active={videoLook}
            onSelect={setVideoLook}
            onClose={() => setLooksOpen(false)}
          />
        ) : null}

        {!!liveId && <BroadcasterViewersSheet streamId={liveId} visible={viewersOpen}
          onClose={() => setViewersOpen(false)} live
          summary={stage === "live" ? (
            <View className="flex-row flex-wrap items-center gap-3 py-2">
              {peakViewers > 0 && <Text className="text-sm text-white">{t("live.peak", { count: peakViewers })}</Text>}
              {roomLikes > 0 && <Text className="text-sm text-white">{t("live.likes", { count: roomLikes })}</Text>}
              {!!publishStats.bitrateKbps && publishStats.bitrateKbps > 0 && (
                <Text className="text-sm text-white">{publishStats.bitrateKbps}{t("copy.0d59864b14b3", { defaultValue: " kbps" })}</Text>
              )}
              <StreamWichMeterChip />
            </View>
          ) : undefined} />}

        {/* The phone studio, only where this binary has it. */}
        {studio.supported ? (
          <StudioSheet visible={studioOpen} studio={studio} shareId={shareId} onClose={() => setStudioOpen(false)} />
        ) : null}
      </View>
    </Pressable>
  );
};

export default LiveProducerScreen;

const liveGameStyles = StyleSheet.create({
  backToGame: {
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
  },
  backToGameLabel: { color: "#0B0B0D", fontSize: 13, fontWeight: "600" },
});
