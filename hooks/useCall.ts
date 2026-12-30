import { ensureWalletSession } from '../libs/wallet-session';
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Platform, PermissionsAndroid, AppState, DeviceEventEmitter } from "react-native";
import createAgoraRtcEngine, {
  type IRtcEngine, type IRtcEngineEx, type IRtcEngineEventHandler, type VideoCanvas,
  VideoSourceType, LocalVideoStreamState, LocalVideoStreamReason, VideoContentHint, RenderModeType, ChannelProfileType, ClientRoleType, RawAudioFrameOpModeType,
  BackgroundSourceType, BackgroundBlurDegree, SegModelType, FeatureType, type VirtualBackgroundSource,
} from "react-native-agora";
import { CALL_BACKGROUNDS, colorNumber, loadCallBackground, loadCallBackgroundPhoto, pathFromUri, saveCallBackground, type CallBackgroundId } from "../libs/callBackground";
import { supabase, fetchAgoraToken, walletScopedClient } from "../services/supabase";
import { useAuth } from "../context/AuthContext";
import { createLogger } from "../libs/logger";
import { apiClient } from "../libs/api.client";
import { peerTakesMyCalls, takesCallFrom } from "../services/callPrivacy";
import { formatCallDuration } from "../libs/callDuration";
import { visualActivity } from "../libs/visualActivity";
import { reportError } from "../libs/errorReporter";
import { revokeAudioFocus } from "../libs/audioFocus";
import { holdCallAudio, type CallAudioHold } from "../libs/callAudioSession";
import { revokeAllFeedVideo } from "../libs/feedVideoFocus";
import { endGuestLinkForCall } from "../libs/guest-room";
import { moderateCall, NO_CALL_MODERATION, readCallModeration, removedMinutesLeft, type CallModAction, type GroupCallModeration } from "../libs/groupCallModeration";
import { holdGroupCallPresence, sendGroupCallMod, updateGroupCallPresence, readGroupCallRoster, groupCallLoad, groupCallChannel, groupCallUid, GROUP_CALL_MAX_RING, PUBLIC_CHAT_CALL_ID } from "../libs/groupCall";
import { startCallRingtone, stopCallRingtone } from "../libs/call-ringtone";
import { playRingback, ringbackUri } from "../libs/call-ringback";
import { callScreenUid, isCallScreenUid, isScreenUid, screenOwnerUid } from "../libs/callScreenShare";
import { callScreenShareSupported, clearCallScreenShare, prepareCallScreenShare, showBroadcastPicker } from "../modules/media-bridge";
import { toastError, toastInfo, toastWarning } from "../libs/toast";
import i18n from "i18next";

const log = createLogger("useCall");
export interface CallSession {
  id: string; caller_address: string; recipient_address: string;
  status: "ringing" | "connected" | "ended"; call_type: "audio" | "video";
  signaling_data?: any; created_at: string;
  /** Set on a group call: the group whose room this is. */
  group_id?: string | null; group_name?: string | null;
}
/** Someone else in a group call's room. */
export interface GroupParticipant {
  uid: number;
  /** From the room's presence; null for the moment between joining and announcing. */
  wallet: string | null;
  audio: boolean; video: boolean; speaking: boolean;
  /** A moderator muted them: nobody in the call hears them until a moderator unmutes them. */
  modMuted?: boolean;
}
export interface GroupCallTarget { id: string; name: string }
/** How a call finished, kept briefly so the stage can say so and offer a way back. */
export type CallOutcome = "ended" | "declined" | "no_answer" | "missed";
export interface CallSummary {
  peerAddress: string; callType: "audio" | "video"; outcome: CallOutcome;
  /** Formatted length of a call that connected; null for one that never did. */
  duration: string | null;
  /** Set when it was a group call: the group's name stands in for the peer. */
  groupName?: string | null;
}
export interface UseCallReturn {
  isGroupCall: boolean;
  groupParticipants: GroupParticipant[];
  /** Is your own microphone picking up speech right now (group tiles). */
  selfSpeaking: boolean;
  /** Every camera slot in this group call is taken by someone else: yours stays off until one frees up. */
  groupCamerasFull: boolean;
  /**
   * Ring the group's members (notification + incoming screen) and open its
   * room. Refused with a toast when the room is full; a video call starts
   * with the camera off when the cameras are.
   */
  startGroupCall: (group: GroupCallTarget, members: string[], callType?: "audio" | "video") => Promise<void>;
  /** Step into a group's room without ringing anyone (Public Chat, or a call already going). Same limits. */
  joinGroupCall: (group: GroupCallTarget, callType?: "audio" | "video") => Promise<void>;
  /** Latest voice levels (0..1) in a group call: each uid heard, and you as 0. */
  readGroupLevels: () => Map<number, number>;
  /** Who the chat's moderators muted or removed in this group call, and whether you are one of them. */
  groupModeration: GroupCallModeration;
  /** A moderator muted you: the mic stays off until one unmutes you. */
  modMuted: boolean;
  moderateGroupMember: (wallet: string, action: CallModAction) => Promise<boolean>;
  /** The caller's side while the other phone is still ringing. */
  isRinging: boolean;
  /** While ringing: the other person's device has the call ("Ringing"), not just the server ("Calling"). */
  peerReached: boolean;
  /** Your own connection dropped and the call is trying to get back. */
  isReconnecting: boolean;
  callSummary: CallSummary | null; dismissCallSummary: () => void;
  isCallActive: boolean; isIncoming: boolean; currentCall: CallSession | null;
  isConnecting: boolean; isMuted: boolean; isSpeakerOn: boolean; isCameraOff: boolean;
  callStartedAt: number | null; remoteUid: number | null; peerAddress: string;
  localCanvas: VideoCanvas; remoteCanvas: VideoCanvas; localVideoEpoch: number; remoteVideoEpoch: number;
  startCall: (recipientAddress: string, callType?: "audio" | "video") => Promise<void>;
  endCall: () => void; acceptCall: () => void; rejectCall: () => void;
  /** Answer from the phone's call screen (CallKit / Android call notification), even with the app in the background. */
  acceptCallById: (sessionId: string) => Promise<void>;
  /** Decline from the phone's call screen. */
  declineCallById: (sessionId: string) => Promise<void>;
  setNativeMute: (sessionId: string, muted: boolean) => boolean;
  toggleMute: () => void; toggleSpeaker: () => void; toggleCamera: () => void; switchCamera: () => void;
  setCallMessageHandler: (handler: ((content: string) => void) | null) => void;
  isMinimized: boolean; setMinimized: (minimized: boolean) => void;
  /** The call's room once it is live (`dm-call-<id>` or `group-call-<group>`), for subtitles. */
  captionRoom: string | null;
  /** Wallets whose subtitles this call shows: the two people, or everyone in the group room. */
  captionSpeakers: string[];
  /**
   * Raw 16 kHz mono 16-bit microphone frames, for live subtitles. Returns a
   * stop function. Frames keep coming while muted; the caller gates on that.
   */
  tapMicrophone: (onFrame: (pcm: Uint8Array) => void) => () => void;
  /** Everyone else's volume (100 = normal), lowered under a dubbed line. */
  setCallVolume: (volume: number) => void;
  /** What is behind you on a video call: off, blur, a scene or your photo. Remembered between calls. */
  callBackground: CallBackgroundId;
  /** Whether this phone can run the background effect (known once a video call has started). */
  callBackgroundSupported: boolean;
  /** Pick a background. `photo` is a file:// uri, for 'photo'. */
  setCallBackground: (id: CallBackgroundId, photo?: string | null) => void;
  /** This phone can share its whole screen into the call that is up. */
  screenShareAvailable: boolean;
  /** Your phone's screen is going into the call. */
  isSharingScreen: boolean;
  toggleScreenShare: () => void;
  /** The other person is sharing their screen (1:1 calls). */
  peerScreenOn: boolean;
  /** Where their screen draws: fitted, never cropped. */
  peerScreenCanvas: VideoCanvas;
  /** Bumped when their screen starts decoding, so the surface redraws. */
  peerScreenEpoch: number;
  /** A screen someone shares into this group call from a computer: the newest one when several do. */
  groupScreen: GroupScreen | null;
  /** Where that group screen draws: fitted, never cropped. */
  groupScreenCanvas: VideoCanvas;
  /** Bumped when that screen starts decoding, so the surface redraws. */
  groupScreenEpoch: number;
}
/** A shared screen in a group call: its own uid in the room, and whose it is once the roster says. */
export interface GroupScreen { uid: number; wallet: string | null }
/**
 * Plain numbers on purpose (VideoSourceCamera = 0, RenderModeHidden = 1): the
 * enums would load react-native-agora as the app opens, and on iPhone its
 * native module switches the audio session to non-mixing playback and
 * activates it, which stopped the viewer's Spotify, Apple Music or YouTube
 * Music every time the app opened (Requests board df1f68f6). Agora now loads
 * only when a call, stage or game voice actually starts, so nothing that runs
 * while the hook renders may touch its enums (checked in
 * __tests__/libs/agoraLoadsLate.test.ts).
 */
const CAMERA = 0 as VideoSourceType.VideoSourceCamera;
const SCREEN = 2 as VideoSourceType.VideoSourceScreen;
const REMOTE = 9 as VideoSourceType.VideoSourceRemote;
const HIDDEN = 1 as RenderModeType.RenderModeHidden;
const FIT = 2 as RenderModeType.RenderModeFit;
const LOCAL_CANVAS: VideoCanvas = { uid: 0, sourceType: CAMERA, renderMode: HIDDEN };
type GroupRemote = { audio: boolean; video: boolean; silenced?: boolean };
type CallMedia = {
  engine: IRtcEngine; handler: IRtcEngineEventHandler; closed: boolean;
  /** Keeps the iPhone's audio session with this call until it ends. */
  audio: CallAudioHold;
  /** A tap owns the handset route until iOS finishes restoring the session. Accessories take priority. */
  iosRoute?: "switching" | "external" | "loudspeaker";
  remotes: Map<number, GroupRemote>; releasePresence: (() => void) | null;
  /** Re-reads who the moderators muted or removed (group calls). */
  modTimer?: ReturnType<typeof setInterval> | null;
  microphonePublicationPaused?: boolean;
  channelJoining?: boolean;
  /** A voice call turned video receiving on to show a shared screen. */
  screenVideoOn?: boolean;
  /** Your own screen: a second member of the room, so a screen is told apart from a person. */
  screen?: { uid: number; channel: string; token: string; state: "starting" | "on" | "off"; joined: boolean };
  /** Screens shared into a group call with a picture right now, oldest first. */
  screens?: number[];
  /** This side sends its camera into the room (a video call, or a voice call someone turned video on in). */
  cameraPublished?: boolean;
  appliedBackground?: { id: CallBackgroundId; photo: string | null };
  /** iOS may accept a preview request before the camera can process effects. */
  backgroundStartup?: "starting" | "retry" | "ready" | "unsupported";
  /** The other person dropped off the network; the call waits this long for them to come back. */
  peerLostTimer?: ReturnType<typeof setTimeout> | null;
};

