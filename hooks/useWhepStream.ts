/**
 * A live stream, played over WebRTC, for as long as it works.
 *
 * Owns one WHEP session: opens it when asked, tears it down on the way out,
 * mirrors the viewer's mute switch onto the remote audio track, and — the part
 * every caller depends on — reports failure instead of hiding it, so the
 * surface can fall back to HLS. WebRTC keeps a viewer close to the live edge
 * but is not available on every network.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { visualActivity } from '../libs/visualActivity';
import { holdViewerAudio } from '../libs/liveViewerAudio';
import { liveViewerFellBack } from '../libs/liveStartClock';
import { AppState, Platform } from 'react-native';
import type { MediaStream } from 'react-native-webrtc';
import { whepEndpointFor, type LiveStreamRef } from '../libs/live-ingest';
import type { WhepSubscription } from '../libs/whep';
import {
  forgetWhepSilent,
  isRealPicture,
  rememberWebRtcBlocked,
  rememberWhepSilent,
  webRtcRecentlyBlocked,
  whepRecentlySilent,
} from '../libs/whep-memory';

/**
 * Each stage of the start has its own clock, like the web viewer. One clock
 * from the very start (3.5 s) ran through the offer's own wait and the POST:
 * on 4G the session was often given up on just as it connected, the stream
 * was remembered as "silent" for half an hour, and every reopen went to HLS,
 * which an iPhone plays far less reliably. That was "it took 4 tries to open
 * a live" on the iPhone app.
 *
 * - Answer: offer built and the server's answer back.
 * - Connect: once answered, a media route is up in well under a second where
 *   one exists (CONNECT_TIMEOUT_MS below).
 * - Picture: connected, the first frame waits on the broadcaster's next
 *   keyframe. A desktop screen share that sits still sends them slowly, so it
 *   gets a few seconds. A session that connects and never sends a frame still
 *   moves to HLS after this.
 */
const ANSWER_TIMEOUT_MS = 6000;
const PICTURE_TIMEOUT_MS = 4500;

/**
 * How long the connection itself gets once the server has answered. On a
 * network that carries WebRTC it is up in about half a second. One still not
 * up after this is a network that drops the media, and waiting longer only
 * keeps the viewer on a spinner.
 */
const CONNECT_TIMEOUT_MS = 2000;

/**
 * Once the picture is up, how long it may stand still, or the connection sit
 * in "reconnecting", before the viewer moves to HLS. WebRTC has no buffer to
 * fall back on: when the media stops, the last frame just stays on screen,
 * and the only state the connection reports is "connected". Without this a
 * dropped session froze the live until it was closed and opened again.
 */
export const WHEP_FROZEN_MS = 4000;
const WHEP_FROZEN_CHECK_MS = 1000;

/**
 * iPhone: the app left the screen with a live that may float. The system says
 * nothing to us about its floating window, but only a floating picture keeps
 * decoding out there. Frames still moving between these two looks means the
 * window is up; none means it is not, and the caller takes over the sound.
 */
export const FLOAT_FIRST_LOOK_MS = 600;
export const FLOAT_SETTLED_MS = 2000;
/** Then: this long without a frame and the viewer has closed the window. */
export const FLOAT_CLOSED_MS = 5000;

interface Options {
  /** A prepared HLS player can take over a slow join without a second load. */
  standbyReady?: () => boolean;
  /** False while the stream is not live, is gated, or is playing a replay. */
  enabled: boolean;
  /** False while another screen covers the viewer. */
  focused?: boolean;
  /** Identifies the broadcast; only a self-hosted one has a WHEP endpoint. */
  stream: LiveStreamRef | null | undefined;
  /** The viewer's sound switch, applied to the remote audio track. */
  muted?: boolean;
  /**
   * The broadcaster paused: no frames is expected, not a frozen session, so
   * the freeze watch holds off until they are back.
   */
  paused?: boolean;
  /** iPhone: true when leaving the app should float this picture. Read as the app leaves. */
  canFloat?: () => boolean;
  /** No floating window came up: the session is being let go. */
  onFloatRefused?: () => void;
}

interface Result {
  /** Non-null once media is attached — render it, otherwise fall back. */
  stream: MediaStream | null;
  /** True once WebRTC is out of the picture for this stream. */
  failed: boolean;
  /**
   * An attempt is in flight and has neither arrived nor given up.
   *
   * Callers can preload HLS while this is true without playing it. False
   * whenever there is no WebRTC route, or its native view can mount.
   */
  pending: boolean;
  /** The native renderer has shown a picture for this attempt. */
  hasPicture: boolean;
  /** WebRTC owns the live picture, but the viewer is away. */
  suspended: boolean;
  /** Report the picture size the WebRTC surface rendered. */
  onPicture: (size: { width: number; height: number }) => void;
}

/** Streams that connected and showed no picture once already in this app session. */
const noPictureBefore = new Set<string>();

