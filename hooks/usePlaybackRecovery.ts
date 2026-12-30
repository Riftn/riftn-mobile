import { useShortFrameWatch } from './useShortFrameWatch';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { VideoPlayer } from 'expo-video';
import { createPlaybackRecovery, playbackSourceIdentity, playerErrorCode, type PlaybackPhase } from '../libs/playback-recovery';
import { isPictureInPicturePlayer } from '../libs/pictureInPicture';
import { isOfflineNow, onBackOnline } from '../libs/network-online';
import { replaceVideoSource } from '../libs/video-source';
import { pendingLiveSource } from '../libs/live-source';
import { placeOf } from '../libs/playerPlace';
import { rewindFinishedVideo } from '../libs/video-start';
import { keepLiveOffsetAfterReload, startReloadedLiveBehindEdge } from '../libs/videoBuffering';
import { noteLiveStall } from '../libs/liveStallSignal';

/**
 * Feed and Shorts players start with `waitsToMinimizeStalling: false` so the
 * first frame shows without AVPlayer's pre-roll. With that off, AVPlayer's
 * stall behaviour is the legacy one: when the buffer runs dry it drops the
 * rate to 0 and never resumes on its own. JS then sees a pause while the item
 * is still readyToPlay, takes it for a deliberate one, and the clip stays
 * frozen. So stalls are handed back to AVPlayer, which waits for data and
 * carries on.
 *
 * Not at the first frame, though. Turning the wait on while a clip that has
 * only just started is playing makes AVPlayer stop it there and then until it
 * judges the buffer safe: the clip played, froze, and played again on every
 * start. The hand-over waits until there is a few seconds banked (or the whole
 * clip), when it changes nothing on screen. A clip that runs dry before that
 * is handed over on the spot and asked to carry on.
 */
const HANDOVER_RUNWAY_SECONDS = 3;
const HANDOVER_CHECK_MS = 400;
/** Under this much banked, a pause nobody asked for is the buffer running dry. */
const DRY_BUFFER_SECONDS = 0.3;
/**
 * A live keeps about three seconds ahead (LIVE_BUFFER_OPTIONS), so it runs
 * dry from higher up than a clip does: under a second left when AVPlayer drops
 * its rate is a stall, not someone pausing.
 */
const LIVE_DRY_BUFFER_SECONDS = 1;
/**
 * A live that is on air never gives up: no "Playback unavailable", no tap to
 * retry. The first open often lands before the server has the iPhone (AAC)
 * copy ready, and a dropout can last longer than any fixed budget; the player
 * keeps its loading ring and reloads until it plays. Whether the live has
 * ended is the stream's status to say, not the player's.
 */
const LIVE_MAX_RETRIES = Number.POSITIVE_INFINITY;
/**
 * Spacing between a live's reloads: the first at once (a one-off hiccup),
 * then 0.5, 1 and 2 s, then every 3 s for as long as it takes.
 */
const liveRetryDelayMs = (n: number) => (n <= 1 ? 0 : n === 2 ? 500 : n === 3 ? 1000 : n === 4 ? 2000 : 3000);
/**
 * A short is asked to play the moment it is swiped to, often before any of it
 * has arrived. AVPlayer takes the request, calls itself playing and tries to
 * start exactly once: with nothing buffered that try fails, and from then on
 * it only starts when it judges the whole clip safe to play through. On a slow
 * connection that is seconds of a still first frame with the clip already
 * there, and pausing and playing by hand started it at once. So the start is
 * watched until the clock runs: a player sitting paused is asked again, and
 * one holding a second of video without moving is given that pause and play.
 */