/** One line per group call that ends, so "it never connected" can be told apart from "nobody else came". */
function traceGroupCall(call: CallSession, media: CallMedia, startedAt: number | null, reason?: string): void {
  try {
    reportError("GroupCall", [startedAt == null ? "ended before anyone joined" : "ended"], {
      level: "warn",
      metadata: {
        type: call.call_type, reason: reason ?? null, connection: media.engine.getConnectionState(),
        openSeconds: Math.round((Date.now() - new Date(call.created_at).getTime()) / 1000),
        liveSeconds: startedAt == null ? null : Math.round((Date.now() - startedAt) / 1000),
        others: media.remotes.size,
      },
    });
  } catch { /* only a trace */ }
}

/** Sent by the push layer when an incoming call push lands while the app is open. */
export const CALL_RING_NUDGE = "riftn-call-ring";
/** How long a 1:1 call waits for the other person after their connection drops. */
const PEER_LOST_GRACE_MS = 30_000;
/** The starter's own side of a group call has no row of its own. */
const isSessionId = (id: string) => id !== "pending" && !id.startsWith("group:");
/**
 * How long a 1:1 call rings before the caller gives up, counted from the tap.
 * Just inside the other phone's 45s ring window, so the call ends as "no
 * answer" on this side instead of the callee's timeout reading as a decline.
 */
const CALL_RING_MS = 40_000;
const CALL_STATUS_POLL_MS = 1500;

