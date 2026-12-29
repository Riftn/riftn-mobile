import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, View, Platform, Text } from "react-native";
import { reportError } from "../../libs/errorReporter";
import { toastError } from "../../libs/toast";
import { useTranslation } from "react-i18next";
import { mediaDevices, RTCPeerConnection, RTCView } from "react-native-webrtc";
import {
  liveBroadcastPublishSupported,
  liveBroadcastStatus,
  prepareLiveBroadcast,
  liveBroadcastIngestUrl,
  showBroadcastPicker,
  stopLiveBroadcast,
} from "../../modules/media-bridge";
import type { MixHost } from "./GuestMixView";
import type { LiveMix } from "./phoneMixController";
import type { MixedUplink } from "../../services/liveMix";
import { visualActivity } from "../../libs/visualActivity";
import { holdLiveAudioSession } from "../../libs/liveAudioSession";
import { runWithPermissions, type PermissionKind } from "../../libs/permissions.util";
import {
  whipEndpointFor,
  rtmpPublishUrlFor,
  edgeWhipEndpointFor,
  probeIngestReachable,
  fetchTurnServers,
  markIngestUnreachable,
  clearIngestUnreachable,
  hadRecentIngestFailure,
  isNetworkShapedError,
  withLineFloor,
  withOpusFec,
} from "../../libs/live-ingest";
import { videoEffectChain, type StudioChain, type VideoLookId } from "./videoLooks";
import { translateCopy as _translateCopy } from "../../i18n/copy";
import { LIVE_GRACE_SECONDS } from "../../libs/live-status";

/**
 * How long after a publish is accepted a dead connection still means the media
 * never started, rather than a working broadcast that lost its network.
 *
 * ICE gives up within roughly fifteen seconds of the answer, so a failure
 * inside this window is a route that cannot carry media at all; a failure
 * after it is a live broadcast dropping, which must never be restarted
 * underneath the creator. The web app uses the same window in
 * `src/components/app/modals/GoLiveBroadcaster.tsx`.
 */
const MEDIA_FAILURE_WINDOW_MS = 20_000;

/** How long a WHIP post may sit unanswered before it counts as dropped. */
const WHIP_POST_TIMEOUT_MS = 15_000;
/** How often a broadcast that dropped off the air tries to get back on. */
const RECONNECT_EVERY_MS = 3_000;

// Types
type Facing = "front" | "back";
type PublishStats = { bitrateKbps?: number; fps?: number };

export interface WebRTCPublisherProps {
  mixHost?: MixHost;
  streamKey: string;
  /**
   * Which ingest this broadcast lives on, and its public id.
   *
   * The self-hosted server addresses a stream by playbackId and takes the key
   * as a credential, so the key alone is no longer enough to build the
   * endpoint. Absent, this falls back to Livepeer, which is what every stream
   * minted before the self-hosted path is.
   */
  playbackId?: string | null;
  provider?: string | null;
  active: boolean;
  facing: Facing;
  micMuted: boolean;
  cameraOff: boolean;
  /**
   * The camera look to apply, or 'none'.
   *
   * Applied to the CAPTURE track rather than the sender: the native processor
   * sits in front of the encoder, so the local preview shows the look as well —
   * the creator sees what viewers see, without a second composite.
   */
  videoLook?: VideoLookId;
  /**
   * The phone studio's steps in the effect chain (hooks/usePhoneStudio.ts),
   * appended after the look on the same capture track.
   */
  studio?: StudioChain & { compositing?: boolean };
  onPreviewReady?: (ready: boolean) => void;
  onConnected?: () => void;
  onError?: (e: any) => void;
  /** A device turned on during the live would not open. The live carries on. */
  onDeviceRefused?: (kind: "camera" | "mic") => void;
  onStats?: (s: PublishStats) => void;
  /**
   * Called once, when every route to the self-hosted ingest has failed before
   * a single byte of media flowed. Resolves with the same stream re-provisioned
   * on Livepeer (or null to give up); the publisher republishes there without
   * the creator doing anything. Before this the creator saw an error and had
   * to start over from the composer.
   */
  onSelfHostedUnreachable?: () => Promise<{
    streamKey: string;
    playbackId?: string | null;
    provider?: string | null;
  } | null>;
  /**
   * Share the phone's screen instead of the camera. The camera track stays
   * in the local stream (paused) and the screen track takes its place on the
   * sender, so viewers see the switch without the connection restarting.
   */
  screenSharing?: boolean;
  /** Game launches have no camera stream. Start only after system consent. */
  onGameReady?: () => void;
  /** The id of a share the broadcast extension is sending, or null. */
  onExtensionShare?: (id: string | null) => void;
  /** The share stopped on its own (Control Center, the system dialog, or a refusal). */
  onScreenShareEnded?: () => void;
  debug?: boolean;
  // New: configurable grace before escalating disconnects (ms)
  disconnectGraceMs?: number;
}

// Utility: request runtime permissions via centralized helper
async function ensureCapturePermissions(video: boolean, audio: boolean): Promise<boolean> {
  const kinds: PermissionKind[] = [];
  if (video) kinds.push("camera");
  if (audio) kinds.push("microphone");
  if (!kinds.length) return false;
  let granted = false;
  await runWithPermissions(kinds, async () => {
    granted = true;
  });
  return granted;
}

/*
 * One capture size for both cameras. Without it each camera falls back to
 * whatever its nearest format is, and the in-place flip copied the previous
 * camera's actual format onto the next one, so switching front/back while
 * live drifted to a different shape and the picture came back zoomed in.
 */
const CAMERA_CAPTURE = { width: 1280, height: 720, frameRate: 30 };
function cameraVideo(facing: Facing) {
  return { ...CAMERA_CAPTURE, facingMode: facing === "front" ? "user" : "environment" } as any;
}

// Utility: compute RTCView stream URL from MediaStream
function computeStreamURL(ms: any): string | null {
  try {
    if (ms?.toURL) {
      const u = ms.toURL();
      if (u && typeof u === "string") return u;
    }
  } catch {}
  return null;
}