export function useWhepStream({ enabled, focused: viewerFocused = true, stream, muted = false, paused = false, standbyReady, canFloat, onFloatRefused }: Options): Result {
  const readyRef = useRef(standbyReady);
  readyRef.current = standbyReady;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [foreground, setForeground] = useState(() => ({
    active: Platform.OS !== 'ios' || AppState.currentState !== 'background',
    resumes: 0,
  }));
  const floatRef = useRef({ canFloat, onFloatRefused });
  floatRef.current = { canFloat, onFloatRefused };
  /** The session on screen, once its picture is up. */
  const liveSessionRef = useRef<WhepSubscription | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let away = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const suspend = () => setForeground((current) => current.active ? { ...current, active: false } : current);

    /** Keeps the session while its frames move, which is while it floats. */
    const watchFloat = async (session: WhepSubscription) => {
      const wait = (ms: number) => new Promise<void>((done) => { timer = setTimeout(done, ms); });
      const gone = () => !away || liveSessionRef.current !== session;
      await wait(FLOAT_FIRST_LOOK_MS);
      if (gone()) return;
      let frames = await session.framesDecoded();
      await wait(FLOAT_SETTLED_MS - FLOAT_FIRST_LOOK_MS);
      if (gone()) return;
      let next = await session.framesDecoded();
      if (gone()) return;
      if (next == null || next === frames) {
        floatRef.current.onFloatRefused?.();
        suspend();
        return;
      }
      for (;;) {
        frames = next;
        await wait(FLOAT_CLOSED_MS);
        if (gone()) return;
        next = await session.framesDecoded();
        if (gone()) return;
        // The broadcaster's own pause sends no frames either.
        if ((next == null || next === frames) && !pausedRef.current) { suspend(); return; }
      }
    };

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        if (away) return;
        away = true;
        const session = liveSessionRef.current;
        const wanted = !!floatRef.current.canFloat?.();
        if (session && wanted) { void watchFloat(session); return; }
        if (wanted) floatRef.current.onFloatRefused?.();
        suspend();
      } else if (state === 'active') {
        away = false;
        clearTimeout(timer);
        setForeground((current) => current.active ? current : { active: true, resumes: current.resumes + 1 });
      }
    });
    return () => { away = false; clearTimeout(timer); subscription.remove(); };
  }, []);

  // Suspend like a covered viewer. Disabling the endpoint would start HLS instead.
  const publishing = useSyncExternalStore(visualActivity.subscribe, visualActivity.isPublishingLive);
  const focused = viewerFocused && !publishing;
  const playbackId = stream?.playbackId ?? null;
  const silentBefore = useMemo(
    () => whepRecentlySilent(playbackId) || webRtcRecentlyBlocked(),
    [playbackId, focused, foreground.resumes],
  );
  const endpoint = enabled && !silentBefore ? whepEndpointFor(stream) : null;
  const attempt = useMemo(() => ({ endpoint, playbackId }), [endpoint, playbackId, focused, foreground.resumes]);
  const [result, setResult] = useState<{ attempt: typeof attempt; media: MediaStream | null } | null>(null);
  const [pictureAttempt, setPictureAttempt] = useState<typeof attempt | null>(null);
  const failed = result?.attempt === attempt && result.media === null;
  const media = focused && foreground.active && result?.attempt === attempt ? result.media : null;
  const pictureRef = useRef<{ attempt: typeof attempt; mark: () => void } | null>(null);
  const onPicture = useCallback((size: { width: number; height: number }) => {
    if (pictureRef.current?.attempt === attempt && isRealPicture(size)) pictureRef.current.mark();
  }, [attempt]);

  useEffect(() => {
    const { endpoint, playbackId } = attempt;
    if (!endpoint || !focused || !foreground.active) return;

    const controller = new AbortController();
    let cancelled = false;
    let session: WhepSubscription | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pictured = false;
    const mark = () => {
      if (pictured || cancelled) return;
      pictured = true;
      clearTimeout(timer);
      forgetWhepSilent(playbackId);
      liveSessionRef.current = session ?? null;
      setPictureAttempt(attempt);
    };
    pictureRef.current = { attempt, mark };

    let watchdog: ReturnType<typeof setInterval> | undefined;
    let reconnectingSince = 0;
    let connected = false;
    let connectTimer: ReturnType<typeof setTimeout> | undefined;

    let headStart: ReturnType<typeof setTimeout> | undefined;
    const stopAttempt = () => {
      if (cancelled) return;
      cancelled = true;
      clearTimeout(timer);
      clearInterval(watchdog);
      clearTimeout(headStart);
      clearTimeout(connectTimer);
      controller.abort();
      if (session && liveSessionRef.current === session) liveSessionRef.current = null;
      void session?.stop();
    };

    const giveUp = (reason: string) => {
      if (cancelled) return;
      stopAttempt();
      // Latch HLS for this visit so the picture cannot flap between transports.
      setResult({ attempt, media: null });
      if (!pictured) liveViewerFellBack(reason);
      if (pictured) {
        require('../libs/errorReporter').reportError('LiveStreamPlayer', ['WebRTC playback fell back to HLS'], {
          level: 'info',
          metadata: { playbackId, reason },
        });
      }
    };

    const start = async () => {
      try {
        const { subscribeToWhep } = await import('../libs/whep');
        if (cancelled) return;
        const opened = await subscribeToWhep({
          endpoint,
          signal: controller.signal,
          onStateChange: (state) => {
            if (cancelled) return;
            if (state === 'playing') {
              connected = true;
              clearTimeout(connectTimer);
              if (session) waitForPicture();
            }
            if (state === 'failed') giveUp('connection lost');
            // ICE can sit in "disconnected" for half a minute before it calls
            // it failed; the watchdog below moves on well before that.
            reconnectingSince = state === 'reconnecting' ? reconnectingSince || Date.now() : 0;
          },
        });
        if (cancelled) {
          await opened.stop();
          return;
        }
        session = opened;
        // Answered: the answer clock is done, the connect or picture one starts.
        clearTimeout(timer);
        setResult({ attempt, media: opened.stream });
        watchForFreeze(opened);
        if (connected) waitForPicture();
        else {
          connectTimer = setTimeout(() => {
            if (cancelled || connected || pictured) return;
            // The server answered and the media never arrived: this network
            // does not carry WebRTC. Skip it for a while, on every stream.
            rememberWebRtcBlocked();
            giveUp('no media route');
          }, CONNECT_TIMEOUT_MS);
        }
      } catch (e) {
        if (cancelled) return;
        // The server said no to this stream (one WebRTC cannot carry): the
        // next open goes straight to HLS. Not for a 404, which is a stream
        // between two broadcasts.
        const refused = e as { name?: string; status?: number } | null;
        if (refused?.name === 'WhepRefusedError' && refused.status !== 404) rememberWhepSilent(playbackId);
        giveUp('subscribe failed');
      }
    };

    const watchForFreeze = (session: WhepSubscription) => {
      let lastFrames = -1;
      let lastMovedAt = Date.now();
      let checking = false;
      watchdog = setInterval(() => {
        if (cancelled) return;
        // A phone in the background stops drawing, and the count with it.
        if (AppState.currentState !== 'active' || pausedRef.current) {
          lastMovedAt = Date.now();
          if (reconnectingSince) reconnectingSince = lastMovedAt;
          return;
        }
        const now = Date.now();
        if (reconnectingSince && now - Math.max(reconnectingSince, lastMovedAt) >= WHEP_FROZEN_MS) {
          giveUp('reconnect timed out');
          return;
        }
        if (!pictured || checking) return;
        checking = true;
        void session.framesDecoded().then((frames) => {
          checking = false;
          if (cancelled || AppState.currentState !== 'active' || pausedRef.current || frames == null) return;
          if (frames !== lastFrames) {
            lastFrames = frames;
            lastMovedAt = Date.now();
          } else if (Date.now() - lastMovedAt >= WHEP_FROZEN_MS) {
            giveUp('frozen picture');
          }
        });
      }, WHEP_FROZEN_CHECK_MS);
    };

    // Connected: the first frame waits on the broadcaster's next keyframe.
    // A stream that connects and still shows nothing twice in one app session
    // is remembered, so the next open goes straight to HLS. Once is often a
    // slow keyframe, and HLS is the weaker route on an iPhone.
    const waitForPicture = () => {
      if (cancelled || pictured) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (cancelled || pictured) return;
        if (noPictureBefore.has(playbackId ?? '')) rememberWhepSilent(playbackId);
        else if (playbackId) noPictureBefore.add(playbackId);
        giveUp('no picture');
      }, PICTURE_TIMEOUT_MS);
    };

    // Building the offer and getting the server's answer. Past this the ingest
    // is not reachable from here right now; nothing is remembered.
    timer = setTimeout(() => {
      if (cancelled || pictured || session) return;
      giveUp('no answer');
    }, ANSWER_TIMEOUT_MS);

    if (readyRef.current) {
      headStart = setTimeout(() => {
        if (!cancelled && !pictured && !pausedRef.current && readyRef.current?.()) giveUp('HLS ready');
      }, 2200);
    }
    void start();

    return () => {
      pictureRef.current = null;
      stopAttempt();
    };
  }, [attempt, focused, foreground.active]);

  // The sound switch belongs to the track, not to a player: there is no
  // element in between to mute. Applied on every change, and on first attach.
  useEffect(() => {
    if (!media) return;
    for (const track of media.getAudioTracks()) {
      track.enabled = !muted;
    }
  }, [media, muted]);

  // On the picture, not on the connection: by then the sound has started.
  const sounding = !!media && !muted && pictureAttempt === attempt;
  useEffect(() => (sounding ? holdViewerAudio() : undefined), [sounding]);

  const suspended = !!endpoint && !failed && (!focused || !foreground.active);
  return {
    stream: media,
    failed: failed || silentBefore,
    pending: !!endpoint && !media && !failed && !suspended,
    hasPicture: !!media && pictureAttempt === attempt,
    suspended,
    onPicture,
  };
}

export default useWhepStream;