const START_TICK_MS = 250;
/** Under the recovery's own ten second reload, which takes over from there. */
const START_WATCH_MS = 9000;
const START_MAX_ASKS = 3;
const START_ASK_GAP_MS = 600;
/** Ticks in a row with video banked and a still clock before the pause and play. */
const START_HELD_TICKS = 3;
const START_HELD_SECONDS = 1;
/** A pause nobody asked for this soon after the ask is the start going wrong. */
const START_WINDOW_MS = 2000;
const START_REPORT_GAP_MS = 20_000;
let lastStartReportAt = 0;
/**
 * iPhone pauses a player when its sound output goes away: Bluetooth switched
 * off, the car left behind, headphones pulled. A live has no reason to stop
 * for that, so it is asked to carry on through the speaker once the output
 * has settled. A few asks close together mean something else keeps pausing it.
 */
const LIVE_RESUME_MS = 300;
const LIVE_RESUME_WINDOW_MS = 10_000;
const LIVE_MAX_RESUMES = 3;
const waitingThroughStalls = new WeakSet<VideoPlayer>();
const needsStallHandover = (player: VideoPlayer) => Platform.OS === 'ios' && !waitingThroughStalls.has(player);
function bankedSeconds(player: VideoPlayer): { ahead: number; whole: boolean } {
  const at = player.currentTime;
  const banked = player.bufferedPosition;
  const total = player.duration;
  return { ahead: banked - at, whole: Number.isFinite(total) && total > 0 && banked >= total - 0.25 };
}
function hasRunway(player: VideoPlayer): boolean {
  try {
    const { ahead, whole } = bankedSeconds(player);
    // A player that cannot say how much it holds is handed over as before.
    return !Number.isFinite(ahead) || whole || ahead >= HANDOVER_RUNWAY_SECONDS;
  } catch { return true; }
}
function ranDry(player: VideoPlayer, under = DRY_BUFFER_SECONDS): boolean {
  try {
    const { ahead, whole } = bankedSeconds(player);
    return Number.isFinite(ahead) && !whole && ahead < under;
  } catch { return false; }
}
function playedOut(player: VideoPlayer): boolean {
  try {
    const total = player.duration;
    return Number.isFinite(total) && total > 0 && player.currentTime >= total - 0.25;
  } catch { return false; }
}
function waitThroughStalls(player: VideoPlayer) {
  if (!needsStallHandover(player)) return;
  waitingThroughStalls.add(player);
  try {
    const current = player.bufferOptions;
    if (current && current.waitsToMinimizeStalling === false) player.bufferOptions = { ...current, waitsToMinimizeStalling: true };
  } catch {}
}