/** A WHIP Location header (often a bare path) against the URL it answered. */
function resolveResourceUrl(location: string, requestUrl: string): string {
  if (/^https?:\/\//i.test(location)) return location;
  const origin = requestUrl.match(/^https?:\/\/[^/]+/i)?.[0] ?? "";
  if (location.startsWith("/")) return origin + location;
  const dir = requestUrl.split("?")[0].replace(/[^/]*$/, "");
  return dir + location;
}

/**
 * Resolve the WHIP endpoint for a broadcast.
 *
 * The two ingests differ in more than a hostname. Livepeer names a broadcast
 * by its SECRET stream key and answers with a redirect to a regional node, so
 * it has to be probed. The self-hosted server names it by the PUBLIC
 * playbackId and takes the key as a credential instead — a path every viewer
 * can read is not a secret to publish against — and it has no regional layer
 * to redirect to, so probing it is pointless.
 */
async function resolveWhipEndpoint(
  streamKey: string,
  stream: { playbackId?: string | null; provider?: string | null },
): Promise<{ url: string; token?: string }> {
  const selfHosted = whipEndpointFor({ ...stream, streamKey });
  if (selfHosted) return selfHosted;

  const probe = `https://livepeer.studio/webrtc/${streamKey}`;
  try {
    const resp = await fetch(probe, { method: "HEAD" as any });
    const loc = resp.headers?.get?.("Location");
    if (loc) return { url: loc };
    const url = (resp as any)?.url;
    return { url: url && url !== probe ? url : probe };
  } catch {
    return { url: probe };
  }
}

// Solo preview, external encoders and games never need the guest runtime.
const GuestMixView = React.lazy(() => import("./GuestMixView").then(module => ({ default: module.GuestMixView })));

// Component
const WebRTCPublisher: React.FC<WebRTCPublisherProps> = ({
  mixHost,
  streamKey,
  playbackId,
  provider,
  active,
  facing,
  micMuted,
  cameraOff,
  videoLook = "none",
  studio,
  onPreviewReady,
  onConnected,
  onError,
  onStats,
  onSelfHostedUnreachable,
  screenSharing = false,
  onGameReady,
  onScreenShareEnded,
  onDeviceRefused,
  onExtensionShare,
  debug = false,
  disconnectGraceMs,
}) => {
  // Primitives, so the effect below re-applies the chain only when a step
  // actually comes or goes, not on every render of a fresh object.
  const studioSupported = !!studio?.supported;
  const studioBackground = !!studio?.background;
  const studioOverlay = !!studio?.overlay;
  // One function for the whole mount. stopPeer and the callbacks built on it
  // list this as a dependency, so a fresh one per render rebuilt them all on
  // every render and restarted the screen-share status poll each time.
  const debugRef = useRef(debug);
  debugRef.current = debug;
  const dbg = useCallback((...args: any[]) => { if (debugRef.current) console.log('[WebRTCPublisher]', ...args); }, []);
  const dbe = (...args: any[]) => { console.log('[WebRTCPublisher][ERROR]', ...args); };
  const { t } = useTranslation();
  // Refs and state
  const pcRef = useRef<RTCPeerConnection | MixedUplink | null>(null);
  const mixRef = useRef<LiveMix | null>(null);
  const [mixPreview, setMixPreview] = useState(false);
  const pcGenerationRef = useRef<number>(0);
  const streamRef = useRef<any>(null);
  const gameOnly = !!onGameReady;
  const gameReadyRef = useRef(onGameReady);
  gameReadyRef.current = onGameReady;
  // What this capture was opened with. The other device can join later.
  const openedRef = useRef({ camera: false, mic: false });
  const addingDeviceRef = useRef(false);
  // One question per tap: a refused device waits to be turned off and on again.
  const refusedRef = useRef({ camera: false, mic: false });
  const [deviceEpoch, setDeviceEpoch] = useState(0);
  const onDeviceRefusedRef = useRef(onDeviceRefused);
  onDeviceRefusedRef.current = onDeviceRefused;
  const videoSenderRef = useRef<any>(null);
  const audioSenderRef = useRef<any>(null);
  const currentVideoTrackRef = useRef<any>(null);
  const replacingTrackRef = useRef(false);
  const statsIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastVideoBytesRef = useRef<{ bytes: number; ts: number } | null>(null);
  const negotiateTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const startingRef = useRef(false);
  const disconnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  // Set once a direct self-hosted attempt has proven itself dead, so the
  // restart below reaches for the edge instead of running the probe again —
  // the probe is what said "reachable" in the first place.
  const forceRelayRef = useRef(false);
  // One media-leg recovery per mount, and it is the only thing that restarts a
  // connection here: a drop after the grace period still escalates as an error
  // rather than reconnecting on its own, and a loop of restarts would be worse
  // than the error it replaced.
  const mediaRetryUsedRef = useRef(false);
  // Track the camera facing we believe is currently active to avoid accidental flips
  const currentFacingRef = useRef<Facing>("front");
  // Stable callback refs to avoid effect restarts on prop function identity changes
  const onConnectedRef = useRef<WebRTCPublisherProps["onConnected"] | null>(null);
  const onErrorRef = useRef<WebRTCPublisherProps["onError"] | null>(null);
  const onStatsRef = useRef<WebRTCPublisherProps["onStats"] | null>(null);
  useEffect(() => { onConnectedRef.current = onConnected; }, [onConnected]);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);
  useEffect(() => { onStatsRef.current = onStats; }, [onStats]);
  const onSelfHostedUnreachableRef = useRef(onSelfHostedUnreachable);
  onSelfHostedUnreachableRef.current = onSelfHostedUnreachable;

  // What this broadcast publishes with. Read at connect time through a ref, so
  // a stream entity that loads after the last render cannot leave a start on
  // stale provider or playbackId values. After a Livepeer fallback it holds
  // the re-provisioned stream until the screen's own props catch up; a
  // different stream key arriving from the screen means a different broadcast
  // and drops the fallback.
  const propsCredsRef = useRef({ streamKey, playbackId, provider });
  propsCredsRef.current = { streamKey, playbackId, provider };
  const fallbackCredsRef = useRef<{
    fromKey: string;
    streamKey: string;
    playbackId?: string | null;
    provider?: string | null;
  } | null>(null);
  const livepeerFallbackUsedRef = useRef(false);
  const streamKeyIs = (key: string) => propsCredsRef.current.streamKey === key;
  const currentCreds = () => {
    const fb = fallbackCredsRef.current;
    if (fb && (streamKeyIs(fb.fromKey) || streamKeyIs(fb.streamKey))) return fb;
    if (fb) {
      fallbackCredsRef.current = null;
      livepeerFallbackUsedRef.current = false;
    }
    return propsCredsRef.current;
  };

  const [localURL, setLocalURL] = useState<string | null>(null);
  const [localReady, setLocalReady] = useState(false);
  /*
   * Bumped whenever the capture track is replaced outright.
   *
   * A camera look lives on the track, not on the session, so a flip that has to
   * fall back to a fresh getUserMedia drops it — and the creator would see
   * their look vanish for no reason they could act on. The in-place
   * `applyConstraints` flip keeps the same track and needs none of this; this
   * exists for the fallback.
   */
  const [videoTrackEpoch, setVideoTrackEpoch] = useState(0);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const acquiringRef = useRef(false);
  // Read from the AppState listener, which is registered once for the mount.
  const micMutedRef = useRef(micMuted);
  micMutedRef.current = micMuted;
  const cameraOffRef = useRef(cameraOff);
  cameraOffRef.current = cameraOff;
  const facingRef = useRef(facing);
  facingRef.current = facing;
  // The screen track while sharing; camera-only effects leave the sender alone then.
  const screenTrackRef = useRef<any>(null);
  const [sharingScreen, setSharingScreen] = useState(false);
  // The shared screen as its own stream, so the creator sees exactly what
  // viewers get while sharing instead of a blank card.
  const [screenURL, setScreenURL] = useState<string | null>(null);
  const onScreenShareEndedRef = useRef(onScreenShareEnded);
  onScreenShareEndedRef.current = onScreenShareEnded;
  /*
   * iPhone share published by the broadcast extension itself (newer builds).
   * The app hands it a ticket, keeps the camera on air until the extension
   * reports it is connecting, then takes its own publish off the stream (the
   * ingest allows one publisher per stream) and puts the camera back when the
   * share ends.
   */
  const extShareRef = useRef<{ id: string; handedOff: boolean; startedAt: number } | null>(null);
  const [extShare, setExtShare] = useState<{ phase: "waiting" | "connecting" | "live"; mic: boolean } | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  // The WHIP session's own URL, so handing the stream over can end it at once
  // instead of waiting for the server to notice the peer went quiet.
  const whipResourceRef = useRef<{ url: string; token?: string } | null>(null);
  // A broadcast that was on air and lost its connection (Wi-Fi changed, a dead
  // spot): when to stop trying to put it back up, and the next try.
  const dropDeadlineRef = useRef<number | null>(null);
  const dropRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAfterDropRef = useRef<() => void>(() => {});
  const activeRef = useRef(active);
  activeRef.current = active;
  // Re-acquires the camera; set by the background effect below.
  const reacquireCameraRef = useRef<() => Promise<void>>(async () => {});
  // Android: the system "Start recording?" prompt backgrounds the app, and
  // its return must not swap a camera into the sender over the screen track
  // that is about to arrive.
  const shareStartingRef = useRef(false);
  // A share stopped while the app was in the background (from the system
  // notification) cannot open the camera; the next return to the app does.
  const cameraPendingRef = useRef(false);
  const localReadyRef = useRef(localReady);
  localReadyRef.current = localReady;

  // How long a broadcast that never got on air may take to connect. One that
  // was on air keeps trying for LIVE_GRACE_SECONDS, as long as the server does.
  const graceMs = useMemo(() => (typeof disconnectGraceMs === 'number' ? disconnectGraceMs : 90000), [disconnectGraceMs]);

  useEffect(() => {
    dbg('config', { graceMs });
  }, [graceMs]);

  // Game capture starts before the first on-air callback. Keep audience
  // playback suspended even when the game covers this screen.
  useLayoutEffect(() => {
    if (active || gameOnly) return visualActivity.holdLivePublisher();
  }, [active, gameOnly]);

  // iPhone: keep the audio session able to record for as long as the
  // microphone is captured. Any video playing or pausing elsewhere in the app
  // switches it to playback only, which silences the mic and lets iOS suspend
  // the app once a screen share takes the creator out of it.
  useEffect(() => {
    if (!localReady || !streamRef.current?.getAudioTracks().length) return;
    return holdLiveAudioSession(async () => {
      const reports = await (mixRef.current?.source ?? pcRef.current)?.getStats();
      let captured: number | null = null;
      let sent: number | null = null;
      reports?.forEach((r: any) => {
        if (r.kind !== "audio") return;
        if (r.type === "media-source" && typeof r.totalSamplesDuration === "number") captured = r.totalSamplesDuration;
        if (r.type === "outbound-rtp" && typeof r.packetsSent === "number") sent = r.packetsSent;
      });
      return captured ?? sent;
    });
  }, [localReady]);

  // Android game capture is the original sender track, including on reconnect.
  // iOS uses the system broadcast extension below and never opens a peer here.
  useEffect(() => {
    if (!gameOnly || Platform.OS !== "android") return;
    let cancelled = false;
    let display: any;
    const stop = () => {
      if (cancelled) return;
      cancelled = true;
      screenTrackRef.current = null;
      display?.getTracks().forEach((track: any) => track.stop());
      onScreenShareEndedRef.current?.();
    };
    const acquireGame = async () => {
      try {
        display = await (mediaDevices as any).getDisplayMedia({ video: true });
        if (cancelled) {
          display.getTracks().forEach((track: any) => track.stop());
          return;
        }
        const screen = display.getVideoTracks()[0];
        if (!screen || screen.readyState !== "live") return stop();
        screenTrackRef.current = screen;
        screen.addEventListener("ended", stop);
        const mic = micMutedRef.current ? null : await mediaDevices.getUserMedia({ audio: true, video: false }).catch(() => null);
        if (cancelled || screen.readyState !== "live") {
          mic?.getTracks().forEach((track: any) => track.stop());
          return stop();
        }
        mic?.getAudioTracks().forEach((track: any) => display.addTrack(track));
        openedRef.current = { camera: true, mic: !micMutedRef.current };
        streamRef.current = display;
        setScreenURL(computeStreamURL(display));
        setSharingScreen(true);
        setLocalReady(true);
      } catch {
        stop();
      }
    };
    void acquireGame();
    return () => {
      cancelled = true;
      display?.getTracks().forEach((track: any) => track.stop());
    };
  }, [gameOnly]);

  useEffect(() => {
    if (gameOnly && localReady && screenTrackRef.current?.readyState === "live") {
      gameReadyRef.current?.();
    }
  }, [gameOnly, localReady]);

  useEffect(() => {
    onPreviewReady?.(localReady);
    return () => onPreviewReady?.(false);
  }, [localReady, onPreviewReady]);

  // Preview acquisition (single capture)
  useEffect(() => {
    let cancelled = false;
    if (gameOnly) return;
    const acquire = async () => {
      if (acquiringRef.current) { dbg('acquire() skipped: already acquiring'); return; }
      acquiringRef.current = true;
      dbg('acquire() start', { facing, micMuted, cameraOff, Platform: Platform.OS });
      const granted = await ensureCapturePermissions(!cameraOff, !micMuted).catch(() => false);
      if (cancelled) return;
      if (!granted) {
        const err = new Error(_translateCopy("copy.e00f9d796d44", { defaultValue: "Camera/Microphone permission denied" }));
        dbe('permission denied');
        onErrorRef.current?.(err);
        acquiringRef.current = false;
        return;
      }
      // If we already have a stream, just ensure URL is set
      if (streamRef.current) {
        const url = computeStreamURL(streamRef.current);
        if (url) {
          setLocalURL(url);
          setLocalReady(true);
          dbg('acquire(): existing stream; URL restored');
        }
        acquiringRef.current = false; return;
      }
      try {
        const constraints = {
          video: cameraOff ? false : cameraVideo(facing),
          audio: !micMuted,
        };
        dbg('getUserMedia() try', constraints);
        let ms: any;
        try {
          ms = await mediaDevices.getUserMedia(constraints);
        } catch (error) {
          if (cancelled || cameraOff || (error as Error)?.name === "NotAllowedError") throw error;
          ms = await mediaDevices.getUserMedia({ video: true, audio: !micMuted });
        }
        if (cancelled) {
          ms.getTracks().forEach((track: any) => track.stop());
          return;
        }
        openedRef.current = { camera: !cameraOff, mic: !micMuted };
        streamRef.current = ms;
        const v = ms.getVideoTracks?.()[0];
        const a = ms.getAudioTracks?.()[0];
        // Assume we acquired with the requested facing
        currentFacingRef.current = facing;
        if (v) v.enabled = !cameraOffRef.current;
        if (a) a.enabled = !micMutedRef.current;
        // An audio-only preview has no picture to attach to RTCView.
        if (!v && a) {
          setLocalReady(true);
          return;
        }
        const url = computeStreamURL(ms);
        if (url) {
          setLocalURL(url);
          setLocalReady(true);
          dbg('preview URL ready');
        } else {
          setLocalReady(false);
          dbg('preview URL not available yet');
        }
      } catch (e) {
        if (cancelled) return;
        dbe('acquire() failed', e);
        onErrorRef.current?.(e);
      }
    };
    acquire();
    return () => {
      dbg('acquire() cancel cleanup');
      cancelled = true;
      acquiringRef.current = false;
    };
  }, []);

  // Some devices delay stream.toURL() becoming available; probe briefly when we have a stream but no URL yet
  useEffect(() => {
    if (!streamRef.current || localURL) return;
    let tries = 0;
    const id = setInterval(() => {
      tries += 1;
      const u = computeStreamURL(streamRef.current);
      if (u) {
        setLocalURL(u);
        setLocalReady(true);
        dbg('toURL() became available after retries', { tries });
        clearInterval(id);
      } else if (tries >= 15) {
        dbg('toURL() retries exhausted');
        clearInterval(id);
      }
    }, 100);
    return () => clearInterval(id);
  }, [localURL]);

  // Helper: stop current peer connection
  const stopPeer = useCallback(() => {
    dbg('stopPeer()');
    if (statsIntervalRef.current) {
      clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
    if (negotiateTimeoutRef.current) {
      clearTimeout(negotiateTimeoutRef.current);
      negotiateTimeoutRef.current = null;
    }
    if (disconnectTimerRef.current) {
      clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    const pc = pcRef.current;
    pcRef.current = null;
    if (pc) {
      try { pc.close(); } catch {}
    }
    setConnected(false);
    startingRef.current = false;
  }, [dbg]);

  const cancelDropRecovery = useCallback(() => {
    dropDeadlineRef.current = null;
    if (dropRetryTimerRef.current) {
      clearTimeout(dropRetryTimerRef.current);
      dropRetryTimerRef.current = null;
    }
  }, []);

  /*
   * The connection of a broadcast that was on air died. The server keeps the
   * live open (paused) for LIVE_GRACE_SECONDS, so keep publishing again every few
   * seconds until it takes; only once the grace is spent does it end.
   */
  const reconnectAfterDrop = useCallback(() => {
    const now = Date.now();
    if (dropDeadlineRef.current == null) dropDeadlineRef.current = now + LIVE_GRACE_SECONDS * 1000;
    if (now >= dropDeadlineRef.current) {
      cancelDropRecovery();
      setReconnecting(false);
      onErrorRef.current?.(new Error(_translateCopy("copy.3c6fe9ad4d75", { defaultValue: "Peer disconnected" })));
      return;
    }
    dbg('connection dropped while live; publishing again', { msLeft: dropDeadlineRef.current - now });
    setReconnecting(true);
    // Free the stream's one publisher slot for the new connection.
    const resource = whipResourceRef.current;
    whipResourceRef.current = null;
    pcGenerationRef.current += 1;
    stopPeer();
    if (resource) {
      fetch(resource.url, {
        method: "DELETE",
        headers: resource.token ? { authorization: `Bearer ${resource.token}` } : {},
      }).catch(() => {});
    }
    if (dropRetryTimerRef.current) clearTimeout(dropRetryTimerRef.current);
    dropRetryTimerRef.current = setTimeout(() => {
      dropRetryTimerRef.current = null;
      if (dropDeadlineRef.current == null || !activeRef.current) return;
      startPeerRef.current();
    }, RECONNECT_EVERY_MS);
  }, [stopPeer, cancelDropRecovery, dbg]);
  reconnectAfterDropRef.current = reconnectAfterDrop;

  // One publisher slot. Keep sending the solo stream during guest discovery,
  // then reuse the existing handoff and recovery path with the same playback ID.
  const selectMix = useCallback((next: LiveMix | null) => {
    if (mixRef.current === next) return;
    mixRef.current = next;
    setMixPreview(false);
    if (activeRef.current && !extShareRef.current?.handedOff) reconnectAfterDropRef.current();
  }, []);

  // Core: start peer connection and negotiate
  const startPeer = useCallback(() => {
    // Each start call gets a unique generation; only the latest is allowed to complete.
    const myGen = (pcGenerationRef.current = pcGenerationRef.current + 1);
    const run = async () => {
      // This attempt's stream, read now rather than from the closure: the
      // stream entity can land after the last render, and a Livepeer fallback
      // replaces all three mid-broadcast.
      const { streamKey, playbackId, provider } = currentCreds();
      const mix = mixRef.current;
      // Per attempt: the failure handler has to tell "media never started"
      // from "media was flowing and stopped" for THIS connection, and a
      // recovery starts a second one behind it.
      let sawConnected = false;
      let answeredAt = 0;
      // The direct signaling leg died before the server ever answered. Kept
      // per attempt so the catch below can tell a dead route from a real
      // error and hand the attempt to the relay instead of the creator.
      let directSignalingDead = false;
      // The single relay retry is per broadcast, not per mount: a creator who
      // ends one stream and starts another in the same session gets it again.
      // The relayed restart itself arrives with forceRelay set and keeps the
      // spent budget, so it cannot loop.
      if (!forceRelayRef.current) mediaRetryUsedRef.current = false;

      /**
       * The last word on a self-hosted start that never carried media: ask for
       * the same stream on Livepeer and publish there, once per broadcast.
       * Anything else — a Livepeer stream, a broadcast that was already
       * flowing, a fallback that is refused — escalates as before.
       */
      const failOrFallBack = async (err: any) => {
        const ask = onSelfHostedUnreachableRef.current;
        if (provider === "mediamtx" && !sawConnected && !livepeerFallbackUsedRef.current && ask) {
          livepeerFallbackUsedRef.current = true;
          try {
            const next = await ask();
            if (next?.streamKey && next.provider !== "mediamtx") {
              fallbackCredsRef.current = { fromKey: streamKey, ...next };
              forceRelayRef.current = false;
              dbg('self-hosted ingest unreachable; republishing on Livepeer');
              stopPeer();
              startPeerRef.current();
              return;
            }
          } catch (fallbackErr) {
            dbe('Livepeer fallback failed', fallbackErr);
          }
        }
        // "Peer failed" stays literal at its throw sites; only the shown copy is translated.
        onErrorRef.current?.(err?.message === "Peer failed" ? new Error(_translateCopy("copy.ff8bc3b6f5a4", { defaultValue: "Peer failed" })) : err);
      };

      /**
       * Put the broadcast back up over the edge and a TURN relay, leaving the
       * camera and microphone exactly where they are — only the peer
       * connection is rebuilt, so the creator sees "Connecting…" again rather
       * than a restarted preview and a fresh permission prompt.
       */
      const restartOverRelay = async () => {
        const turn = await fetchTurnServers();
        if (!turn.length) {
          // No relay deployed: this stream moves to Livepeer instead, and the
          // marker left above sends the next mint there directly.
          dbg('media failed with no relay to fall back to');
          void failOrFallBack(new Error("Peer failed"));
          return;
        }
        dbg('media leg dead on the direct path; restarting over the relay');
        forceRelayRef.current = true;
        stopPeer();
        startPeerRef.current();
      };

      try {
        if (pcRef.current) { dbg('start(): pc already exists; skipping', { gen: myGen }); return; }
        if (startingRef.current) { dbg('start(): already starting; skipping', { gen: myGen }); return; }
        // The broadcast extension holds the stream while the screen is shared.
        if (extShareRef.current?.handedOff) { dbg('start(): screen share extension is publishing; skipping', { gen: myGen }); return; }
        startingRef.current = true;
        // Only start once local preview is ready to avoid early Camera2 session races
        if (!streamRef.current || !localReady) {
          dbg('start(): aborted, stream/localReady not ready', { hasStream: !!streamRef.current, localReady });
          startingRef.current = false;
          return;
        }
        if (!streamKey) {
          dbe('start(): aborted, streamKey is empty');
          startingRef.current = false;
          onErrorRef.current?.(new Error(_translateCopy("copy.4ee92509d2e0", { defaultValue: "Stream key missing. Cannot publish" })));
          return;
        }
        dbg('resolving WHIP endpoint', { gen: myGen });
        // Self-hosted addresses a broadcast by its public playbackId and takes
        // the key as a credential; null means Livepeer, the default every
        // stream minted before the self-hosted path is.
        const selfHosted = whipEndpointFor({ playbackId, provider, streamKey });
        let { url: redirectUrl, token: whipToken } = await resolveWhipEndpoint(
          streamKey,
          { playbackId, provider },
        );

        // Decide direct vs relayed at connect time, mirroring the web
        // (src/lib/live-ingest.ts + GoLiveBroadcaster.tsx). A reachable ingest
        // answers the probe in well under a second; only the blocked case pays
        // the cap, and it was going nowhere without this anyway. When the
        // ingest is unreachable AND a TURN relay is deployed, signaling rides
        // the api.dehub.io edge and the media rides the relay; with no relay
        // the direct attempt proceeds and fails into the clear network-error
        // path rather than silently.
        // forceRelayRef and the stored failure marker both outrank the probe:
        // each is set only after a direct attempt on this phone actually died,
        // which is better evidence than a probe that passes on the very
        // networks the relay exists for. The marker survives the kill-and-retry
        // loop a stuck creator performs, so a second attempt from a blocked
        // phone goes relay-first instead of repeating the dead direct dial.
        // Web made this move in GoLiveBroadcaster.tsx; mobile had not.
        let relayIce: RTCIceServer[] | undefined;
        if (
          selfHosted &&
          (forceRelayRef.current ||
            (await hadRecentIngestFailure()) ||
            !(await probeIngestReachable()))
        ) {
          const turn = await fetchTurnServers();
          const edge = turn.length
            ? edgeWhipEndpointFor({ playbackId, provider, streamKey })
            : null;
          if (edge) {
            redirectUrl = edge.url;
            whipToken = edge.token;
            relayIce = turn;
          }
        }

        // Direct self-hosted signaling, no relay in front of it — the one path
        // whose network failure teaches the next mint something (live-ingest.ts).
        const directSelfHosted = Boolean(selfHosted) && !relayIce;
        dbg('WHIP endpoint resolved', { gen: myGen, redirectUrl, relayed: !!relayIce });
        if (myGen !== pcGenerationRef.current) { dbg('start(): stale before PC create', { gen: myGen, currentGen: pcGenerationRef.current }); return; }
        const iceServers = [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
          ...(relayIce ?? []),
        ];
        dbg('creating RTCPeerConnection', { gen: myGen, iceServers });
        const mixed = mix?.open();
        const pc: any = mixed ?? new RTCPeerConnection({ iceServers });
        // Guard again in case a newer generation won the race just before assignment
        if (myGen !== pcGenerationRef.current) {
          dbg('start(): newer generation detected; closing freshly created PC', { gen: myGen, currentGen: pcGenerationRef.current });
          try { pc.close(); } catch {}
          startingRef.current = false;
          return;
        }
        pcRef.current = pc;
        setConnected(false);

        const camera = streamRef.current.getVideoTracks?.()[0];
        // A shared screen stays what viewers see when the connection is remade.
        const vTrack = screenTrackRef.current ?? camera;
        const aTrack = streamRef.current.getAudioTracks?.()[0];
        // A mixed uplink sends the canvas and the audio destination. Camera
        // changes go to the local input peer only, never on top of that mix.
        if (mix) {
          const [video, audio] = mix.source.getTransceivers();
          videoSenderRef.current = video.sender;
          audioSenderRef.current = audio.sender;
        }
        if (!mix && vTrack) {
          currentVideoTrackRef.current = camera ?? vTrack;
          if (vTrack === camera) vTrack.enabled = !cameraOffRef.current;
          const vTrans = pc.addTransceiver(vTrack, { direction: "sendonly" });
          videoSenderRef.current = vTrans.sender;
          // Initialize current facing to match prop when starting
          currentFacingRef.current = facing;
          dbg('video sender added', { cameraOff, facing });
        }
        if (!mix && aTrack) {
          aTrack.enabled = !micMutedRef.current;
          const aTrans = pc.addTransceiver(aTrack, { direction: "sendonly" });
          audioSenderRef.current = aTrans.sender;
          dbg('audio sender added', { micMuted });
        }

        pc.onconnectionstatechange = () => {
          const state = pc.connectionState;
          dbg('connectionstatechange', state, { gen: myGen });
          // Ignore state changes from stale generations
          if (myGen !== pcGenerationRef.current) return;
          if (state === "connected") {
            sawConnected = true;
            lastVideoBytesRef.current = null;
            setMixPreview(!!mix);
            setConnected(true);
            setReconnecting(false);
            // Back on air inside the grace.
            cancelDropRecovery();
            // A byte actually arrived over the direct path: whatever this
            // phone remembered about the ingest being unreachable is stale.
            if (directSelfHosted) void clearIngestUnreachable();
            // Clear any pending disconnect escalation if we recovered
            if (disconnectTimerRef.current) {
              clearTimeout(disconnectTimerRef.current);
              disconnectTimerRef.current = null;
            }
            // starting phase complete
            startingRef.current = false;
            if (negotiateTimeoutRef.current) {
              clearTimeout(negotiateTimeoutRef.current);
              negotiateTimeoutRef.current = null;
            }
            onConnectedRef.current?.();
          }
          if (state === "failed") {
            if (mix && !sawConnected) { mix.stop(); return; }
            setConnected(false);
            // It was on air (or is already being put back): try again rather
            // than end the live on the first failure.
            if (sawConnected || dropDeadlineRef.current != null) {
              reconnectAfterDropRef.current();
              return;
            }
            setReconnecting(false);
            // The server accepted the publish and the media never followed.
            // Signaling and media do not travel together — the offer is an
            // HTTPS POST, the media is UDP to a bare address or a relay — so
            // an exchange can succeed in full on a network that then carries
            // not one byte (observed 2026-08-31: a clean 201 and an applied
            // answer, then connectionState failed with bytesSent 0). Nothing
            // in the POST-failure paths above ever sees that, which is how
            // this used to dead-end on an error with no marker and no retry.
            // It condemns the route exactly as a refused POST does, so it
            // leaves the same marker and earns the same one retry.
            const mediaNeverStarted =
              Boolean(selfHosted) &&
              !sawConnected &&
              answeredAt > 0 &&
              Date.now() - answeredAt < MEDIA_FAILURE_WINDOW_MS;
            if (mediaNeverStarted) {
              void markIngestUnreachable();
              if (directSelfHosted && !mediaRetryUsedRef.current) {
                mediaRetryUsedRef.current = true;
                void restartOverRelay();
                return;
              }
            }
            void failOrFallBack(new Error("Peer failed"));
          }
          if (state === "disconnected") {
            setConnected(false);
            // On mobile, disconnected can be transient. Use a grace period before escalating.
            // A broadcast that was on air waits a few seconds for ICE to come
            // back by itself, then publishes again (the network it was on may
            // be gone for good, as after a Wi-Fi change).
            if (!disconnectTimerRef.current) {
              setReconnecting(true);
              const onAir = sawConnected || dropDeadlineRef.current != null;
              disconnectTimerRef.current = setTimeout(() => {
                disconnectTimerRef.current = null;
                const cur = pcRef.current;
                if (!cur || cur.connectionState !== "connected") {
                  if (onAir) {
                    reconnectAfterDropRef.current();
                    return;
                  }
                  setReconnecting(false);
                  onErrorRef.current?.(new Error(_translateCopy("copy.3c6fe9ad4d75", { defaultValue: "Peer disconnected" })));
                }
              }, onAir ? Math.min(5_000, graceMs) : graceMs);
            }
          }
        };

        const localDesc = mixed
          ? { sdp: await mixed.offer(iceServers) }
          : await (async () => {
              const offer = await pc.createOffer();
              await pc.setLocalDescription({ type: "offer", sdp: withOpusFec(offer.sdp ?? "") });
              dbg('waiting for ICE gathering to complete', { gen: myGen });
              const localDesc: any = await new Promise((resolve) => {
                const max = setTimeout(() => resolve(pc.localDescription), 5000);
                const fn = () => {
                  if (pc.iceGatheringState === "complete") {
                    clearTimeout(max);
                    try { pc.removeEventListener?.("icegatheringstatechange", fn); } catch {}
                    resolve(pc.localDescription);
                  }
                };
                try { pc.addEventListener?.("icegatheringstatechange", fn); } catch {}
              });
              return localDesc;
            })();
        if (myGen !== pcGenerationRef.current) return;
        if (!localDesc?.sdp) throw new Error(_translateCopy("copy.31af95f9d13d", { defaultValue: "Couldn't connect" }));
        dbg('posting offer to WHIP', { gen: myGen });
        let resp: Awaited<ReturnType<typeof fetch>>;
        // A dropped post never errors, it hangs — and the network-failure
        // path below only runs when fetch gives up. Without a cap a filtered
        // network leaves the creator on "Connecting…" for good, with the relay
        // retry never reached. The abort classifies as network-shaped, so the
        // timeout takes the same route as a refused post. Same 15s the web
        // publisher uses (src/lib/livepeer/whip.ts).
        const postAbort = new AbortController();
        const postTimer = setTimeout(() => postAbort.abort(), WHIP_POST_TIMEOUT_MS);
        try {
          resp = await fetch(redirectUrl, {
            method: "POST",
            headers: {
              "content-type": "application/sdp",
              ...(whipToken ? { authorization: `Bearer ${whipToken}` } : {}),
            },
            body: localDesc.sdp,
            signal: postAbort.signal,
          });
        } catch (e) {
          // The WHIP POST itself died on the network. That condemns any
          // self-hosted attempt, relayed included — a relay this phone cannot
          // reach is as dead as the ingest — so remember it and the next mint
          // prefers Livepeer over re-running the same optimistic probe into
          // the same wall; a stuck creator's real behaviour is to retry.
          if (selfHosted && isNetworkShapedError(e) && dropDeadlineRef.current == null) {
            void markIngestUnreachable();
            if (directSelfHosted) directSignalingDead = true;
          }
          throw e;
        } finally {
          clearTimeout(postTimer);
        }
        if (!resp.ok) {
          // Our own publish gate answers 401 (bad key — the same credentials
          // fail everywhere). Any other status on a self-hosted attempt came
          // from a middlebox or edge answering in the server's place, and it
          // repeats identically on every retry — remember it so the next
          // mint on this phone prefers Livepeer.
          if (selfHosted && resp.status !== 401 && dropDeadlineRef.current == null) {
            void markIngestUnreachable();
            if (directSelfHosted) directSignalingDead = true;
          }
          throw new Error(
            _translateCopy("copy.f91fb5efc419", { defaultValue: "WHIP offer failed: {{value1}} {{value2}}", value1: resp.status, value2: await resp.text() })
          );
        }
        if (myGen !== pcGenerationRef.current) { dbg('start(): stale or cancelled before applying answer', { gen: myGen, currentGen: pcGenerationRef.current }); return; }
        dbg('received WHIP answer', { gen: myGen });
        try {
          const location = resp.headers?.get?.("Location");
          whipResourceRef.current = location
            ? { url: resolveResourceUrl(location, redirectUrl), token: whipToken }
            : null;
        } catch {
          whipResourceRef.current = null;
        }
        const answer = await resp.text();
        // FEC and stereo only switch on when the REMOTE fmtp carries them.
        await pc.setRemoteDescription({ type: "answer", sdp: withLineFloor(withOpusFec(answer)) });
        // The publish is accepted from here on, so anything that goes wrong
        // next is the media leg. Stamped after the answer rather than before
        // the POST so a slow exchange does not eat the window.
        answeredAt = Date.now();

        if (negotiateTimeoutRef.current)
          clearTimeout(negotiateTimeoutRef.current);
        negotiateTimeoutRef.current = setTimeout(() => {
          if (myGen !== pcGenerationRef.current) return;
          if (!pcRef.current || pcRef.current.connectionState !== "connected") {
            if (mix) { mix.stop(); return; }
            if (dropDeadlineRef.current != null) {
              reconnectAfterDropRef.current();
              return;
            }
            setReconnecting(false);
            void failOrFallBack(new Error(_translateCopy("copy.4961dc04f31c", { defaultValue: "Connecting took too long" })));
          }
        }, dropDeadlineRef.current != null ? WHIP_POST_TIMEOUT_MS : graceMs);

        statsIntervalRef.current = setInterval(async () => {
          try {
            const reports = await pc.getStats();
            let fps: number | undefined;
            let bitrateKbps: number | undefined;
            let bytesSentNow: number | undefined;
            let nowTs = Date.now();
            reports.forEach((r) => {
              if (r.type === "outbound-rtp" && (r as any).kind === "video") {
                if ((r as any).framesPerSecond)
                  fps = (r as any).framesPerSecond;
                if (typeof (r as any).bytesSent === "number")
                  bytesSentNow = (r as any).bytesSent;
              }
            });
            if (typeof bytesSentNow === "number") {
              const prev = lastVideoBytesRef.current;
              if (prev && nowTs > prev.ts && bytesSentNow >= prev.bytes) {
                const deltaBytes = bytesSentNow - prev.bytes;
                const deltaSecs = (nowTs - prev.ts) / 1000;
                const bitsPerSec = (deltaBytes * 8) / (deltaSecs || 1);
                bitrateKbps = Math.round(bitsPerSec / 1000);
              }
              lastVideoBytesRef.current = { bytes: bytesSentNow, ts: nowTs };
            }
            // dbg('stats', { fps, bitrateKbps });
            onStatsRef.current?.({ fps, bitrateKbps });
          } catch {}
        }, 2000);
      } catch (e) {
        if (myGen !== pcGenerationRef.current) return;
        dbe('start() failed', e);
        startingRef.current = false;
        if (mix) { mix.stop(); return; }
        // Putting a dropped broadcast back up: no network yet, or the server
        // has not let go of the old connection. Try again until the grace ends.
        if (dropDeadlineRef.current != null) {
          if (myGen === pcGenerationRef.current) reconnectAfterDropRef.current();
          return;
        }
        // A direct WHIP POST that never reached the server condemns the
        // route, not the broadcast. The media-failure path already earns one
        // relay retry for the case where the server answered and no bytes
        // followed; a POST that is dropped or forged into a refusal is the
        // same dead route one step earlier and had been dead-ending on an
        // error instead — the blocked networks the relay was built for hit
        // this branch, not the other one. Same one-retry budget.
        if (directSignalingDead && !mediaRetryUsedRef.current) {
          mediaRetryUsedRef.current = true;
          void restartOverRelay();
          return;
        }
        void failOrFallBack(e);
      }
    };
    run();
    return;
  }, [cameraOff, facing, micMuted, streamKey, localReady, graceMs, stopPeer, dbg]);

  // Start/stop publishing
  const startPeerRef = useRef<() => void>(() => {});
  const stopPeerRef = useRef<() => void>(() => {});
  useEffect(() => { startPeerRef.current = startPeer; }, [startPeer]);
  useEffect(() => { stopPeerRef.current = stopPeer; }, [stopPeer]);
  useEffect(() => {
    if (gameOnly && Platform.OS === "ios") return;
    if (active) {
      startPeerRef.current();
    } else {
      cancelDropRecovery();
      stopPeerRef.current();
    }
    return () => {
      // Invalidate any in-flight start by bumping generation on dependency cycle cleanup
      pcGenerationRef.current = pcGenerationRef.current + 1;
    };
  }, [active, gameOnly]);
  useEffect(() => cancelDropRecovery, [cancelDropRecovery]);

  // Apply mic toggle to both sender and preview track
  useEffect(() => {
    dbg('micMuted changed -> applying', { micMuted });
    const s: any = streamRef.current;
    const aLocal: any = s?.getAudioTracks?.()[0];
    if (aLocal) {
      try {
        aLocal.enabled = !micMuted;
      } catch {}
    }
    const aSend: any = audioSenderRef.current?.track;
    if (aSend) {
      try {
        aSend.enabled = !micMuted;
      } catch {}
    }
  }, [micMuted, localReady]);

  /*
   * A camera or microphone that was left off at the start, turned on during
   * the live. It is only ever opened by the creator's own tap. The connection
   * has no place for a device it did not start with, so it is made again with
   * both, the same way a dropped network is.
   */
  useEffect(() => {
    const local: any = streamRef.current;
    if (cameraOff) refusedRef.current.camera = false;
    if (micMuted) refusedRef.current.mic = false;
    if (!localReady || !local || addingDeviceRef.current) return;
    if (gameOnly && Platform.OS === "ios") return;
    const kind = !gameOnly && !cameraOff && !openedRef.current.camera && !refusedRef.current.camera ? "camera"
      : !micMuted && !openedRef.current.mic && !refusedRef.current.mic ? "mic" : null;
    if (!kind) return;
    const camera = kind === "camera";
    addingDeviceRef.current = true;
    void (async () => {
      try {
        if (!(await ensureCapturePermissions(camera, !camera))) throw new Error("permission");
        const wanted = facingRef.current;
        const added: any = await mediaDevices.getUserMedia(camera ? { video: cameraVideo(wanted), audio: false } : { audio: true, video: false });
        const track = added.getTracks()[0];
        // The live ended while the phone was asking.
        if (!track || streamRef.current !== local) {
          track?.stop();
          return;
        }
        local.addTrack(track);
        openedRef.current = { ...openedRef.current, [kind]: true };
        if (camera) {
          currentFacingRef.current = wanted;
          currentVideoTrackRef.current = track;
          track.enabled = !cameraOffRef.current;
          setVideoTrackEpoch((e) => e + 1);
          const url = computeStreamURL(local);
          if (url) setLocalURL(url);
        } else {
          track.enabled = !micMutedRef.current;
        }
        // While the iPhone's own screen broadcast holds the stream, the new
        // device joins when the app takes it back.
        if (activeRef.current && !extShareRef.current) reconnectAfterDropRef.current();
      } catch (e) {
        dbe('could not add a device', kind, e);
        refusedRef.current[kind] = true;
        if (streamRef.current === local) onDeviceRefusedRef.current?.(kind);
      } finally {
        addingDeviceRef.current = false;
        // The other one may have been turned on meanwhile.
        setDeviceEpoch((n) => n + 1);
      }
    })();
  }, [cameraOff, micMuted, localReady, gameOnly, deviceEpoch]);

  // Apply camera toggle and handle reacquire when needed
  useEffect(() => {
    if (gameOnly) return;
    // Avoid toggling video before camera session is configured on Android
    if (!localReady) return;
    dbg('cameraOff changed -> applying', { cameraOff });
    const sender: any = screenTrackRef.current ? null : videoSenderRef.current;
    const s: any = streamRef.current;
    const vLocal: any = s?.getVideoTracks?.()[0];
    const track: any = sender?.track || currentVideoTrackRef.current || vLocal;
    if (!track) return;
    try {
      track.enabled = !cameraOff;
    } catch {}
    if (vLocal && vLocal !== track) {
      try {
        vLocal.enabled = !cameraOff;
      } catch {}
    }
  }, [cameraOff, localReady]);

  /*
   * Apply the camera look and the phone studio's steps after it.
   *
   * Always the LOCAL capture track, never the sender's: react-native-webrtc
   * hangs the processor off the camera's VideoSource, so a sender track would
   * be ignored outright. There is no "off" processor: removing a look means
   * removing the chain, and `videoEffectChain` knows which shape of "nothing"
   * each platform survives — on Android an empty array kills the app.
   *
   * Names that no processor is registered under are logged and dropped
   * natively, so a build with none registered publishes a plain picture
   * rather than failing.
   */
  useEffect(() => {
    if (gameOnly || !localReady) return;
    const s: any = streamRef.current;
    const track: any = s?.getVideoTracks?.()[0];
    if (!track || typeof track._setVideoEffects !== "function") return;
    try {
      const chain = videoEffectChain(videoLook, Platform.OS, {
        supported: studioSupported,
        background: studioBackground,
        overlay: studioOverlay,
      });
      track._setVideoEffects(chain);
      dbg("video effects applied", { chain });
    } catch (e) {
      // Never fatal: the broadcast is worth more than the filter.
      dbg("video effects could not be applied", e);
    }
  }, [videoLook, studioSupported, studioBackground, studioOverlay, localReady, videoTrackEpoch]);

  // Flip camera: only when facing prop changes and preview is ready
  useEffect(() => {
    let cancelled = false;
    if (!localReady) return;
    if (gameOnly) return;
    // Do nothing if we already are on the requested facing
    if (cameraOffRef.current || currentFacingRef.current === facing) return;
    // The sender carries the screen; the camera is re-acquired facing the
    // right way when the share stops.
    if (screenTrackRef.current) return;
    dbg('facing change -> flip requested', { from: currentFacingRef.current, to: facing });
    const flipInPlace = async () => {
      const s: any = streamRef.current;
      const vLocal: any = s?.getVideoTracks?.()[0];
      const track: any =
        videoSenderRef.current?.track || currentVideoTrackRef.current || vLocal;
      if (!track) return false;
      // Same track, same target size: the other camera opens at the format
      // this one was asked for, not at whatever it actually landed on.
      if (typeof track.applyConstraints === "function") {
        try {
          dbg('applyConstraints() -> flipping in place');
          await track.applyConstraints(cameraVideo(facing));
          currentFacingRef.current = facing;
          return true;
        } catch (e) {
          dbg('applyConstraints() flip failed', e);
        }
      }
      return false;
    };

    const replaceTrack = async () => {
      if (!streamRef.current) return;
      try {
        replacingTrackRef.current = true;
        dbg('replaceTrack(): try in-place first');
        // Prefer in-place camera flip to avoid restarting the Camera2 session
        const flipped = await flipInPlace();
        if (flipped) { dbg('replaceTrack(): in-place flip succeeded'); return; }

        const local = streamRef.current;
        if (cancelled || cameraOffRef.current || screenTrackRef.current || !local) return;
        const s = await mediaDevices.getUserMedia({
          video: cameraVideo(facing),
          audio: false,
        });
        const newTrack = s.getVideoTracks()[0];
        if (!newTrack || cancelled || cameraOffRef.current || screenTrackRef.current || local !== streamRef.current) {
          s.getTracks().forEach((track: any) => track.stop());
          return;
        }
        const old = local.getVideoTracks()[0];
        const sender = pcRef.current ? videoSenderRef.current : null;
        try {
          local.addTrack(newTrack);
          if (sender) {
            await sender.replaceTrack(newTrack);
            // react-native-webrtc can resolve on native failure without
            // updating sender.track. Keep the camera still serving viewers.
            if (sender.track !== newTrack) throw new Error("Camera replacement was not applied");
          }
        } catch (error) {
          try { local.removeTrack(newTrack); } catch {}
          newTrack.stop();
          throw error;
        }
        currentVideoTrackRef.current = newTrack;
        newTrack.enabled = !cameraOffRef.current;
        // We explicitly requested the new facing
        currentFacingRef.current = facing;
        // A brand new track carries no look; the effect below re-applies it.
        setVideoTrackEpoch((e) => e + 1);

        setTimeout(() => {
          if (streamRef.current !== local) return;
          if (old && old !== newTrack) {
            try {
              local.removeTrack(old);
              dbg('replaceTrack(): removed old track');
            } catch {}
            try {
              old.stop();
              dbg('replaceTrack(): stopped old track');
            } catch {}
          }
          try {
            s.getTracks?.().forEach((t: any) => {
              if (t !== newTrack)
                try {
                  t.stop();
                  dbg('replaceTrack(): stopped temp stream track');
                } catch {}
            });
          } catch {}
        }, 300);

        const url = computeStreamURL(local);
        if (url) { setLocalURL(url); dbg('replaceTrack(): updated preview URL'); }
      } catch (e) {
        // The camera that was on is still sending: a flip that failed must
        // not end the live.
        if (cancelled) return;
        dbe('replaceTrack() failed', e);
        reportError('LiveCameraFlip', ['camera flip failed', e], { level: 'warn', metadata: { platform: Platform.OS } });
        toastError(_translateCopy("goLive.flipFailed", { defaultValue: "Could not switch the camera" }));
      } finally {
        replacingTrackRef.current = false;
      }
    };
    // Only flip when preview is ready and not in the middle of replacement
    if (localReady && !replacingTrackRef.current) replaceTrack();
    return () => {
      dbg('flip effect cleanup');
      cancelled = true;
    };
  }, [facing, localReady, onError]);

  /*
   * Re-acquire the camera after the app comes back from the background.
   *
   * Android hands the camera to whichever app is in front, and the capture
   * session it evicts does not come back on its own: the track stays "live",
   * the peer stays connected, and viewers get a frozen frame for the rest of
   * the broadcast. So on return the old capture is stopped first (the same
   * camera cannot be opened twice) and a fresh track is swapped into the
   * sender in place; the stream, the peer and the audio leg are untouched.
   */
  useEffect(() => {
    if (gameOnly) return;
    let wentBackground = false;
    let cancelled = false;
    const reacquireCamera = async () => {
      const local: any = streamRef.current;
      if (cameraOffRef.current || !local || replacingTrackRef.current) return;
      // Sharing the screen sends the app to the background on purpose; the
      // camera comes back when the share stops, not on every return.
      if (screenTrackRef.current || extShareRef.current || shareStartingRef.current) return;
      replacingTrackRef.current = true;
      try {
        const old: any = local.getVideoTracks?.()[0];
        if (old) {
          try { local.removeTrack(old); } catch {}
          try { old.stop(); } catch {}
        }
        const wanted = currentFacingRef.current;
        const s: any = await mediaDevices.getUserMedia({
          video: cameraVideo(wanted),
        });
        const newTrack = s.getVideoTracks?.()[0];
        if (!newTrack) return;
        if (cancelled || streamRef.current !== local || screenTrackRef.current || shareStartingRef.current) {
          try { newTrack.stop(); } catch {}
          return;
        }
        try { local.addTrack(newTrack); } catch {}
        currentVideoTrackRef.current = newTrack;
        try { newTrack.enabled = !cameraOffRef.current; } catch {}
        const sender: any = videoSenderRef.current;
        if (sender) {
          try { await sender.replaceTrack(newTrack); } catch {}
        }
        // A brand new track carries no look; the look effect re-applies it.
        setVideoTrackEpoch((e) => e + 1);
        const url = computeStreamURL(local);
        if (url) setLocalURL(url);
        cameraPendingRef.current = false;
        dbg('camera re-acquired after background', { facing: wanted });
      } catch (e) {
        if (AppState.currentState !== "active") cameraPendingRef.current = true;
        dbe('camera re-acquire after background failed', e);
        reportError('LiveScreenShare', ['camera re-acquire failed', e], { level: 'warn', metadata: { platform: Platform.OS } });
      } finally {
        replacingTrackRef.current = false;
      }
    };
    reacquireCameraRef.current = reacquireCamera;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        // Only a preview that was already running counts: the permission
        // prompt at start-up backgrounds the activity on Android too.
        wentBackground = !!streamRef.current && localReadyRef.current;
      } else if (state === "active" && (wentBackground || cameraPendingRef.current)) {
        wentBackground = false;
        void reacquireCamera();
      }
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  /*
   * Screen share while live.
   *
   * getDisplayMedia gives a screen track: on Android after the system's own
   * "start recording" consent, on iOS straight away, with frames arriving once
   * the creator taps Start Broadcast in the picker opened below (the app's
   * broadcast extension sends them over the app group socket). The track
   * replaces the camera on the sender; stopping puts a fresh camera track
   * back, since the camera may have been taken away while the app was in the
   * background.
   */
  useEffect(() => {
    if (gameOnly && Platform.OS !== "ios") return;
    if (!gameOnly && !localReady) return;
    let cancelled = false;

    const stopShare = async (fromSystem: boolean) => {
      const screen = screenTrackRef.current;
      if (!screen) return;
      screenTrackRef.current = null;
      setSharingScreen(false);
      setScreenURL(null);
      try { screen.stop(); } catch {}
      currentFacingRef.current = facingRef.current;
      // A camera swap still in flight would make the re-acquire bail out.
      for (let i = 0; i < 20 && replacingTrackRef.current; i++) {
        await new Promise((r) => setTimeout(r, 100));
      }
      await reacquireCameraRef.current();
      const local: any = streamRef.current;
      const cam: any = local?.getVideoTracks?.()[0];
      const s2: any = videoSenderRef.current;
      // The camera was paused under the share; never hand back a paused track.
      if (cam) { try { cam.enabled = !cameraOffRef.current; } catch {} }
      else cameraPendingRef.current = true;
      if (cam && s2 && s2.track !== cam) {
        try { await s2.replaceTrack(cam); } catch {}
      }
      const url = computeStreamURL(local);
      if (url) setLocalURL(url);
      if (fromSystem) onScreenShareEndedRef.current?.();
    };

    const startShare = async () => {
      if (screenTrackRef.current || extShareRef.current) return;
      // Newer iPhone builds: the extension publishes the share itself.
      if (Platform.OS === "ios" && liveBroadcastPublishSupported()) {
        const url = rtmpPublishUrlFor(currentCreds());
        const id = url ? prepareLiveBroadcast(liveBroadcastIngestUrl(url)) : null;
        if (id) {
          extShareRef.current = { id, handedOff: false, startedAt: Date.now() };
          setShareNotice(null);
          setSharingScreen(true);
          setExtShare({ phase: "waiting", mic: false });
          const shown = await showBroadcastPicker(true);
          if (!shown) {
            dbe('broadcast picker unavailable');
            await finishExtShareRef.current(true);
          }
          return;
        }
      }
      if (gameOnly) {
        onScreenShareEndedRef.current?.();
        return;
      }
      shareStartingRef.current = true;
      try {
        const display: any = await (mediaDevices as any).getDisplayMedia({ video: true });
        const screen: any = display?.getVideoTracks?.()[0];
        if (!screen) throw new Error("no screen track");
        if (cancelled) { try { screen.stop(); } catch {} return; }
        // A camera swap that started before the prompt must land first, or
        // it would replace the screen on the sender right after.
        for (let i = 0; i < 20 && replacingTrackRef.current; i++) {
          await new Promise((r) => setTimeout(r, 100));
        }
        screenTrackRef.current = screen;
        setSharingScreen(true);
        setScreenURL(computeStreamURL(display));
        try {
          screen.addEventListener?.("ended", () => {
            if (screenTrackRef.current === screen) void stopShare(true);
          });
        } catch {}
        // Pause the camera underneath; it is replaced when the share stops.
        try { const cam: any = streamRef.current?.getVideoTracks?.()[0]; if (cam) cam.enabled = false; } catch {}
        const target: any = videoSenderRef.current;
        if (target) await target.replaceTrack(screen);
        if (Platform.OS === "ios") {
          const shown = await showBroadcastPicker();
          if (!shown) throw new Error("broadcast picker unavailable");
        }
        dbg('screen share started');
      } catch (e) {
        dbe('screen share failed', e);
        reportError('LiveScreenShare', ['screen share failed', e], { level: 'warn', metadata: { platform: Platform.OS } });
        shareStartingRef.current = false;
        if (screenTrackRef.current) await stopShare(false);
        else {
          // Declined or failed before a screen track: the prompt may have
          // taken the camera away, so put a fresh one back.
          await reacquireCameraRef.current();
        }
        onScreenShareEndedRef.current?.();
      } finally {
        shareStartingRef.current = false;
      }
    };

    if (gameOnly || screenSharing) void startShare();
    else if (screenTrackRef.current) void stopShare(false);
    else if (extShareRef.current) void finishExtShareRef.current(false);
    return () => { cancelled = true; };
  }, [screenSharing, localReady, gameOnly]);

  /*
   * iPhone: an app in the background cannot use the hardware video encoder.
   * While a screen share has taken the creator into another app the encoder
   * keeps being fed frames and emits broken video, which tears down the
   * viewers' players and the recording (seen 2026-11-22: clean while Riftn was
   * open, corrupt from the moment it was not). So the picture is taken off the
   * sender while Riftn is in the background and put back on return; viewers
   * keep the last frame and the voice carries on.
   */
  useEffect(() => {
    if (Platform.OS !== "ios" || !sharingScreen) return;
    let paused = false;
    const sub = AppState.addEventListener("change", (state) => {
      const sender: any = videoSenderRef.current;
      const screen: any = screenTrackRef.current;
      if (!sender || !screen) return;
      if (state === "background" && !paused) {
        paused = true;
        sender.replaceTrack(null).catch(() => {});
        dbg('screen share: video paused while in background');
      } else if (state === "active" && paused) {
        paused = false;
        sender.replaceTrack(screen).catch(() => {});
        dbg('screen share: video resumed');
      }
    });
    return () => {
      sub.remove();
      if (paused && screenTrackRef.current) {
        try { videoSenderRef.current?.replaceTrack(screenTrackRef.current).catch(() => {}); } catch {}
      }
    };
  }, [sharingScreen]);

  /*
   * The extension took the share: end the app's own publish, so the stream's
   * one publisher slot is free for it, and let go of the camera.
   */
  const handOffToExtension = useCallback(() => {
    const ext = extShareRef.current;
    if (!ext || ext.handedOff) return;
    ext.handedOff = true;
    const resource = whipResourceRef.current;
    whipResourceRef.current = null;
    pcGenerationRef.current += 1;
    stopPeer();
    if (resource) {
      fetch(resource.url, {
        method: "DELETE",
        headers: resource.token ? { authorization: `Bearer ${resource.token}` } : {},
      }).catch(() => {});
    }
    const local: any = streamRef.current;
    const cam: any = local?.getVideoTracks?.()[0];
    if (cam) {
      try { local.removeTrack(cam); } catch {}
      try { cam.stop(); } catch {}
    }
    dbg('screen share: extension is publishing; app publish stopped');
  }, [stopPeer]);

  /*
   * The share is over (stopped here, from Control Center, or it failed):
   * make sure the extension stops, wait for it to leave the stream, then put
   * the camera back on air.
   */
  const finishExtShare = useCallback(async (fromSystem: boolean, notice?: string | null) => {
    const ext = extShareRef.current;
    if (!ext) return;
    stopLiveBroadcast(ext.id);
    extShareRef.current = null;
    setExtShare(null);
    setSharingScreen(false);
    if (notice) setShareNotice(notice);
    if (gameOnly) {
      onScreenShareEndedRef.current?.();
      return;
    }
    if (ext.handedOff) {
      // The extension checks for the stop twice a second; give it time to
      // disconnect so the stream is free for the camera again.
      for (let i = 0; i < 10; i += 1) {
        const st = liveBroadcastStatus(ext.id);
        if (!st || st.state === "ended" || st.state === "failed") break;
        await new Promise((r) => setTimeout(r, 400));
      }
      await new Promise((r) => setTimeout(r, 1500));
      currentFacingRef.current = facingRef.current;
      await reacquireCameraRef.current();
      const local: any = streamRef.current;
      const url = computeStreamURL(local);
      if (url) setLocalURL(url);
      if (activeRef.current) startPeerRef.current();
    }
    if (fromSystem) onScreenShareEndedRef.current?.();
  }, [gameOnly]);
  const finishExtShareRef = useRef(finishExtShare);
  finishExtShareRef.current = finishExtShare;

  // Follow the extension's status while a share is waiting or running.
  const extShareOn = extShare != null;
  useEffect(() => {
    if (!extShareOn) return;
    let reportedLive = false;
    const id = setInterval(() => {
      const ext = extShareRef.current;
      if (!ext) return;
      const st = liveBroadcastStatus(ext.id);
      if (!st) {
        // Never started: the creator closed the picker. Give up after a while.
        const timedOut = Date.now() - ext.startedAt > (gameOnly ? 45_000 : 3 * 60_000);
        if (ext.handedOff ? gameOnly : timedOut) void finishExtShareRef.current(true);
        return;
      }
      // A status that stopped updating means the extension was shut down
      // without saying so; treat it as the end of the share.
      const stale = typeof st.at === "number" && Date.now() / 1000 - st.at > 10 && AppState.currentState === "active";
      if (st.state === "ended" || st.state === "failed" || stale) {
        const notice = !gameOnly && st.state === "failed"
          ? st.reason?.startsWith("refused")
            ? null
            : t("live.screenShare.failed", { defaultValue: "Screen share couldn't reach the live server. You're back on camera." })
          : null;
        void finishExtShareRef.current(true, notice);
        return;
      }
      if (gameOnly) {
        if (!ext.handedOff) {
          ext.handedOff = true;
          gameReadyRef.current?.();
        }
        if (!reportedLive && st.state === "live") {
          reportedLive = true;
          onConnectedRef.current?.();
        }
      } else if (!ext.handedOff) handOffToExtension();
      const phase = st.state;
      const mic = !!st.mic;
      setExtShare((prev) => (prev && prev.phase === phase && prev.mic === mic ? prev : { phase, mic }));
    }, 800);
    return () => clearInterval(id);
  }, [extShareOn, handOffToExtension, gameOnly, t]);

  const onExtensionShareRef = useRef(onExtensionShare);
  onExtensionShareRef.current = onExtensionShare;
  const extShareLive = extShare?.phase === "live";
  useEffect(() => {
    if (!extShareLive) return;
    onExtensionShareRef.current?.(extShareRef.current?.id ?? null);
    return () => onExtensionShareRef.current?.(null);
  }, [extShareLive]);

  useEffect(() => {
    if (!shareNotice) return;
    const id = setTimeout(() => setShareNotice(null), 7000);
    return () => clearTimeout(id);
  }, [shareNotice]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      dbg('unmount cleanup start');
      activeRef.current = false;
      mixRef.current = null;
      if (extShareRef.current) {
        stopLiveBroadcast(extShareRef.current.id);
        extShareRef.current = null;
      }
      try { screenTrackRef.current?.stop(); } catch {}
      screenTrackRef.current = null;
      stopPeer();
      const s = streamRef.current;
      streamRef.current = null;
      if (s) {
        try {
          s.getTracks().forEach((t: any) => t.stop());
          dbg('unmount: stopped all local tracks');
        } catch {}
      }
      setLocalURL(null);
      setConnected(false);
      startingRef.current = false;
      dbg('unmount cleanup done');
    };
  }, []);

  // UI
  return (
    <View className="flex-1 dark-surface bg-black">
      {localURL && !sharingScreen && !mixPreview ? (
        <RTCView
          streamURL={localURL}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
          // A card or an overlay drawn into the picture would read backwards
          // in a mirrored self-view, so while the studio is compositing the
          // preview shows the picture exactly as viewers get it.
          mirror={facing === "front" && !studio?.compositing}
          objectFit={Platform.OS === "ios" ? "cover" : "cover"}
          // @ts-ignore android z-order props
          zOrderMediaOverlay={false}
          // @ts-ignore
          zOrderOnTop={false}
        />
      ) : null}

      {mixHost && active && localReady && streamRef.current && !gameOnly && !screenSharing && !sharingScreen && (
        <React.Suspense fallback={null}>
          <GuestMixView
            key={mixHost.identity.streamId + ":" + mixHost.identity.wallet}
            host={mixHost}
            input={{ stream: streamRef.current, video: currentVideoTrackRef.current, camera: !cameraOff, mic: !micMuted }}
            epoch={videoTrackEpoch + deviceEpoch}
            visible={mixPreview}
            select={selectMix}
          />
        </React.Suspense>
      )}

      {!localReady && (
        <View
          className="absolute inset-0 items-center justify-center"
          pointerEvents="none"
        >
          <View className="bg-zinc-900/60 px-4 py-2 rounded-xl">
            <Text className="text-white text-xs font-semibold">
              {t("live.preparingCamera")}
            </Text>
          </View>
        </View>
      )}

      {sharingScreen && screenURL ? (
        // What viewers get, whole and unmirrored. Inside the app it repeats
        // itself like facing mirrors; that is the honest picture.
        <RTCView
          streamURL={screenURL}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
          mirror={false}
          objectFit="contain"
          // @ts-ignore android z-order props
          zOrderMediaOverlay={false}
          // @ts-ignore
          zOrderOnTop={false}
        />
      ) : null}

      {sharingScreen && extShare ? (
        <View
          className="absolute inset-x-0 items-center"
          style={{ top: extShare.phase === "waiting" ? 112 : 0, bottom: extShare.phase === "waiting" ? undefined : 0, justifyContent: "center" }}
          pointerEvents="none"
        >
          <View className="bg-zinc-900/80 px-4 py-3 rounded-xl items-center mx-6">
            <Text className="text-white text-sm font-semibold text-center">
              {extShare.phase === "waiting"
                ? t("live.screenShare.tapStart", { defaultValue: "Tap Start Broadcast to share your screen" })
                : extShare.phase === "connecting"
                  ? t("live.screenShare.connecting", { defaultValue: "Starting your screen share…" })
                  : t("live.screenShare.sharing", { defaultValue: "You're sharing your screen" })}
            </Text>
            <Text className="text-white/60 text-xs mt-1 text-center">
              {extShare.phase === "waiting"
                ? t("live.screenShare.micTip", { defaultValue: "Turn on Microphone first so viewers hear you." })
                : t("live.screenShare.anyApp", { defaultValue: "Viewers see your screen, in any app, until you stop sharing." })}
            </Text>
            {extShare.phase === "live" ? (
              <Text className={"text-white text-xs mt-2 text-center font-semibold"}>
                {extShare.mic
                  ? t("live.screenShare.micOn", { defaultValue: "Your mic is on" })
                  : t("live.screenShare.micOff", { defaultValue: "Your mic is off. To talk, stop sharing and turn on Microphone when you share again." })}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {shareNotice ? (
        <View className="absolute inset-x-0 items-center" style={{ top: 112 }} pointerEvents="none">
          <View className="bg-zinc-900/80 px-4 py-2.5 rounded-xl items-center mx-6">
            <Text className="text-white text-xs text-center">{shareNotice}</Text>
          </View>
        </View>
      ) : null}

      {sharingScreen && !extShare ? (
        <View
          className="absolute inset-x-0 items-center"
          // Under the header, so the shared picture itself stays in view.
          style={{ top: 112 }}
          pointerEvents="none"
        >
          <View className="bg-zinc-900/80 px-4 py-2.5 rounded-xl items-center mx-6">
            <Text className="text-white text-sm font-semibold">
              {t("live.screenShare.sharing", { defaultValue: "You're sharing your screen" })}
            </Text>
            <Text className="text-white/60 text-xs mt-1 text-center">
              {Platform.OS === "ios"
                ? t("live.screenShare.iosHint", { defaultValue: "Viewers see Riftn while it's open. iPhone pauses the picture when you switch apps; your voice keeps going." })
                : gameOnly ? t("live.screenShare.anyApp") : t("live.screenShare.hint", { defaultValue: "Viewers see your screen. Tap the screen button to switch back to the camera." })}
            </Text>
          </View>
        </View>
      ) : null}

      {localReady && cameraOff && !sharingScreen && !mixPreview && (
        <View
          className="absolute inset-0 items-center justify-center"
          pointerEvents="none"
        >
          <View className="bg-zinc-900/60 px-4 py-2 rounded-xl">
            <Text className="text-white text-xs font-semibold">
              {t("calls.cameraOff")}
            </Text>
          </View>
        </View>
      )}

      {localReady && active && !connected && !(extShare && extShare.phase !== "waiting") && (
        <View
          className="absolute inset-0 items-center justify-center"
          pointerEvents="none"
        >
          <View className="bg-zinc-900/60 px-4 py-2 rounded-xl">
            <Text className="text-white text-xs font-semibold">
              {reconnecting ? t('live.reconnecting') : t('live.connecting')}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
};

export default WebRTCPublisher;