export function useCall(): UseCallReturn {
  const [isCallActive, setIsCallActive] = useState(false);
  const [isIncoming, setIsIncoming] = useState(false);
  const [currentCall, setCurrentCall] = useState<CallSession | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isMuted, setMutedState] = useState(false);
  const mutedRef = useRef(false);
  const setIsMuted = useCallback((muted: boolean) => {
    mutedRef.current = muted;
    setMutedState(muted);
  }, []);
  const [isSpeakerOn, setIsSpeakerOn] = useState(false);
  const speakerRef = useRef(false);
  const [isCameraOff, setIsCameraOff] = useState(true);
  const [callStartedAt, setCallStartedAt] = useState<number | null>(null);
  const [remoteUid, setRemoteUid] = useState<number | null>(null);
  // Bumped when the other person's video starts decoding. The remote surface
  // is keyed on it: a surface attached before the first frame could stay black
  // until the call was minimised and reopened (which remounted it).
  const [remoteVideoEpoch, setRemoteVideoEpoch] = useState(0);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [peerScreenUid, setPeerScreenUid] = useState<number | null>(null);
  const [peerScreenOn, setPeerScreenOn] = useState(false);
  const [peerScreenEpoch, setPeerScreenEpoch] = useState(0);
  const [groupScreen, setGroupScreen] = useState<GroupScreen | null>(null);
  const [groupScreenEpoch, setGroupScreenEpoch] = useState(0);
  const [localVideoEpoch, setLocalVideoEpoch] = useState(0);
  const [isMinimized, setMinimized] = useState(false);
  const [callSummary, setCallSummary] = useState<CallSummary | null>(null);
  const [peerReached, setPeerReached] = useState(false);
  const [localReconnecting, setLocalReconnecting] = useState(false);
  const [peerReconnecting, setPeerReconnecting] = useState(false);
  const isReconnecting = localReconnecting || peerReconnecting;
  /** The engine is in the channel, so the caller's waiting tone can play through it. */
  const [channelJoined, setChannelJoined] = useState(false);
  /** Call credentials asked for while the phone rings, so answering skips that round trip. */
  const tokenPrefetchRef = useRef<{ channel: string; request: ReturnType<typeof fetchAgoraToken> } | null>(null);
  /** The caller's check on the ringing row: answered, declined, or reached the other device. */
  const ringPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [groupParticipants, setGroupParticipants] = useState<GroupParticipant[]>([]);
  const [selfSpeaking, setSelfSpeaking] = useState(false);
  const [groupCamerasFull, setGroupCamerasFull] = useState(false);
  const camerasFullRef = useRef(false);
  /** Set for a group video call joined while every camera slot was taken. */
  const startCameraOffRef = useRef(false);
  /** Your camera is being sent. Group calls announce it so others can count cameras. */
  const camOnRef = useRef(false);
  /** What this device announces in its group room, re-sent when the camera changes. */
  const groupPresenceRef = useRef<{ groupId: string; uid: number; wallet: string; type: "audio" | "video" } | null>(null);
  /** Reading a room before stepping in: a second tap waits for it. */
  const joiningGroupRef = useRef(false);
  const [callBackground, setCallBackgroundState] = useState<CallBackgroundId>(() => loadCallBackground());
  const [callBackgroundSupported, setCallBackgroundSupported] = useState(true);
  const callBackgroundRef = useRef<{ id: CallBackgroundId; photo: string | null } | null>(null);
  if (!callBackgroundRef.current) {
    const id = loadCallBackground();
    callBackgroundRef.current = { id, photo: id === "photo" ? loadCallBackgroundPhoto() : null };
  }
  const rosterRef = useRef<Map<number, string>>(new Map());
  const [groupModeration, setGroupModeration] = useState<GroupCallModeration>(NO_CALL_MODERATION);
  const moderationRef = useRef<GroupCallModeration>(NO_CALL_MODERATION);
  const [modMuted, setModMuted] = useState(false);
  const modMutedRef = useRef(false);
  const speakingRef = useRef<Set<number>>(new Set());
  const levelsRef = useRef<Map<number, number>>(new Map());
  /** When the others' report last came in: a stale one (nobody heard since) reads as quiet. */
  const levelsAtRef = useRef(0);
  /** Ring rows a group call's starter wrote, so an unanswered start can stop the phones. */
  const groupRingIdsRef = useRef<string[]>([]);
  const summaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissCallSummary = useCallback(() => {
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    summaryTimerRef.current = null;
    setCallSummary(null);
  }, []);
  const { user } = useAuth();
  const userAddress = (user?.walletAddress || user?.address || "").toLowerCase();
  const callClient = useMemo(() => userAddress ? walletScopedClient(userAddress) : supabase, [userAddress]);
  const currentCallRef = useRef<CallSession | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const generationRef = useRef(0);
  const ringCheckRef = useRef<{ wallet: string; generation: number; recover: boolean } | null>(null);
  const joiningRef = useRef(false);
  const mediaRef = useRef<CallMedia | null>(null);
  const callTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callMessageHandlerRef = useRef<((content: string) => void) | null>(null);
  /** The chat this call was placed from. Its notes go there even if that chat is closed, or another one is open, by the end. */
  const callNoteRef = useRef<((content: string) => void) | null>(null);
  const setCallMessageHandler = useCallback((handler: ((content: string) => void) | null) => {
    callMessageHandlerRef.current = handler;
  }, []);
  const publishCall = useCallback((call: CallSession | null) => {
    if (!call || !currentCallRef.current) {
      speakerRef.current = !!call && (call.call_type === "video" || !!call.group_id);
      setIsSpeakerOn(speakerRef.current);
      setIsMuted(false);
    }
    currentCallRef.current = call;
    setCurrentCall(call);
  }, [setIsMuted]);
  const clearTimeouts = useCallback(() => {
    if (callTimeoutRef.current) clearTimeout(callTimeoutRef.current);
    callTimeoutRef.current = null;
    if (ringPollRef.current) clearInterval(ringPollRef.current);
    ringPollRef.current = null;
  }, []);
  const markEnded = useCallback(async (call: CallSession | null, answered = true) => {
    if (!call) return;
    const ringIds = groupRingIdsRef.current;
    groupRingIdsRef.current = [];
    try {
      // A group call nobody picked up stops every phone it set ringing. Once
      // somebody is in the room, leaving it is just leaving; the rest carry on.
      if (call.group_id && ringIds.length && !answered) {
        await callClient.from("call_sessions").update({ status: "ended" }).in("id", ringIds).eq("status", "ringing");
      }
      if (!isSessionId(call.id)) return;
      await callClient.from("call_sessions").update({ status: "ended" }).eq("id", call.id);
    }
    catch (error) { log.warn("Call status update failed", error); }
  }, [callClient]);
  const disposeMedia = useCallback((media: CallMedia | null) => {
    if (!media || media.closed) return;
    media.closed = true;
    if (media.modTimer) clearInterval(media.modTimer);
    media.modTimer = null;
    if (media.peerLostTimer) clearTimeout(media.peerLostTimer);
    media.peerLostTimer = null;
    try { media.releasePresence?.(); } catch (error) { log.warn("Group presence release failed", error); }
    media.releasePresence = null;
    media.remotes.clear();
    const engine = media.engine;
    if (media.screen) {
      const { uid, channel, joined } = media.screen;
      clearCallScreenShare();
      try { engine.stopScreenCapture(); } catch (error) { log.warn("Screen share stop failed", error); }
      if (joined) {
        try { (engine as IRtcEngineEx).leaveChannelEx({ channelId: channel, localUid: uid }); } catch (error) { log.warn("Screen share leave failed", error); }
      }
    }
    // Each operation is independent: one native failure must not skip release.
    const operations = [
      () => engine.unregisterEventHandler(media.handler),
      () => engine.stopPreview(),
      () => engine.muteLocalVideoStream(true),
      () => engine.enableLocalVideo(false),
      () => engine.muteLocalAudioStream(true),
      () => engine.enableLocalAudio(false),
      () => engine.leaveChannel(),
      () => engine.release(),
    ];
    operations.forEach(operation => { try { operation(); } catch (error) { log.warn("Call teardown error", error); } });
    media.audio.release();
  }, []);
  const finishCall = useCallback(async (reason?: Exclude<CallOutcome, "ended">, notifyPeer = true) => {
    const call = currentCallRef.current;
    const startedAt = startedAtRef.current;
    generationRef.current += 1;
    joiningRef.current = false;
    stopCallRingtone();
    publishCall(null);
    clearTimeouts();
    const media = mediaRef.current;
    if (call?.group_id && media) traceGroupCall(call, media, startedAt, reason);
    mediaRef.current = null;
    disposeMedia(media);
    startedAtRef.current = null;
    setCallStartedAt(null); setRemoteUid(null); setIsCallActive(false);
    setPeerScreenUid(null); setPeerScreenOn(false); setGroupScreen(null); setIsSharingScreen(false);
    setIsIncoming(false); setIsConnecting(false); setMinimized(false);
    setIsCameraOff(true);
    setPeerReached(false); setLocalReconnecting(false); setPeerReconnecting(false); setChannelJoined(false);
    tokenPrefetchRef.current = null;
    setGroupParticipants([]); setSelfSpeaking(false); setGroupCamerasFull(false);
    camerasFullRef.current = false; startCameraOffRef.current = false; camOnRef.current = false; groupPresenceRef.current = null;
    rosterRef.current = new Map(); speakingRef.current = new Set(); levelsRef.current = new Map();
    moderationRef.current = NO_CALL_MODERATION; setGroupModeration(NO_CALL_MODERATION);
    modMutedRef.current = false; setModMuted(false);
    visualActivity.setCall(false, false);
    // Only the person who placed the call writes the note, into the chat they
    // placed it from. A group call never has one.
    const writeNote = callNoteRef.current;
    callNoteRef.current = null;
    if (call && startedAt != null && !call.group_id) {
      writeNote?.(`📞 ${call.call_type === "video" ? "Video" : "Voice"} call ended · ${formatCallDuration(startedAt)}`);
    }
    const outcome: CallOutcome | null = startedAt != null ? "ended" : reason ?? null;
    if (call && outcome) {
      if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
      setCallSummary({
        peerAddress: call.group_id ? call.caller_address
          : call.caller_address === userAddress ? call.recipient_address : call.caller_address,
        callType: call.call_type, outcome,
        duration: startedAt != null ? formatCallDuration(startedAt) : null,
        groupName: call.group_id ? call.group_name || "" : null,
      });
      summaryTimerRef.current = setTimeout(() => { summaryTimerRef.current = null; setCallSummary(null); }, 6000);
    }
    if (notifyPeer) await markEnded(call, startedAt != null);
  }, [publishCall, clearTimeouts, disposeMedia, markEnded, userAddress]);
  const endCall = useCallback(() => finishCall(), [finishCall]);
  const finishCallRef = useRef(finishCall);
  finishCallRef.current = finishCall;
  /** The far side closed the call. Before anyone answered, that is a decline (ours) or a missed call (theirs). */
  const remoteClosed = useCallback(() => {
    const call = currentCallRef.current;
    if (!call) return;
    if (call.group_id) {
      // One member hanging up is not the end of a group call. The only ping
      // that matters is the starter cancelling while this phone still rings.
      if (startedAtRef.current == null && !joiningRef.current && call.status === "ringing"
        && call.recipient_address === userAddress) void finishCall("missed");
      return;
    }
    if (startedAtRef.current != null || joiningRef.current || call.status !== "ringing") { void finishCall(); return; }
    if (call.caller_address === userAddress) {
      callNoteRef.current?.(call.call_type === "video" ? "📵 Video call declined" : "📵 Voice call declined");
      void finishCall("declined");
    } else void finishCall("missed");
  }, [finishCall, userAddress]);
  const remoteClosedRef = useRef(remoteClosed);
  remoteClosedRef.current = remoteClosed;

  /** Push the room's remotes, names and talkers into render state. */
  const syncGroup = useCallback((media: CallMedia) => {
    if (media.closed) return;
    const roster = rosterRef.current;
    const speaking = speakingRef.current;
    const { muted, removed } = moderationRef.current;
    const now = Date.now();
    const out = new Set(removed.filter(entry => new Date(entry.until).getTime() > now).map(entry => entry.wallet));
    const people: GroupParticipant[] = [];
    for (const [uid, remote] of media.remotes) {
      const wallet = roster.get(uid) ?? null;
      const silenced = !!wallet && (muted.includes(wallet) || out.has(wallet));
      // Muted or removed by a moderator: silent on every phone, not just theirs.
      if (silenced !== !!remote.silenced) {
        remote.silenced = silenced;
        try { media.engine.muteRemoteAudioStream(uid, silenced); } catch (error) { log.warn("Remote mute failed", error); }
      }
      if (wallet && out.has(wallet)) continue;
      people.push({
        uid, wallet, audio: remote.audio && !silenced, video: remote.video, speaking: speaking.has(uid) && !silenced,
        modMuted: !!wallet && muted.includes(wallet),
      });
    }
    setGroupParticipants(people);
    // The newest shared screen goes on the big stage; its owner is the person uid under it.
    const screens = media.screens ?? [];
    const screenUid = screens.length ? screens[screens.length - 1] : null;
    const screen = screenUid == null ? null : { uid: screenUid, wallet: roster.get(screenOwnerUid(screenUid)) ?? null };
    setGroupScreen(previous => (previous?.uid === screen?.uid && previous?.wallet === screen?.wallet ? previous : screen));
  }, []);

  /**
   * What the chat's moderators decided for this call: a removed person leaves,
   * a muted one has their mic held off, and every other phone silences and
   * hides them too.
   */
  const applyModeration = useCallback((media: CallMedia, next: GroupCallModeration) => {
    if (media.closed || mediaRef.current !== media) return;
    moderationRef.current = next;
    setGroupModeration(next);
    const me = userAddress?.toLowerCase() ?? "";
    if (me && removedMinutesLeft(next, me) > 0) {
      toastInfo(i18n.t("calls.removedByMod", "A moderator removed you from this call"));
      void finishCallRef.current();
      return;
    }
    const muted = !!me && next.muted.includes(me);
    if (muted !== modMutedRef.current) {
      modMutedRef.current = muted;
      setModMuted(muted);
      if (muted) {
        try { media.engine.muteLocalAudioStream(true); } catch (error) { log.warn("Mod mute failed", error); }
        setIsMuted(true);
        toastInfo(i18n.t("calls.mutedByMod", "A moderator muted you"));
      } else {
        toastInfo(i18n.t("calls.unmutedByMod", "A moderator unmuted you. Tap the mic to talk."));
      }
    }
    syncGroup(media);
  }, [userAddress, syncGroup, setIsMuted]);
  const refreshModeration = useCallback((media: CallMedia, groupId: string) => {
    readCallModeration(groupId).then(next => applyModeration(media, next)).catch(error => log.warn("Call moderation read failed", error));
  }, [applyModeration]);

  /**
   * Puts the chosen background on the camera, or takes it off. Agora's virtual
   * background runs inside the call SDK on the phone, before the picture is
   * sent, so the other side sees the effect and nothing else changes.
   */
  const applyBackground = useCallback((media: CallMedia, picked = false) => {
    const { engine } = media;
    if (media.backgroundStartup === "retry") media.backgroundStartup = "starting";
    const { id, photo } = callBackgroundRef.current ?? { id: "none" as const, photo: null };
    try {
      if (id === "none") {
        engine.enableVirtualBackground(false, {}, {});
        media.appliedBackground = undefined;
        return;
      }
      const choice = CALL_BACKGROUNDS.find(entry => entry.id === id);
      const source: VirtualBackgroundSource = id === "blur"
        ? { background_source_type: BackgroundSourceType.BackgroundBlur, blur_degree: BackgroundBlurDegree.BlurDegreeHigh }
        : id === "photo" && photo
          ? { background_source_type: BackgroundSourceType.BackgroundImg, source: pathFromUri(photo) }
          : id === "photo"
            ? { background_source_type: BackgroundSourceType.BackgroundBlur, blur_degree: BackgroundBlurDegree.BlurDegreeHigh }
            : { background_source_type: BackgroundSourceType.BackgroundColor, color: colorNumber(choice?.color ?? "#111318") };
      const result = engine.enableVirtualBackground(true, source, { modelType: SegModelType.SegModelAi });
      if (result < 0) log.warn("Virtual background refused", { result, id });
      if (Platform.OS === "ios" && result === -4) media.backgroundStartup = "unsupported";
      if (result >= 0) {
        media.appliedBackground = { id, photo };
        return;
      }
    } catch (error) {
      log.warn("Virtual background failed", error);
    }
    // A startup failure can be temporary. Agora reports unsupported hardware as -4.
    if (media.backgroundStartup === "starting") {
      media.backgroundStartup = "retry";
      return;
    }
    if (media.backgroundStartup === "ready") {
      // Keep the last working effect and let the caller try another preset.
      const previous = media.appliedBackground ?? { id: "none" as const, photo: null };
      callBackgroundRef.current = previous;
      setCallBackgroundState(previous.id);
      if (picked) saveCallBackground(previous.id);
      toastError(i18n.t("calls.modFailed", "Couldn't do that. Try again."));
      return;
    }
    setCallBackgroundSupported(false);
    if (picked) {
      callBackgroundRef.current = { id: "none", photo: null };
      setCallBackgroundState("none");
      saveCallBackground("none");
      toastError(i18n.t("calls.backgroundFailed", "Background effects can't run on this device."));
    }
  }, []);
  const restoreBackground = useCallback((media: CallMedia) => {
    if (media.backgroundStartup === "unsupported") return;
    let supported = true;
    try { supported = media.engine.isFeatureAvailableOnDevice(FeatureType.VideoVirtualBackground) !== false; } catch { supported = true; }
    if (Platform.OS === "ios") media.backgroundStartup = supported ? "starting" : "unsupported";
    setCallBackgroundSupported(supported);
    if (supported && callBackgroundRef.current?.id !== "none") applyBackground(media);
  }, [applyBackground]);
  const shareStartingRef = useRef(false);
  const screenChangedRef = useRef<(media: CallMedia, state: LocalVideoStreamState, reason?: LocalVideoStreamReason) => void>(() => {});
  const joinChannel = useCallback(async (call: CallSession, generation: number, dropIn = false): Promise<boolean> => {
    const current = () => generationRef.current === generation && currentCallRef.current?.id === call.id;
    const groupId = call.group_id || null;
    const channelName = groupId ? groupCallChannel(groupId) : `dm-call-${call.id}`;
    const ownUid = groupId && userAddress ? groupCallUid(userAddress) : 0;
    const me = (userAddress || "").toLowerCase();
    const peerWallet = groupId ? "" : (call.caller_address.toLowerCase() === me ? call.recipient_address : call.caller_address).toLowerCase();
    /** A screen shared into this 1:1 call: theirs (shown big) or ours from a computer (ignored). */
    const peerScreen = (uid: number) => !groupId && isCallScreenUid(uid, peerWallet);
    const ownScreen = (uid: number) => !groupId && isCallScreenUid(uid, me);
    /** A screen shared into a group call from a computer: never a person, never a tile of its own. */
    const groupScreenUid = (uid: number) => !!groupId && isScreenUid(uid);
    let media: CallMedia | null = null;
    try {
      // The token does not depend on the moderation read below, so a group
      // call asks for both at once instead of one after the other.
      const prefetched = !groupId && tokenPrefetchRef.current?.channel === channelName ? tokenPrefetchRef.current.request : null;
      tokenPrefetchRef.current = null;
      const tokenRequest = prefetched ?? fetchAgoraToken(channelName, "publisher", ownUid, userAddress);
      // A failure is raised where the token is awaited, further down.
      tokenRequest.catch(() => {});
      if (groupId && userAddress) {
        // Removed by a moderator a moment ago: stay out until the time is up.
        const standing = await readCallModeration(groupId).catch(() => null);
        if (!current()) return false;
        const minutes = standing ? removedMinutesLeft(standing, userAddress) : 0;
        if (minutes > 0) {
          toastWarning(i18n.t("calls.removedByMod", "A moderator removed you from this call"), {
            description: i18n.t("calls.removedFor", { count: minutes, defaultValue: "You can join again in {{count}} min." }),
          });
          return false;
        }
        if (standing) {
          moderationRef.current = standing; setGroupModeration(standing);
          if (standing.muted.includes(userAddress.toLowerCase())) { modMutedRef.current = true; setModMuted(true); }
        }
      }
      const token = await tokenRequest;
      if (!current()) return false;
      if (!token?.appId) throw new Error("Call credentials unavailable");
      let publishCamera = call.call_type === "video" && !(groupId && startCameraOffRef.current);
      if (Platform.OS === "android") {
        const permissions = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          ...(publishCamera ? [PermissionsAndroid.PERMISSIONS.CAMERA] : [])];
        const granted = await PermissionsAndroid.requestMultiple(permissions);
        if (!current()) return false;
        if (granted[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] !== PermissionsAndroid.RESULTS.GRANTED) {
          throw new Error("Call media permission denied");
        }
        // No camera never ends the call: you join with it off and can turn it on later.
        if (publishCamera && granted[PermissionsAndroid.PERMISSIONS.CAMERA] !== PermissionsAndroid.RESULTS.GRANTED) {
          publishCamera = false;
          startCameraOffRef.current = true;
          setIsCameraOff(true);
          toastInfo(i18n.t("dm.videoNoteNoCamera", "Couldn't use your camera"));
        }
      }
      if (!current()) return false;
      revokeAllFeedVideo(); revokeAudioFocus();
      endGuestLinkForCall();
      const engine = createAgoraRtcEngine();
      /** Somebody is on the other end: the call is live and its clock starts. */
      /** Last video state per remote uid, so a recovery from a frozen frame is not treated as a new picture. */
      const videoStates = new Map<number, number>();
      const joinedUid = groupId ? ownUid : token.uid ?? 0;
      const markLive = () => {
        clearTimeouts();
        publishCall({ ...currentCallRef.current!, status: "connected" });
        setIsCallActive(true); setIsConnecting(false);
        if (startedAtRef.current == null) {
          startedAtRef.current = Date.now();
          setCallStartedAt(startedAtRef.current);
        }
      };
      const remoteOf = (uid: number) => {
        const remotes = media!.remotes;
        let remote = remotes.get(uid);
        if (!remote) { remote = { audio: true, video: false }; remotes.set(uid, remote); }
        return remote;
      };
      const handler: IRtcEngineEventHandler = groupId ? {
        onJoinChannelSuccess: () => {
          // Named drop-in rooms also go live as soon as the host joins.
          if ((dropIn || groupId === PUBLIC_CHAT_CALL_ID) && current() && media && !media.closed) markLive();
        },
        onUserJoined: (_connection, uid) => {
          if (!current() || !media || media.closed) return;
          if (groupScreenUid(uid)) {
            // Your own screen (shared from a computer) is never shown back to you.
            if (isCallScreenUid(uid, me)) return;
            // A voice call never received video: turn receiving on, camera still off.
            const owned = media;
            if (call.call_type !== "video" && !owned.screenVideoOn) {
              owned.screenVideoOn = true;
              try {
                owned.engine.enableLocalVideo(false);
                owned.engine.enableVideo();
                owned.engine.enableLocalVideo(false);
                owned.engine.updateChannelMediaOptions({ autoSubscribeVideo: true, publishCameraTrack: false });
              } catch (error) { log.warn("Screen share receive failed", error); }
            }
            try { owned.engine.muteRemoteVideoStream(uid, false); } catch { /* engine gone */ }
            return;
          }
          remoteOf(uid);
          syncGroup(media);
          markLive();
        },
        onUserOffline: (_connection, uid, reason) => {
          if (!current() || !media || media.closed) return;
          if (groupScreenUid(uid)) {
            media.screens = (media.screens ?? []).filter(other => (other >>> 0) !== (uid >>> 0));
            syncGroup(media);
            return;
          }
          media.remotes.delete(uid);
          speakingRef.current.delete(uid);
          syncGroup(media);
          // Last one out: nobody left to talk to. A video room you opened stays up, and so does
          // any room whose last guest only lost their connection: they come straight back.
          const stays = (dropIn && call.call_type === "video") || Number(reason) === 1 /* dropped, not quit */;
          if (!media.remotes.size && startedAtRef.current != null && !stays) void endCall();
        },
        onUserMuteAudio: (_connection, uid, muted) => {
          if (!current() || !media || media.closed) return;
          if (groupScreenUid(uid)) return;
          remoteOf(uid).audio = !muted;
          syncGroup(media);
        },
        // Stopped (0) and failed (4) are off; starting, decoding and a frozen frame are on.
        onRemoteVideoStateChanged: (_connection, uid, state) => {
          if (!current() || !media || media.closed) return;
          if (groupScreenUid(uid)) {
            if (isCallScreenUid(uid, me)) return;
            const on = state === 1 || state === 2 || state === 3;
            const others = (media.screens ?? []).filter(other => (other >>> 0) !== (uid >>> 0));
            // Already showing stays in its place; a new one goes on top.
            const was = (media.screens ?? []).some(other => (other >>> 0) === (uid >>> 0));
            media.screens = on ? (was ? media.screens! : [...others, uid]) : others;
            if (state === 2) setGroupScreenEpoch(n => n + 1);
            syncGroup(media);
            return;
          }
          remoteOf(uid).video = state === 1 || state === 2 || state === 3;
          syncGroup(media);
        },
        onAudioVolumeIndication: (_connection, speakers) => {
          if (!current() || !media || media.closed) return;
          // Two reports per interval: yours alone (uid 0), then the loudest others.
          const levels = levelsRef.current;
          const local = (speakers ?? []).some(speaker => !speaker.uid);
          if (local) {
            // Your report says nothing about the others: leave their outlines alone.
            const volume = speakers?.find(speaker => !speaker.uid)?.volume ?? 0;
            levels.set(0, Math.min(1, volume / 255));
            const self = volume >= 20;
            setSelfSpeaking(previous => (previous === self ? previous : self));
            return;
          }
          levelsAtRef.current = Date.now();
          for (const key of [...levels.keys()]) if (key !== 0) levels.delete(key);
          for (const speaker of speakers ?? []) if (speaker.uid) levels.set(speaker.uid, Math.min(1, (speaker.volume ?? 0) / 255));
          const next = new Set<number>();
          for (const speaker of speakers ?? []) {
            if ((speaker.volume ?? 0) < 20 || !speaker.uid) continue;
            next.add(speaker.uid);
          }
          const before = speakingRef.current;
          if (next.size === before.size && [...next].every(uid => before.has(uid))) return;
          speakingRef.current = next;
          syncGroup(media);
        },
      } : {
        onUserJoined: (_connection, uid) => {
          if (!current()) return;
          if (ownScreen(uid)) return;
          if (peerScreen(uid)) {
            setPeerScreenUid(uid);
            // A voice call never received video: turn receiving on, camera still off.
            const owned = media;
            if (owned && !owned.closed && call.call_type !== "video" && !owned.screenVideoOn) {
              owned.screenVideoOn = true;
              try {
                owned.engine.enableLocalVideo(false);
                owned.engine.enableVideo();
                owned.engine.enableLocalVideo(false);
                owned.engine.updateChannelMediaOptions({ autoSubscribeVideo: true, publishCameraTrack: false });
                owned.engine.muteRemoteVideoStream(uid, false);
              } catch (error) { log.warn("Screen share receive failed", error); }
            }
            return;
          }
          // Back after a network drop: the call carries on.
          if (media?.peerLostTimer) { clearTimeout(media.peerLostTimer); media.peerLostTimer = null; setPeerReconnecting(false); }
          setRemoteUid(uid);
          markLive();
        },
        // Decoding (2): the first frames are arriving, so redraw the surface.
        onRemoteVideoStateChanged: (_connection, uid, state) => {
          if (!current()) return;
          if (peerScreen(uid)) {
            setPeerScreenUid(uid);
            setPeerScreenOn(state === 1 || state === 2 || state === 3);
            if (state === 2) setPeerScreenEpoch(n => n + 1);
            return;
          }
          const before = videoStates.get(uid);
          videoStates.set(uid, state);
          if (state !== 2) return;
          // The other person turned their camera on in a voice call: show it as a video call.
          const live = currentCallRef.current;
          if (live && live.call_type === "audio" && !live.group_id) publishCall({ ...live, call_type: "video" });
          // Redraw only when frames start after a stop. Coming back from a
          // frozen frame (3) needs nothing, and remounting the surface then is
          // what made the picture blink and stall on a good connection.
          if (before === 3 || before === 2) return;
          setRemoteVideoEpoch(n => n + 1);
        },
        onUserOffline: (_connection, uid, reason) => {
          if (!current()) return;
          if (ownScreen(uid)) return;
          if (peerScreen(uid)) { setPeerScreenOn(false); setPeerScreenUid(null); return; }
          videoStates.delete(uid);
          // Dropped (1) is their network, not a hang-up: give them time to come
          // back before ending. A hang-up also arrives as an "ended" ping.
          if (Number(reason) === 1 && media && !media.closed && startedAtRef.current != null) {
            setPeerReconnecting(true);
            if (media.peerLostTimer) clearTimeout(media.peerLostTimer);
            const owned = media;
            owned.peerLostTimer = setTimeout(() => {
              owned.peerLostTimer = null;
              if (current() && !owned.closed) void endCall();
            }, PEER_LOST_GRACE_MS);
            return;
          }
          void endCall();
        },
      };
      const cameraReady = (source: VideoSourceType) => {
        if (source !== CAMERA || !current() || !media || media.closed || !camOnRef.current) return;
        const retry = media.backgroundStartup === "retry";
        if (!retry && media.backgroundStartup !== "starting") return;
        media.backgroundStartup = "ready";
        if (retry) applyBackground(media);
      };
      handler.onLocalVideoStateChanged = (source, state, reason) => {
        if (source === SCREEN) { if (current() && media && !media.closed) screenChangedRef.current(media, state, reason); return; }
        if (!current() || media?.closed || source !== CAMERA ||
            state !== LocalVideoStreamState.LocalVideoStreamStateCapturing) return;
        // Reattach the direct preview if it mounted before capture started.
        if (!groupId) setLocalVideoEpoch(n => n + 1);
        cameraReady(source);
      };
      handler.onFirstLocalVideoFrame = cameraReady;
      const joinedBefore = handler.onJoinChannelSuccess;
      handler.onJoinChannelSuccess = (connection, elapsed) => {
        joinedBefore?.(connection, elapsed);
        if (!current() || !media || media.closed) return;
        setChannelJoined(true);
        if (media.iosRoute === "external" || media.iosRoute === "loudspeaker") return;
        // The speaker switch only takes once the engine is in the channel, so
        // a choice made while it rang is applied now.
        try { media.engine.setEnableSpeakerphone(speakerRef.current); } catch (error) { log.warn("Speaker route failed", error); }
      };
      // The route the phone actually plays through (a headset or Bluetooth
      // takes over from the speaker), so the Speaker button shows the truth
      // and the next tap switches from where the sound really is.
      handler.onAudioRoutingChanged = (routing) => {
        if (!current() || !media || media.closed) return;
        const code = Number(routing);
        if (code === -1 && (media.iosRoute === "external" || media.iosRoute === "loudspeaker")) {
          // The accessory disconnected. Read the default output without changing it.
          media.iosRoute = undefined;
          let enabled = false;
          try { enabled = media.engine.isSpeakerphoneEnabled() === true; }
          catch (error) { log.warn("Speaker route check failed", error); }
          speakerRef.current = enabled;
          setIsSpeakerOn(enabled);
          return;
        }
        if (!Number.isInteger(code) || code < 0 || code > 10) return;
        const handset = code === 1 || code === 3;
        if (Platform.OS === "ios") {
          // Restoring playAndRecord can report the previous handset route before the switch runs.
          if (media.iosRoute === "switching" && (handset || (code === 4 && !speakerRef.current))) return;
          // Agora 2 is a wired headset without a mic. Route 4 is an iOS loudspeaker:
          // leave it alone on restore, but let the person switch back to the earpiece.
          media.iosRoute = handset ? undefined : code === 4 ? "loudspeaker" : "external";
        }
        const on = code === 3 || code === 4;
        // A queued earpiece or speaker event can predate the latest tap.
        // Fall back to the event if the engine cannot report its current route.
        if (handset && on !== speakerRef.current) {
          try {
            const enabled = media.engine.isSpeakerphoneEnabled();
            if (enabled === speakerRef.current) {
              // Playing on the side nobody picked: something else took the session.
              media.audio.strayed();
              return;
            }
          } catch (error) { log.warn("Speaker route check failed", error); }
        }
        speakerRef.current = on;
        setIsSpeakerOn(on);
      };
      // Call credentials last a day; a longer call renews them instead of dropping.
      const renew = () => {
        if (!current() || !media || media.closed) return;
        const owned = media;
        fetchAgoraToken(channelName, "publisher", groupId ? ownUid : joinedUid, userAddress)
          .then(next => { if (!owned.closed && next?.token) owned.engine.renewToken(next.token); })
          .catch(error => log.warn("Call token renewal failed", error));
      };
      handler.onTokenPrivilegeWillExpire = () => renew();
      handler.onRequestToken = () => renew();
      // Agora rejoins by itself after a network drop; say so instead of
      // freezing silently, and end the call if it gives up for good.
      handler.onConnectionStateChanged = (_connection, state) => {
        if (!current() || !media || media.closed) return;
        const code = Number(state);
        if (code === 4 || code === 3) setLocalReconnecting(code === 4);
        if (code === 5) { log.warn("Call connection failed"); void endCall(); }
      };
      // Your shared screen sits in the room as a second member, and the engine
      // reports its joins, drops and errors here too. None of them are the call's.
      for (const name of Object.keys(handler) as (keyof IRtcEngineEventHandler)[]) {
        const listener = handler[name] as ((...args: unknown[]) => void) | undefined;
        if (!listener) continue;
        (handler as Record<string, unknown>)[name] = (...args: unknown[]) => {
          const uid = (args[0] as { localUid?: number } | null | undefined)?.localUid;
          if (uid != null && media?.screen && (uid >>> 0) === media.screen.uid) return;
          listener(...args);
        };
      }
      const audio = holdCallAudio(() => {
        if (!media || media.closed || media.iosRoute === "external" || media.iosRoute === "loudspeaker") return;
        media.iosRoute = undefined;
        try {
          const result = media.engine.setEnableSpeakerphone(speakerRef.current);
          if (result >= 0) return;
          log.warn("Speaker route failed", result);
        } catch (error) { log.warn("Speaker route failed", error); }
        // A refused switch may produce no route event. Read back the actual output for the next tap.
        try {
          const enabled = media.engine.isSpeakerphoneEnabled();
          if (typeof enabled !== "boolean") return;
          speakerRef.current = enabled;
          setIsSpeakerOn(enabled);
          if (!enabled) media.engine.setDefaultAudioRouteToSpeakerphone(false);
        } catch (error) { log.warn("Speaker route check failed", error); }
      }, () => speakerRef.current);
      media = { engine, handler, audio, closed: false, remotes: new Map(), releasePresence: null, cameraPublished: publishCamera };
      mediaRef.current = media;
      const initialized = engine.initialize({ appId: token.appId });
      if (initialized < 0) throw new Error(`Call initialization failed: ${initialized}`);
      engine.registerEventHandler(handler);
      engine.setChannelProfile(ChannelProfileType.ChannelProfileCommunication);
      engine.setClientRole(ClientRoleType.ClientRoleBroadcaster);
      engine.enableAudio();
      engine.enableLocalAudio(true);
      // Muted by a moderator before (re)joining: the mic starts off.
      if (modMutedRef.current) setIsMuted(true);
      if (groupId) engine.enableAudioVolumeIndication(200, 3, true);
      // A group call plays out loud like a video call: several voices to one earpiece is hard to follow.
      engine.setDefaultAudioRouteToSpeakerphone(speakerRef.current);
      engine.setEnableSpeakerphone(speakerRef.current);
      if (publishCamera) {
        setIsCameraOff(false);
        // Let the call modal commit its local surface before preview begins.
        await new Promise(resolve => setTimeout(resolve, 300));
        if (!current() || media.closed) { disposeMedia(media); return false; }
        engine.enableVideo();
        // Turning video on moves the default route to the speaker; keep the person's choice.
        engine.setDefaultAudioRouteToSpeakerphone(speakerRef.current);
        engine.enableLocalVideo(true);
        engine.startPreview();
        restoreBackground(media);
        engine.muteLocalVideoStream(false);
        camOnRef.current = true;
      } else if (call.call_type === "video" || !groupId) {
        // Receive video without a local preview in a camera-full room or a direct audio call.
        try {
          engine.enableLocalVideo(false);
          engine.enableVideo();
          engine.enableLocalVideo(false);
          engine.setDefaultAudioRouteToSpeakerphone(speakerRef.current);
        } catch (error) { log.warn("Call video receive failed", error); }
      }
      if (!current() || media.closed) { disposeMedia(media); return false; }
      // Joining with publication off guarantees that a pre-muted direct call
      // cannot send audio before the SDK has entered the channel.
      media.microphonePublicationPaused = !groupId && mutedRef.current;
      engine.muteLocalAudioStream(modMutedRef.current || mutedRef.current);
      media.channelJoining = true;
      const joined = engine.joinChannel(token.token, channelName, joinedUid, {
        publishMicrophoneTrack: !media.microphonePublicationPaused, publishCameraTrack: publishCamera,
        autoSubscribeAudio: true, autoSubscribeVideo: call.call_type === "video" || !groupId,
      });
      if (joined < 0) throw new Error(`Call join failed: ${joined}`);
      if (groupId && userAddress) {
        const owned = media;
        groupPresenceRef.current = { groupId, uid: ownUid, wallet: userAddress, type: call.call_type };
        owned.releasePresence = holdGroupCallPresence(groupId, roster => {
          if (owned.closed) return;
          rosterRef.current = new Map(roster.map(entry => [entry.uid, entry.wallet]));
          const { camerasFull } = groupCallLoad(roster.filter(entry => entry.uid !== ownUid), null);
          camerasFullRef.current = camerasFull;
          setGroupCamerasFull(camerasFull);
          syncGroup(owned);
        }, { uid: ownUid, wallet: userAddress, type: call.call_type, cam: camOnRef.current },
        // A moderator acted: read the list again (the message itself is only a nudge).
        () => refreshModeration(owned, groupId));
        refreshModeration(owned, groupId);
        owned.modTimer = setInterval(() => refreshModeration(owned, groupId), 20_000);
      }
      return true;
    } catch (error) {
      disposeMedia(media);
      if (current()) log.error("Call connection failed", error);
      return false;
    }
  }, [clearTimeouts, publishCall, disposeMedia, endCall, userAddress, syncGroup, restoreBackground, applyBackground, refreshModeration, setIsMuted]);

  /** Nobody answered the ring yet: the phones stop, the room stays open and people can still join from the chat. */
  const armGroupRingEnd = useCallback((generation: number) => {
    clearTimeouts();
    callTimeoutRef.current = setTimeout(() => {
      const call = currentCallRef.current;
      if (generationRef.current !== generation || startedAtRef.current != null || !call) return;
      const ringIds = groupRingIdsRef.current;
      groupRingIdsRef.current = [];
      clearTimeouts();
      startedAtRef.current = Date.now();
      setCallStartedAt(startedAtRef.current);
      publishCall({ ...call, status: "connected" });
      setIsCallActive(true); setIsConnecting(false);
      if (ringIds.length) {
        void callClient.from("call_sessions").update({ status: "ended" }).in("id", ringIds).eq("status", "ringing")
          .then(({ error }: { error: unknown }) => { if (error) log.warn("Group ring stop failed", error); });
      }
    }, 45_000);
  }, [callClient, clearTimeouts, publishCall]);

  /** You answered and nobody is there: do not sit in an empty room. */
  const armGroupTimeout = useCallback((generation: number) => {
    clearTimeouts();
    callTimeoutRef.current = setTimeout(() => {
      if (generationRef.current !== generation || startedAtRef.current != null) return;
      void finishCall("missed");
    }, 45_000);
  }, [clearTimeouts, finishCall]);

  const checkForRing = useCallback(async (recover = false): Promise<void> => {
    if (!userAddress || currentCallRef.current || AppState.currentState !== "active") return;
    const generation = generationRef.current;
    const pending = ringCheckRef.current;
    if (pending?.wallet === userAddress && pending.generation === generation) {
      // A ring may have been inserted after the running query took its snapshot.
      pending.recover ||= recover;
      return;
    }
    const request = { wallet: userAddress, generation, recover: false };
    ringCheckRef.current = request;
    try {
      const { data } = await callClient.from("call_sessions").select("id,caller_address,recipient_address,status,call_type,created_at,group_id,group_name")
        .eq("recipient_address", userAddress).eq("status", "ringing")
        .order("created_at", { ascending: false }).limit(1).single();
      if (!data || generationRef.current !== generation || currentCallRef.current || AppState.currentState !== "active") return;
      const age = Date.now() - new Date(data.created_at).getTime();
      if (!Number.isFinite(age) || age > 45_000) return;
      // "Who can call me": a one-to-one ring the setting doesn't take never
      // sounds, and the caller sees it end.
      if (!data.group_id && !(await takesCallFrom(data.caller_address))) {
        if (generationRef.current === generation && !currentCallRef.current) {
          await callClient.from("call_sessions").update({ status: "ended" }).eq("id", data.id).eq("status", "ringing");
        }
        return;
      }
      if (generationRef.current !== generation || currentCallRef.current || AppState.currentState !== "active") return;
      const ringGeneration = ++generationRef.current;
      publishCall(data as CallSession);
      setIsIncoming(true); setMinimized(false);
      visualActivity.setCall(true, true);
      revokeAllFeedVideo(); revokeAudioFocus();
      // Ring before reporting delivery, without waiting for the call screen to mount.
      startCallRingtone(data.id, data.call_type === "video");
      if (!data.group_id) {
        // Tell the caller this phone has the call: their screen moves from
        // "Calling" to "Ringing". Also fetch the call credentials now, so
        // answering only has to join.
        void (async () => {
          try {
            const { error } = await callClient.from("call_sessions").update({ signaling_data: { delivered_at: new Date().toISOString() } })
              .eq("id", data.id).eq("status", "ringing");
            if (error) log.warn("Call delivery note failed", error);
          } catch (error) { log.warn("Call delivery note failed", error); }
        })();
        const channel = `dm-call-${data.id}`;
        const request = fetchAgoraToken(channel, "publisher", 0, userAddress);
        request.catch(() => {});
        tokenPrefetchRef.current = { channel, request };
      }
      callTimeoutRef.current = setTimeout(() => {
        if (generationRef.current === ringGeneration && !joiningRef.current) void finishCall("missed");
      }, Math.max(0, 45_000 - age));
    } catch (error) {
      log.warn("Incoming call check failed", error);
    } finally {
      if (ringCheckRef.current === request) {
        ringCheckRef.current = null;
        if (request.recover && generationRef.current === generation) void checkRef.current();
      }
    }
  }, [userAddress, callClient, publishCall, finishCall]);
  const checkRef = useRef(checkForRing);
  checkRef.current = checkForRing;

  useEffect(() => {
    if (!userAddress) return;
    // While the live channel is not connected, a ring would only show on the
    // next slow check: look much more often until it is.
    let live = false;
    let ticks = 0;
    // Warm the existing tone cache without taking audio focus or starting playback.
    void ringbackUri("ringing").catch(() => {});
    const channel = supabase.channel(`call:${userAddress}`, { config: { private: true } })
      .on("broadcast", { event: "call" }, message => {
        const ping = message.payload as Pick<CallSession, "id" | "status"> | undefined;
        if (ping?.status === "ringing") void checkForRing(true);
        else if (ping?.status === "ended" && ping.id === currentCallRef.current?.id) remoteClosedRef.current();
      }).subscribe(status => {
        live = status === "SUBSCRIBED";
        if (live) void checkForRing();
      });
    const poll = () => { if (AppState.currentState === "active") void checkForRing(); };
    const interval = setInterval(() => {
      ticks += 1;
      if (!live || ticks % 6 === 0) poll();
    }, 10_000);
    const app = AppState.addEventListener("change", state => { if (state === "active") poll(); });
    // The call push landed while the app is open: look now, not on the next check.
    const nudge = DeviceEventEmitter?.addListener?.(CALL_RING_NUDGE, () => { void checkForRing(true); });
    poll();
    return () => { clearInterval(interval); app.remove(); nudge?.remove(); void supabase.removeChannel(channel); };
  }, [userAddress, checkForRing]);
  useEffect(() => {
    publishCall(null);
    dismissCallSummary();
    joiningRef.current = false;
    setLocalReconnecting(false); setPeerReconnecting(false);
    startedAtRef.current = null;
    setCallStartedAt(null); setRemoteUid(null); setIsCallActive(false);
    setPeerScreenUid(null); setPeerScreenOn(false); setGroupScreen(null); setIsSharingScreen(false);
    setIsIncoming(false); setIsConnecting(false); setMinimized(false);
    setIsCameraOff(true);
    return () => {
    generationRef.current += 1;
    clearTimeouts();
    stopCallRingtone();
    const call = currentCallRef.current;
    currentCallRef.current = null;
    disposeMedia(mediaRef.current);
    mediaRef.current = null;
    visualActivity.setCall(false, false);
    void markEnded(call);
    };
  }, [userAddress, clearTimeouts, disposeMedia, markEnded, publishCall, dismissCallSummary]);

  // An answer starts media setup on both ends. Only the peer joining starts the call clock.
  const armDirectJoinTimeout = useCallback((generation: number) => {
    if (callTimeoutRef.current) clearTimeout(callTimeoutRef.current);
    callTimeoutRef.current = setTimeout(() => {
      if (generationRef.current === generation && startedAtRef.current == null) void endCall();
    }, 30_000);
  }, [endCall]);

  const startCall = useCallback(async (recipientAddress: string, callType: "audio" | "video" = "audio") => {
    if (!userAddress || currentCallRef.current) return;
    // "Who can call me": asked alongside placing the call, so hanging up
    // early still works the same; a "no" ends the call before it rings.
    const allowed = peerTakesMyCalls(recipientAddress);
    const ringStartedAt = Date.now();
    dismissCallSummary();
    const generation = ++generationRef.current;
    const pending: CallSession = {
      id: "pending", caller_address: userAddress, recipient_address: recipientAddress.toLowerCase(),
      status: "ringing", call_type: callType, created_at: new Date().toISOString(),
    };
    publishCall(pending);
    setIsConnecting(true); setMinimized(false);
    visualActivity.setCall(true, true);
    revokeAllFeedVideo(); revokeAudioFocus();
    try {
      const { data, error } = await callClient.from("call_sessions").insert({
        caller_address: pending.caller_address, recipient_address: pending.recipient_address,
        status: "ringing", call_type: callType,
      }).select().single();
      if (error || !data) throw error ?? new Error("Could not initiate call");
      const call = data as CallSession;
      if (generationRef.current !== generation) { await markEnded(call); return; }
      publishCall(call);
      if (!(await allowed)) {
        if (generationRef.current !== generation) { await markEnded(call); return; }
        toastInfo(i18n.t("settings.callsLimited", { defaultValue: "They aren't taking calls from you right now" }));
        await endCall();
        return;
      }
      if (generationRef.current !== generation) return;
      void ensureWalletSession(call.caller_address, { preferCached: true }).then(session => {
        if (!session) throw new Error("Signed call session unavailable");
        return apiClient.post("/push/call-ring", { sessionId: call.id, walletSession: session.token }, { isAuthRequired: true });
      })
        .catch(error => log.warn("Call ring push failed", error));
      callNoteRef.current = callMessageHandlerRef.current;
      callNoteRef.current?.(callType === "video" ? "📹 Video call" : "📞 Voice call");
      const joined = await joinChannel(call, generation);
      if (generationRef.current !== generation) return;
      if (!joined) { await endCall(); return; }
      if (startedAtRef.current == null) {
        const finishUnanswered = () => {
          if (generationRef.current !== generation || startedAtRef.current != null || currentCallRef.current?.status !== "ringing") return;
          callNoteRef.current?.(callType === "video" ? "📵 Missed video call" : "📵 Missed voice call");
          void finishCall("no_answer");
        };
        // The realtime ping can be missed while the socket reconnects, so the
        // ringing row is also read every 1.5s: a decline ends the wait, and the
        // other phone's receipt turns "Calling" into "Ringing".
        let checking = false;
        const checkStatus = async (final = false) => {
          if ((checking && !final) || generationRef.current !== generation || startedAtRef.current != null) return;
          checking = true;
          try {
            const { data: row } = await callClient.from("call_sessions").select("status, signaling_data").eq("id", call.id).maybeSingle();
            if (generationRef.current !== generation || startedAtRef.current != null) return;
            if (row?.status === "ringing" && (row.signaling_data as { delivered_at?: string } | null)?.delivered_at) setPeerReached(true);
            if (row?.status === "ended") remoteClosedRef.current();
            else if (row?.status === "connected" && currentCallRef.current?.status === "ringing") {
              publishCall({ ...currentCallRef.current, status: "connected" });
              armDirectJoinTimeout(generation);
            }
          } catch (error) {
            log.warn("Call status check failed", error);
          } finally {
            checking = false;
          }
        };
        ringPollRef.current = setInterval(checkStatus, CALL_STATUS_POLL_MS);
        callTimeoutRef.current = setTimeout(() => {
          if (generationRef.current !== generation || startedAtRef.current != null || currentCallRef.current?.status !== "ringing") return;
          // An answer can land after the last poll or while local media is starting.
          // Give a fresh read at most one poll interval before declaring no answer.
          callTimeoutRef.current = setTimeout(finishUnanswered, CALL_STATUS_POLL_MS);
          void checkStatus(true).then(finishUnanswered);
        }, Math.max(0, CALL_RING_MS - (Date.now() - ringStartedAt)));
      }
    } catch (error) {
      if (generationRef.current === generation) { log.error("Call start failed", error); await endCall(); }
    }
  }, [userAddress, callClient, publishCall, markEnded, joinChannel, endCall, finishCall, armDirectJoinTimeout, dismissCallSummary]);

  const openGroupRoom = useCallback(async (group: GroupCallTarget, callType: "audio" | "video", members: string[] | null) => {
    if (!userAddress || currentCallRef.current || joiningGroupRef.current) return;
    // Read the room first, so a full one says so before any call screen opens.
    joiningGroupRef.current = true;
    let load: ReturnType<typeof groupCallLoad>;
    try { load = groupCallLoad(await readGroupCallRoster(group.id), userAddress); } finally { joiningGroupRef.current = false; }
    if (currentCallRef.current) return;
    if (load.full) {
      toastWarning(i18n.t("calls.callFull", "This call is full"), {
        description: i18n.t("calls.callFullHint", "It already has the most people a call can take. You can join once someone leaves."),
      });
      return;
    }
    const cameraOff = callType === "video" && load.camerasFull;
    if (cameraOff) {
      toastInfo(i18n.t("calls.camerasFull", "Cameras full"), {
        description: i18n.t("calls.camerasFullJoin", "You're in with your camera off. You can turn it on when someone turns theirs off."),
      });
    }
    dismissCallSummary();
    const generation = ++generationRef.current;
    startCameraOffRef.current = cameraOff;
    camerasFullRef.current = load.camerasFull; setGroupCamerasFull(load.camerasFull);
    const call: CallSession = {
      id: `group:${group.id}:${Date.now()}`, caller_address: userAddress, recipient_address: userAddress,
      status: "ringing", call_type: callType, created_at: new Date().toISOString(),
      group_id: group.id, group_name: group.name,
    };
    groupRingIdsRef.current = [];
    publishCall(call);
    setIsConnecting(true); setMinimized(false);
    visualActivity.setCall(true, true);
    revokeAllFeedVideo(); revokeAudioFocus();
    try {
      let rang = false;
      if (members) {
        const others = [...new Set(members.map(member => member.toLowerCase()))]
          .filter(member => member !== userAddress).slice(0, GROUP_CALL_MAX_RING);
        if (others.length) {
          const { data, error } = await callClient.from("call_sessions").insert(others.map(recipient => ({
            caller_address: userAddress, recipient_address: recipient, call_type: callType, status: "ringing",
            group_id: group.id, group_name: group.name,
          }))).select("id");
          if (error) throw error;
          const ids = (data ?? []).map((row: { id: string }) => row.id);
          if (generationRef.current !== generation) {
            await callClient.from("call_sessions").update({ status: "ended" }).in("id", ids);
            return;
          }
          groupRingIdsRef.current = ids;
          rang = true;
          void ensureWalletSession(userAddress, { preferCached: true }).then(session => {
            if (!session) throw new Error("Signed call session unavailable");
            return Promise.allSettled(ids.map(sessionId =>
              apiClient.post("/push/call-ring", { sessionId, walletSession: session.token }, { isAuthRequired: true })));
          }).catch(error => log.warn("Group ring push failed", error));
        }
      }
      const joined = await joinChannel(call, generation, !rang);
      if (generationRef.current !== generation) return;
      if (!joined) { await endCall(); return; }
      // A rung group stops ringing after the ring window. An open room (Public
      // Chat, or joining a call already going) stays up while you wait.
      if (rang && startedAtRef.current == null) armGroupRingEnd(generation);
    } catch (error) {
      if (generationRef.current === generation) { log.error("Group call start failed", error); await endCall(); }
    }
  }, [userAddress, callClient, publishCall, joinChannel, endCall, dismissCallSummary, armGroupRingEnd]);
  const startGroupCall = useCallback((group: GroupCallTarget, members: string[], callType: "audio" | "video" = "audio") =>
    openGroupRoom(group, callType, members), [openGroupRoom]);
  const joinGroupCall = useCallback((group: GroupCallTarget, callType: "audio" | "video" = "audio") =>
    openGroupRoom(group, callType, null), [openGroupRoom]);

  const acceptCall = useCallback(async () => {
    const call = currentCallRef.current;
    if (!call || joiningRef.current || call.status !== "ringing") return;
    const generation = generationRef.current;
    joiningRef.current = true;
    clearTimeouts();
    // Silence the ring before the call takes the microphone and speaker.
    stopCallRingtone();
    setIsIncoming(false); setIsConnecting(true);
    if (!call.group_id) armDirectJoinTimeout(generation);
    try {
      const { data, error } = await callClient.from("call_sessions").update({ status: "connected" })
        .eq("id", call.id).eq("status", "ringing").select("id").maybeSingle();
      if (generationRef.current !== generation) return;
      if (error) throw error;
      if (!data) { await finishCall(undefined, false); return; }
      publishCall({ ...call, status: "connected" });
      const joined = await joinChannel(call, generation);
      if (generationRef.current === generation && !joined) await endCall();
      // Answered after everyone else had already gone: do not sit in an empty room.
      else if (joined && call.group_id && startedAtRef.current == null) armGroupTimeout(generation);
    } catch (error) {
      if (generationRef.current === generation) { log.error("Call accept failed", error); await endCall(); }
    } finally { if (generationRef.current === generation) joiningRef.current = false; }
  }, [callClient, clearTimeouts, publishCall, joinChannel, endCall, finishCall, armGroupTimeout, armDirectJoinTimeout]);

  const pendingAnswerRef = useRef<string | null>(null);
  const acceptRef = useRef(acceptCall);
  acceptRef.current = acceptCall;
  const acceptCallById = useCallback(async (sessionId: string) => {
    const existing = currentCallRef.current;
    if (existing?.id === sessionId) {
      if (existing.status === "ringing") await acceptRef.current();
      return;
    }
    if (existing) return;
    // Answered on the lock screen before the account finished loading: answer
    // as soon as it has, instead of dropping the tap.
    if (!userAddress) { pendingAnswerRef.current = sessionId; return; }
    try {
      const { data } = await callClient.from("call_sessions").select("id,caller_address,recipient_address,status,call_type,created_at,group_id,group_name")
        .eq("id", sessionId).eq("recipient_address", userAddress).maybeSingle();
      if (!data || data.status !== "ringing" || currentCallRef.current) return;
      generationRef.current += 1;
      dismissCallSummary();
      // Straight to joining: the phone's call screen already rang and was answered.
      publishCall(data as CallSession);
      setMinimized(false);
      visualActivity.setCall(true, true);
      revokeAllFeedVideo(); revokeAudioFocus();
      await acceptRef.current();
    } catch (error) {
      log.warn("Answer from call screen failed", error);
    }
  }, [userAddress, callClient, publishCall, dismissCallSummary]);
  useEffect(() => {
    const pending = pendingAnswerRef.current;
    if (!userAddress || !pending) return;
    pendingAnswerRef.current = null;
    void acceptCallById(pending);
  }, [userAddress, acceptCallById]);
  const declineCallById = useCallback(async (sessionId: string) => {
    if (currentCallRef.current?.id === sessionId) { await finishCall(); return; }
    if (!userAddress) return;
    try {
      await callClient.from("call_sessions").update({ status: "ended" })
        .eq("id", sessionId).eq("recipient_address", userAddress).eq("status", "ringing");
    } catch (error) {
      log.warn("Decline from call screen failed", error);
    }
  }, [userAddress, callClient, finishCall]);

  const applyMicrophoneMute = useCallback((muted: boolean) => {
    const media = mediaRef.current;
    if (media?.channelJoining) {
      if (media.engine.muteLocalAudioStream(muted) !== 0) return false;
      if (!muted && media.microphonePublicationPaused) {
        if (media.engine.updateChannelMediaOptions({ publishMicrophoneTrack: true }) !== 0) return false;
        media.microphonePublicationPaused = false;
      }
    }
    setIsMuted(muted);
    return true;
  }, [setIsMuted]);

  const setNativeMute = useCallback((sessionId: string, muted: boolean) => {
    const engine = mediaRef.current?.engine;
    if (currentCallRef.current?.id !== sessionId || !engine) return false;
    // Muted by a moderator: the phone's call screen can't turn the mic back on.
    if (!muted && modMutedRef.current) return false;
    try { return applyMicrophoneMute(muted); } catch { return false; }
  }, [applyMicrophoneMute]);
  const toggleMute = useCallback(() => {
    // Muted by a moderator: the mic stays off until one of them unmutes you.
    if (modMutedRef.current) {
      toastInfo(i18n.t("calls.mutedByMod", "A moderator muted you"), {
        description: i18n.t("calls.mutedByModHint", "You can talk again once a moderator unmutes you."),
      });
      return;
    }
    if (currentCallRef.current) applyMicrophoneMute(!mutedRef.current);
  }, [applyMicrophoneMute]);
  /** A moderator mutes, unmutes or removes someone in this group call. */
  const moderateGroupMember = useCallback(async (wallet: string, action: CallModAction) => {
    const media = mediaRef.current;
    const groupId = currentCallRef.current?.group_id;
    if (!media || !groupId) return false;
    try {
      await moderateCall(groupId, wallet.toLowerCase(), action);
    } catch (error) {
      toastError((error instanceof Error && error.message) || i18n.t("calls.modFailed", "Couldn't do that. Try again."));
      return false;
    }
    // Tell everyone in the room to read the list again.
    sendGroupCallMod(groupId, { target: wallet.toLowerCase(), action });
    refreshModeration(media, groupId);
    return true;
  }, [refreshModeration]);
  const toggleSpeaker = useCallback(() => {
    const media = mediaRef.current;
    if (!currentCallRef.current || media?.iosRoute === "external") return;
    speakerRef.current = !speakerRef.current;
    if (media) {
      if (Platform.OS === "ios") media.iosRoute = "switching";
      try { media.engine.setDefaultAudioRouteToSpeakerphone(speakerRef.current); }
      catch (error) { log.warn("Default speaker route failed", error); }
      // On iPhone the switch only works on a session that can record, so that is put right first.
      if (!media.audio.restore()) media.engine.setEnableSpeakerphone(speakerRef.current);
    }
    setIsSpeakerOn(speakerRef.current);
  }, []);
  const toggleCamera = useCallback(async () => {
    const media = mediaRef.current;
    const engine = media?.engine;
    if (!media || !engine || media.closed) return;
    const on = !camOnRef.current;
    const presence = groupPresenceRef.current;
    // A group call with every camera slot taken: say why instead of doing nothing.
    if (on && currentCallRef.current?.group_id && !presence) return;
    if (on && presence && camerasFullRef.current) {
      toastInfo(i18n.t("calls.camerasFull", "Cameras full"), {
        description: i18n.t("calls.camerasFullHint", "You can turn yours on when someone turns theirs off."),
      });
      return;
    }
    const upgrading = on && !media.cameraPublished && (!currentCallRef.current?.group_id || presence?.type === "video");
    if (upgrading && Platform.OS === "android") {
      // Joining without a camera did not require camera permission.
      const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).catch(() => null);
      if (mediaRef.current !== media || media.closed) return;
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        toastInfo(i18n.t("dm.videoNoteNoCamera", "Couldn't use your camera"));
        return;
      }
      if (presence && camerasFullRef.current) return;
    }
    try {
      if (on) {
        engine.enableVideo(); engine.enableLocalVideo(true); engine.startPreview();
        if (upgrading || Platform.OS === "ios") restoreBackground(media);
        engine.muteLocalVideoStream(false);
        if (upgrading) {
          const result = engine.updateChannelMediaOptions({ publishCameraTrack: true, autoSubscribeVideo: true });
          if (result < 0) throw new Error(`Camera publication failed: ${result}`);
          media.cameraPublished = true;
          engine.setDefaultAudioRouteToSpeakerphone(speakerRef.current);
          const live = currentCallRef.current;
          if (live && live.call_type === "audio" && !live.group_id) publishCall({ ...live, call_type: "video" });
        }
      }
      else { engine.muteLocalVideoStream(true); engine.stopPreview(); }
    } catch (error) {
      if (upgrading && !media.cameraPublished) {
        try { engine.stopPreview(); } catch (stopError) { log.warn("Camera preview stop failed", stopError); }
        try { engine.enableLocalVideo(false); } catch (disableError) { log.warn("Camera disable failed", disableError); }
      }
      log.warn("Camera toggle failed", error);
      return;
    }
    camOnRef.current = on;
    setIsCameraOff(!on);
    if (presence) updateGroupCallPresence(presence.groupId, { uid: presence.uid, wallet: presence.wallet, type: presence.type, cam: on });
  }, [publishCall, restoreBackground]);
  /**
   * The phone said what happened to the capture: it started (the person agreed
   * in the system's own dialog), it stopped, or it was refused. Only a running
   * capture enters the room, so nobody sees an empty screen while you decide.
   */
  const screenChanged = useCallback((media: CallMedia, state: LocalVideoStreamState, reason?: LocalVideoStreamReason) => {
    const screen = media.screen;
    if (!screen) return;
    const engine = media.engine as IRtcEngineEx;
    const connection = { channelId: screen.channel, localUid: screen.uid };
    if (state === LocalVideoStreamState.LocalVideoStreamStateCapturing || state === LocalVideoStreamState.LocalVideoStreamStateEncoding) {
      if (screen.state !== "starting") return;
      screen.state = "on";
      clearCallScreenShare();
      try {
        const result = screen.joined
          ? engine.updateChannelMediaOptionsEx({ publishScreenCaptureVideo: true }, connection)
          : engine.joinChannelEx(screen.token, connection, {
            clientRoleType: ClientRoleType.ClientRoleBroadcaster, publishScreenCaptureVideo: true, publishScreenCaptureAudio: false,
            publishCameraTrack: false, publishMicrophoneTrack: false, autoSubscribeAudio: false, autoSubscribeVideo: false,
            enableAudioRecordingOrPlayout: false,
          });
        if (result < 0) throw new Error(`Screen share join failed: ${result}`);
        screen.joined = true;
        setIsSharingScreen(true);
      } catch (error) {
        log.warn("Screen share failed", error);
        screen.state = "off";
        try { engine.stopScreenCapture(); } catch {}
        toastError(i18n.t("calls.shareScreenFailed", "Couldn't share your screen. Try again."));
      }
      return;
    }
    if (screen.state === "off") return;
    const wasStarting = screen.state === "starting";
    const refused = reason === LocalVideoStreamReason.LocalVideoStreamReasonDeviceNoPermission
      || reason === LocalVideoStreamReason.LocalVideoStreamReasonScreenCaptureNoPermission;
    // iPhone reports "stopped" while the picker is still open: keep waiting for the tap.
    if (wasStarting && !refused && state === LocalVideoStreamState.LocalVideoStreamStateStopped) return;
    screen.state = "off";
    setIsSharingScreen(false);
    clearCallScreenShare();
    if (screen.joined) {
      // The screen stays in the room without a picture until the call ends:
      // older apps read a member leaving a 1:1 call as a hang-up.
      try { engine.updateChannelMediaOptionsEx({ publishScreenCaptureVideo: false }, connection); } catch (error) { log.warn("Screen share stop failed", error); }
    }
    if (state === LocalVideoStreamState.LocalVideoStreamStateFailed && !refused) {
      toastError(i18n.t("calls.shareScreenFailed", "Couldn't share your screen. Try again."));
    }
  }, []);
  screenChangedRef.current = screenChanged;
  const toggleScreenShare = useCallback(async () => {
    const media = mediaRef.current;
    const call = currentCallRef.current;
    if (!media || media.closed || !call || !userAddress || (!call.group_id && !isSessionId(call.id))) return;
    if (media.screen?.state === "on") {
      try { media.engine.stopScreenCapture(); } catch (error) { log.warn("Screen share stop failed", error); }
      screenChanged(media, LocalVideoStreamState.LocalVideoStreamStateStopped);
      return;
    }
    const failed = (error: unknown) => {
      log.warn("Screen share failed", error);
      if (media.screen) media.screen.state = "off";
      clearCallScreenShare();
      if (!media.closed) toastError(i18n.t("calls.shareScreenFailed", "Couldn't share your screen. Try again."));
    };
    if (shareStartingRef.current) return;
    if (media.screen?.state === "starting") {
      // iPhone never says the picker was closed, so a second tap opens it again.
      if (Platform.OS === "ios") {
        if (prepareCallScreenShare()) await showBroadcastPicker();
        return;
      }
      try { media.engine.stopScreenCapture(); } catch (error) { log.warn("Screen share restart failed", error); }
    }
    shareStartingRef.current = true;
    try {
      if (!media.screen) {
        const channel = call.group_id ? groupCallChannel(call.group_id) : `dm-call-${call.id}`;
        const uid = callScreenUid(userAddress);
        const token = await fetchAgoraToken(channel, "publisher", uid, userAddress);
        if (media.closed || mediaRef.current !== media) return;
        if (!token?.token) throw new Error("Screen share credentials unavailable");
        media.screen = { uid, channel, token: token.token, state: "off", joined: false };
      }
      const { engine } = media;
      if (call.group_id && call.call_type !== "video" && !media.screenVideoOn) {
        // A group voice call runs without video: turn it on, camera still off.
        media.screenVideoOn = true;
        engine.enableLocalVideo(false);
        engine.enableVideo();
        engine.enableLocalVideo(false);
      }
      media.screen.state = "starting";
      const result = engine.startScreenCapture({
        captureVideo: true, captureAudio: false,
        videoParams: { dimensions: { width: 1080, height: 1920 }, frameRate: 15, contentHint: VideoContentHint.ContentHintDetails },
      });
      if (result < 0) throw new Error(`Screen capture refused: ${result}`);
      if (Platform.OS === "ios" && !(prepareCallScreenShare() && await showBroadcastPicker())) throw new Error("Broadcast picker unavailable");
    } catch (error) {
      try { media.engine.stopScreenCapture(); } catch {}
      failed(error);
    } finally {
      shareStartingRef.current = false;
    }
  }, [userAddress, screenChanged]);
  const switchCamera = useCallback(() => { mediaRef.current?.engine.switchCamera(); }, []);
  const setCallBackground = useCallback((id: CallBackgroundId, photo?: string | null) => {
    const nextPhoto = id === "photo" ? photo ?? loadCallBackgroundPhoto() : null;
    const next = { id: id === "photo" && !nextPhoto ? "blur" as const : id, photo: nextPhoto };
    callBackgroundRef.current = next;
    setCallBackgroundState(next.id);
    saveCallBackground(next.id);
    const media = mediaRef.current;
    if (!media || media.closed) return;
    // The picker can open while the call surface is still mounting.
    if (Platform.OS === "ios") {
      if (!media.backgroundStartup || media.backgroundStartup === "unsupported") return;
      if (!camOnRef.current && next.id !== "none") return;
    }
    applyBackground(media, true);
  }, [applyBackground]);
  const peerAddress = currentCall
    ? (currentCall.caller_address === userAddress ? currentCall.recipient_address : currentCall.caller_address) ?? "" : "";
  const remoteCanvas = useMemo<VideoCanvas>(() => ({
    uid: remoteUid ?? 0, sourceType: REMOTE, renderMode: FIT,
  }), [remoteUid]);
  const peerScreenCanvas = useMemo<VideoCanvas>(() => ({
    uid: peerScreenUid ?? 0, sourceType: REMOTE, renderMode: FIT,
  }), [peerScreenUid]);
  const isRinging = !!currentCall && isConnecting && !isCallActive && currentCall.status === "ringing"
    && currentCall.caller_address === userAddress;
  const peerReachedNow = isRinging && !currentCall?.group_id && peerReached;
  // The caller's waiting tone: "calling" until the other phone has the call,
  // then a ring. A group ring has no per-phone receipt, so it rings at once.
  const ringbackKind = isRinging && channelJoined ? (peerReachedNow || currentCall?.group_id ? "ringing" : "calling") : null;
  useEffect(() => {
    const engine = mediaRef.current?.engine;
    if (!ringbackKind || !engine || mediaRef.current?.closed) return;
    return playRingback(engine, ringbackKind);
  }, [ringbackKind]);
  const isGroupCall = !!currentCall?.group_id;
  const captionRoom = !currentCall || !isCallActive
    ? null
    : currentCall.group_id ? groupCallChannel(currentCall.group_id) : isSessionId(currentCall.id) ? `dm-call-${currentCall.id}` : null;
  const captionSpeakers = useMemo(() => {
    if (!currentCall) return [];
    const wallets = currentCall.group_id
      ? [userAddress, ...groupParticipants.map((p) => p.wallet ?? "")]
      : [currentCall.caller_address, currentCall.recipient_address];
    return [...new Set(wallets.map((w) => (w || "").toLowerCase()).filter(Boolean))];
  }, [currentCall, groupParticipants, userAddress]);
  const tapMicrophone = useCallback((onFrame: (pcm: Uint8Array) => void) => {
    const media = mediaRef.current;
    if (!media) return () => {};
    const engine = media.engine;
    const observer = {
      onRecordAudioFrame: (_channel: string, frame: { buffer?: Uint8Array }) => {
        if (frame?.buffer) onFrame(frame.buffer);
      },
    };
    try {
      // 1024 samples a call = 64 ms frames, the same pacing as the website.
      engine.setRecordingAudioFrameParameters(16000, 1, RawAudioFrameOpModeType.RawAudioFrameOpModeReadOnly, 1024);
      engine.getMediaEngine().registerAudioFrameObserver(observer);
    } catch (error) {
      log.warn("Microphone tap failed", error);
      return () => {};
    }
    return () => {
      try { engine.getMediaEngine().unregisterAudioFrameObserver(observer); } catch { /* engine already released */ }
    };
  }, []);
  const readGroupLevels = useCallback(() => {
    const levels = new Map(levelsRef.current);
    if (Date.now() - levelsAtRef.current > 1000) for (const key of [...levels.keys()]) if (key !== 0) levels.set(key, 0);
    return levels;
  }, []);
  const setCallVolume = useCallback((volume: number) => {
    try { mediaRef.current?.engine.adjustPlaybackSignalVolume(volume); } catch { /* call already over */ }
  }, []);
  const screenShareAvailable = isCallActive && callScreenShareSupported();
  const screenShown = peerScreenOn && peerScreenUid != null && isCallActive;
  const groupScreenShown = isCallActive ? groupScreen : null;
  const groupScreenCanvas = useMemo<VideoCanvas>(() => ({
    uid: groupScreen?.uid ?? 0, sourceType: REMOTE, renderMode: FIT,
  }), [groupScreen?.uid]);
  return useMemo(() => ({
    peerScreenOn: screenShown, peerScreenCanvas, peerScreenEpoch,
    groupScreen: groupScreenShown, groupScreenCanvas, groupScreenEpoch,
    captionRoom, captionSpeakers, tapMicrophone, setCallVolume,
    isGroupCall, groupParticipants, selfSpeaking, groupCamerasFull, startGroupCall, joinGroupCall, readGroupLevels,
    groupModeration, modMuted, moderateGroupMember,
    isRinging, peerReached: peerReachedNow, isReconnecting, callSummary, dismissCallSummary,
    isCallActive, isIncoming, currentCall, isConnecting, isMuted, isSpeakerOn, isCameraOff,
    callStartedAt, remoteUid, peerAddress, localCanvas: LOCAL_CANVAS, remoteCanvas, localVideoEpoch, remoteVideoEpoch,
    startCall, endCall, acceptCall, rejectCall: endCall, acceptCallById, declineCallById, setNativeMute, toggleMute, toggleSpeaker, toggleCamera,
    switchCamera, setCallMessageHandler, isMinimized, setMinimized,
    screenShareAvailable, isSharingScreen, toggleScreenShare,
    callBackground, callBackgroundSupported, setCallBackground,
  }), [screenShareAvailable, isSharingScreen, toggleScreenShare, screenShown, peerScreenCanvas, peerScreenEpoch, groupScreenShown, groupScreenCanvas, groupScreenEpoch, callBackground, callBackgroundSupported, setCallBackground, captionRoom, captionSpeakers, tapMicrophone, setCallVolume, isGroupCall, groupParticipants, selfSpeaking, groupCamerasFull, startGroupCall, joinGroupCall, readGroupLevels,
    groupModeration, modMuted, moderateGroupMember,
    isRinging, peerReachedNow, isReconnecting, callSummary, dismissCallSummary, isCallActive, isIncoming, currentCall, isConnecting, isMuted, isSpeakerOn, isCameraOff,
    callStartedAt, remoteUid, peerAddress, remoteCanvas, localVideoEpoch, remoteVideoEpoch, startCall, endCall, acceptCall, acceptCallById, declineCallById,
    setNativeMute, toggleMute, toggleSpeaker, toggleCamera, switchCamera, setCallMessageHandler, isMinimized]);
}