export function usePlaybackRecovery(player: VideoPlayer, source: string | null | undefined, options: {
  component: string;
  postId?: string | number | null;
  allowed: () => boolean;
  /**
   * Hand stalls to AVPlayer only once a few seconds are banked, instead of at
   * the first frame. For players whose every pause goes through
   * `recovery.stop()` first, so a pause that arrives unasked is a stall.
   */
  lateStallHandover?: boolean;
  /** Only the focused Shorts owner can distinguish an unintended stall from a pause. */
  recoverWhileVisible?: () => boolean;
  /**
   * A live stream: several reloads that come back once it plays again, a
   * reload that starts behind the edge instead of at the old position, and a
   * stall that AVPlayer gave up on is picked up again instead of being taken
   * for a pause. Read once, when the player and source are set up.
   */
  live?: boolean;
  /** True while the broadcaster has paused the room. */
  livePaused?: boolean;
}) {
  const latest = useRef(options);
  latest.current = options;
  const [phase, setPhase] = useState<PlaybackPhase>('idle');
  const live = !!options.live;
  const completion = useMemo(() => ({ position: null as number | null }), [player, source, live]);
  // The play request being seen through (see START_TICK_MS).
  const ask = useRef({ at: 0, asks: 0, moved: false, quietUntil: 0 });
  const watchStart = useRef<(() => void) | null>(null);
  /** The viewer pressed LIVE: the next reload does not go back to where it froze. */
  const toLive = useRef(false);
  /** What the player itself said about its last error, for the report. */
  const lastError = useRef<string | undefined>(undefined);
  const recovery = useMemo(() => createPlaybackRecovery({
    allowed: () => !!source && !(live && latest.current.livePaused) && latest.current.allowed(),
    rebufferTimeoutMs: live ? 5000 : undefined,
    maxRetries: live ? LIVE_MAX_RETRIES : 1,
    retryDelayMs: live ? liveRetryDelayMs : undefined,
    // Offline: keep the loaded part and a spinner, wait for the network.
    offline: isOfflineNow,
    resetRetriesOnProgress: live || !!latest.current.recoverWhileVisible,
    play: async (reload, allowed) => {
      const restoring = live && pendingLiveSource(player);
      if (restoring) {
        await restoring;
        if (!allowed()) return;
      }
      // Asked only when it is used: on Android the answer can take a while.
      const reloads = reload || player.status === 'error';
      const position = reloads || completion.position !== null ? placeOf(player) : 0;
      let liveOffset: number | null = null;
      if (live && reloads) { try { liveOffset = player.currentOffsetFromLive; } catch {} }
      if (reloads) {
        await replaceVideoSource(player, source!, { immediate: !!latest.current.lateStallHandover });
        if (!allowed()) return;
        // A live has moved on while it was stuck. The server keeps the last
        // few minutes, so carry on from the same distance behind it; a
        // viewer who was at the edge starts a little behind it as before.
        if (live) {
          startReloadedLiveBehindEdge(player);
          if (!toLive.current) keepLiveOffsetAfterReload(player, liveOffset);
          toLive.current = false;
        }
        else if (position > 0 && (position < player.duration ||
          ((Platform.OS === 'android' || latest.current.lateStallHandover) && !(player.duration > 0)))) {
          // The new item may still be loading, with no length to check against:
          // always so on Android, where the reload then began the clip again.
          // Both players hold the seek until the item is ready.
          player.currentTime = position;
        }
      }
      if (allowed()) {
        if (!live) {
          if (completion.position !== null && position >= completion.position) player.currentTime = 0;
          else rewindFinishedVideo(player);
          completion.position = null;
        }
        // Already running (a short started while it was dragged in): asking
        // again makes AVPlayer reset its rate under a playing clip.
        if (reload || !player.playing) player.play();
        ask.current = { at: Date.now(), asks: 0, moved: false, quietUntil: 0 };
        watchStart.current?.();
      }
    },
    pause: () => { try { player.pause(); } catch {} },
    changed: setPhase,
    report: (event, detail) => {
      require('../libs/errorReporter').reportError(latest.current.component, [`playback ${event}`], {
        level: event === 'failed' ? 'error' : 'info',
        metadata: {
          ...detail, postId: latest.current.postId, status: player.status,
          ...(detail.reason === 'source-error' && lastError.current ? { playerError: lastError.current } : {}),
          ...(live ? { live: true, transport: 'hls' } : { source: playbackSourceIdentity(source ?? '') }),
        },
      });
    },
  }), [player, source, live, completion]);
  // The HLS clock follows audio even when the decoder stops delivering video.
  // Use the optional iPhone sampler only after playback starts. Wait for its
  // six missed samples before spending a live retry.
  useShortFrameWatch(player, live && !!source && !options.livePaused && phase === 'playing', {
    wanted: () => recovery.wanted && recovery.phase === 'playing' && !recovery.replacing &&
      !latest.current.livePaused && latest.current.allowed(),
    onFreeze: (repeated) => {
      if (!repeated) return;
      noteLiveStall(source);
      recovery.fail('video-stalled');
    },
  });
  useEffect(() => {
    setPhase('idle');
    // Reads on a player released between closing and reopening a viewer throw;
    // treat it as a player that is not playing.
    const read = <T,>(get: () => T, fallback: T): T => { try { return get(); } catch { return fallback; } };
    let previousTime = read(() => placeOf(player), 0);
    let handover: ReturnType<typeof setInterval> | undefined;
    // Seeing a start through. Only for players whose every pause goes through
    // recovery.stop() first (the Shorts viewer), and only on iPhone.
    const seesStartsThrough = () => !!latest.current.lateStallHandover && Platform.OS === 'ios';
    const inFront = () => AppState.currentState == null || AppState.currentState === 'active';
    let startWatch: ReturnType<typeof setInterval> | undefined;
    let lastSeenTime = NaN;
    let lastAskAt = 0;
    let heldTicks = 0;
    let helped: 'paused' | 'held' | null = null;
    const endStartWatch = () => { clearInterval(startWatch); startWatch = undefined; };
    const reportStart = (outcome: 'helped' | 'stuck') => {
      const now = Date.now();
      if (!helped || now - lastStartReportAt < START_REPORT_GAP_MS) return;
      lastStartReportAt = now;
      require('../libs/errorReporter').reportError(latest.current.component, [`playback start ${outcome}`], {
        level: 'info',
        metadata: {
          how: helped, asks: ask.current.asks, elapsedMs: now - ask.current.at, sinceAskMs: now - lastAskAt,
          postId: latest.current.postId, source: playbackSourceIdentity(source ?? ''), status: read(() => player.status, 'idle'),
        },
      });
    };
    const askAgain = (how: 'paused' | 'held') => {
      ask.current.asks++;
      lastAskAt = Date.now();
      heldTicks = 0;
      helped = how;
      try {
        if (how === 'held') {
          // Its own pause must not be read as the clip stopping.
          ask.current.quietUntil = lastAskAt + START_ASK_GAP_MS;
          player.pause();
        }
        player.play();
      } catch {}
    };
    const startTick = () => {
      const now = Date.now();
      if (!recovery.wanted) { endStartWatch(); return; }
      const time = read(() => player.currentTime, NaN);
      const before = lastSeenTime;
      lastSeenTime = time;
      if (time > before + 0.03) {
        ask.current.moved = true;
        // The recovery hears progress from the player's ticks; a clip running
        // without them would be reloaded at ten seconds for nothing.
        if (read(() => player.playing, false)) recovery.progress();
        reportStart('helped');
        endStartWatch();
        return;
      }
      if (now - ask.current.at > START_WATCH_MS || ask.current.asks >= START_MAX_ASKS) {
        if (now - lastAskAt >= 2 * START_ASK_GAP_MS) { reportStart('stuck'); endStartWatch(); }
        return;
      }
      const status = read(() => player.status, 'idle');
      if (recovery.replacing || status === 'error' || status === 'idle' || !inFront() || !latest.current.allowed()) { heldTicks = 0; return; }
      if (now - ask.current.at < START_TICK_MS || now - lastAskAt < START_ASK_GAP_MS) return;
      if (!read(() => player.playing, false)) { askAgain('paused'); return; }
      const banked = read(() => bankedSeconds(player), { ahead: 0, whole: false });
      heldTicks = banked.whole || banked.ahead >= START_HELD_SECONDS ? heldTicks + 1 : 0;
      if (heldTicks >= START_HELD_TICKS) askAgain('held');
    };
    watchStart.current = () => {
      endStartWatch();
      if (!seesStartsThrough()) return;
      lastSeenTime = NaN;
      lastAskAt = 0;
      heldTicks = 0;
      helped = null;
      startWatch = setInterval(startTick, START_TICK_MS);
    };
    // A live can freeze without a loading or pause event. Check the native
    // clock too, so a missing JS timeUpdate alone never interrupts playback.
    let lastMotion = Date.now();
    let lastClock = previousTime;
    const liveWatch = live ? setInterval(() => {
      const now = Date.now();
      const clock = read(() => player.currentTime, NaN);
      if (!inFront() || !latest.current.allowed() || latest.current.livePaused ||
          recovery.phase !== 'playing' || recovery.replacing || !Number.isFinite(clock) ||
          clock !== lastClock) {
        lastMotion = now;
      } else if (now - lastMotion >= 6000) {
        lastMotion = now;
        // Counts toward the move to the light copy before the reload.
        noteLiveStall(source);
        recovery.fail('clock-stalled');
      }
      lastClock = clock;
    }, 2000) : undefined;
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    let resumedAt: number[] = [];
    /** The system paused the live while the app was off screen. */
    let setAside = false;
    const resumesLive = () => live && Platform.OS === 'ios' && !isPictureInPicturePlayer(player);
    const resumeLive = () => {
      const now = Date.now();
      resumedAt = resumedAt.filter((at) => now - at < LIVE_RESUME_WINDOW_MS);
      if (resumedAt.length >= LIVE_MAX_RESUMES) return false;
      resumedAt.push(now);
      clearTimeout(resumeTimer);
      recovery.waiting();
      resumeTimer = setTimeout(() => {
        if (!recovery.wanted || recovery.replacing || latest.current.livePaused || !latest.current.allowed()) return;
        try { if (!player.playing) player.play(); } catch {}
      }, LIVE_RESUME_MS);
      return true;
    };
    const appState = live ? AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !setAside) return;
      setAside = false;
      if (!recovery.wanted) recovery.start();
    }) : undefined;
    const subs = [
      player.addListener('playToEnd', () => {
        // The playlist can run out during a reconnect. Only the room can end a live.
        if (live) {
          if (recovery.wanted && !latest.current.livePaused) recovery.fail('playlist-ended');
          return;
        }
        if (player.loop) return;
        completion.position = read(() => player.currentTime, 0);
        recovery.stop();
      }),
      player.addListener('statusChange', ({ status, error }) => {
        if (status === 'error') {
          const code = error?.message?.match(/(?:response code|status code):?\s*(\d{3})/i)?.[1];
          lastError.current = playerErrorCode(error?.message);
          recovery.fail(code ? `http-${code}` : 'source-error');
        }
        if (status === 'loading') recovery.waiting();
      }),
      player.addListener('playingChange', ({ isPlaying }) => {
        clearInterval(handover);
        handover = undefined;
        clearTimeout(resumeTimer);
        if (isPlaying) {
          setAside = false;
          if (!latest.current.lateStallHandover) waitThroughStalls(player);
          else if (needsStallHandover(player)) {
            const check = () => {
              if (!hasRunway(player)) return;
              clearInterval(handover);
              handover = undefined;
              waitThroughStalls(player);
            };
            handover = setInterval(check, HANDOVER_CHECK_MS);
            check();
          }
          recovery.watch();
        } else if (seesStartsThrough() && !recovery.replacing && recovery.wanted) {
          // Nobody here paused it: every pause the viewer makes stops the
          // recovery first.
          const status = read(() => player.status, 'idle');
          if (Date.now() < ask.current.quietUntil || status === 'error' || status === 'idle') return;
          if (!inFront() || playedOut(player)) {
            // Set aside by the system, or the end of the clip.
            if (status === 'readyToPlay') recovery.stop();
            return;
          }
          const resume = () => {
            try { player.play(); } catch {}
            recovery.waiting();
          };
          // Ran dry: let AVPlayer wait for data and go on. It used to be
          // picked up only when the player still called itself ready, and one
          // that had already said "loading" stayed frozen until the reload.
          if (ranDry(player) && (status === 'readyToPlay' || read(() => player.currentTime, 0) > 0)) {
            waitThroughStalls(player);
            resume();
            return;
          }
          if (status === 'loading') { resume(); return; }
          // Stopped before it ever ran, or just as it started: the start
          // going wrong (a pause from the swipe landing after the play, the
          // audio session changing hands), not someone pausing.
          const sinceAsk = Date.now() - ask.current.at;
          const starting = sinceAsk < START_WINDOW_MS || (!ask.current.moved && sinceAsk < START_WATCH_MS);
          if (starting && ask.current.asks < START_MAX_ASKS) {
            ask.current.asks++;
            resume();
            return;
          }
          // A ready item can lose its rate with plenty of media buffered.
          // Leave the play request alive for the active Short's clock watcher.
          if (latest.current.recoverWhileVisible?.() && latest.current.allowed()) {
            recovery.waiting();
            return;
          }
          recovery.stop();
        } else if (read(() => player.status, 'idle') === 'readyToPlay' && !recovery.replacing && recovery.wanted) {
          // Ran dry before the hand-over: let AVPlayer wait for data and go on.
          if (latest.current.lateStallHandover && needsStallHandover(player) && ranDry(player)) {
            waitThroughStalls(player);
            try { player.play(); } catch {}
            return;
          }
          // A live that ran dry: AVPlayer dropped its rate and will not pick
          // up again by itself. Ask it to carry on, and give it the usual
          // window to move before the recovery reloads it. Every pause the
          // viewer makes goes through recovery.stop() first, so it never
          // gets here.
          if (live && playedOut(player)) {
            recovery.fail('playlist-ended');
            return;
          }
          if (live && ranDry(player, LIVE_DRY_BUFFER_SECONDS)) {
            noteLiveStall(source);
            waitThroughStalls(player);
            try { player.play(); } catch {}
            recovery.waiting();
            return;
          }
          if (resumesLive()) {
            if (inFront()) { if (resumeLive()) return; }
            else setAside = true;
          }
          recovery.stop();
        }
      }),
      player.addListener('timeUpdate', ({ currentTime }) => {
        if (read(() => player.playing, false) && Number.isFinite(currentTime) && currentTime !== previousTime) {
          if (live) lastMotion = Date.now();
          recovery.progress();
        }
        previousTime = currentTime;
      }),
    ];
    if (read(() => player.playing, false)) {
      recovery.watch();
      if (!seesStartsThrough()) recovery.progress();
    }
    // Back online: a play that waited on the network carries on from where it
    // stopped; one that only stalled is nudged to play again.
    const offOnline = onBackOnline(() => {
      if (recovery.online()) return;
      if (recovery.wanted && latest.current.allowed() && !read(() => player.playing, false) && !playedOut(player)) {
        try { player.play(); } catch {}
        recovery.waiting();
      }
    });
    return () => {
      offOnline();
      clearInterval(liveWatch);
      clearTimeout(resumeTimer);
      appState?.remove();
      clearInterval(handover);
      endStartWatch();
      watchStart.current = null;
      subs.forEach(sub => sub.remove());
      recovery.stop();
    };
  }, [player, recovery, completion, live]);
  // The existing active-only clock sampler detects stalls even when iOS
  // emits neither a pause nor a buffering event. Reuse the original retry
  // budget, and leave a genuinely empty buffer to the network watchdog.
  const recoverFrozenClock = (escalate: boolean) => {
    if (Platform.OS !== 'ios' || AppState.currentState !== 'active' || !recovery.wanted ||
        recovery.replacing || recovery.waitingForNetwork || !latest.current.recoverWhileVisible?.() ||
        !latest.current.allowed() || playedOut(player) || isOfflineNow()) return;
    recovery.waiting();
    try {
      if (player.status !== 'readyToPlay' || ranDry(player)) return;
      if (escalate) { recovery.fail('clock-stalled'); return; }
      ask.current.quietUntil = Date.now() + START_ASK_GAP_MS;
      if (player.playing) player.pause();
      player.play();
    } catch { /* Ownership changed while the native event was in flight. */ }
  };
  const reloadAtLive = useCallback(() => {
    toLive.current = true;
    recovery.watch();
    recovery.fail('back-to-live');
  }, [recovery]);
  return { recovery, phase, recoverFrozenClock, reloadAtLive };
}
