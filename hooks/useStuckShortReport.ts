import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { VideoPlayer } from 'expo-video';
import { memoryFootprintMB } from '../modules/media-bridge';
import { placeOf, toldPlace } from '../libs/playerPlace';
import { postMediaStats } from '../libs/post-media-session';

/**
 * A Short that comes on screen and does not move.
 *
 * People report Shorts that stop starting by themselves "after a while of
 * scrolling", which no short test sees. Each Short that is on screen, wanted
 * and not paused by the viewer, with its clock still after STUCK_MS, is
 * logged once with how far into the scroll it happened (swipe number, time in
 * Shorts) and what the phone was holding (post players alive, JS heap, app
 * memory). A Short that then starts logs how long it took; one that never
 * does within GIVE_UP_MS says so.
 */
const STUCK_MS = 2000;
const GIVE_UP_MS = 15000;
const TICK_MS = 500;
/** Rows one app session may spend on this. */
const SESSION_BUDGET = 20;
let reportsLeft = SESSION_BUDGET;

/** The current scroll: reset when the Shorts viewer opens. */
const scroll = { openedAt: 0, swipes: 0, stuck: 0 };

export function noteShortsViewerOpened(): void {
  scroll.openedAt = Date.now();
  scroll.swipes = 0;
  scroll.stuck = 0;
}

function heapMB(): number | null {
  try {
    const stats = (globalThis as { HermesInternal?: { getInstrumentedStats?: () => Record<string, number> } })
      .HermesInternal?.getInstrumentedStats?.();
    const bytes = stats?.js_heapSize;
    return typeof bytes === 'number' ? Math.round(bytes / 1_048_576) : null;
  } catch {
    return null;
  }
}

function read<T>(get: () => T, fallback: T): T {
  try { return get(); } catch { return fallback; }
}

export function useStuckShortReport(player: VideoPlayer | null, active: boolean, options: {
  postId?: string | number | null;
  source?: string | null;
  /** On screen, the viewer has not paused it and nothing is over it. */
  wanted: () => boolean;
  firstFrame: () => boolean;
  onMove?: () => void;
  onFreeze?: (escalate: boolean) => void;
  /** The Short sat still for STUCK_MS before it ever moved (runs past the report budget). */
  onStuck?: () => void;
  /** More state for the report: whether the app itself asked it to play, and so on. */
  detail?: () => Record<string, unknown>;
}): void {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    if (!active || !player || !options.source) return;
    const swipe = ++scroll.swipes;
    const startedAt = Date.now();
    let lastClock = read(() => placeOf(player), NaN);
    let reportedAt = 0;
    let gaveUp = false;
    let quietMs = 0;
    let lastTick = startedAt;
    let started = false;
    let frozeAt = 0;
    let frozeReports = 0;
    const report = (message: string, extra: Record<string, unknown>) => {
      if (reportsLeft <= 0) return;
      reportsLeft--;
      const ahead = read(() => player.bufferedPosition - player.currentTime, NaN);
      const source = latest.current.source || '';
      require('../libs/errorReporter').reportError('ShortsViewer', [message], {
        level: 'info',
        metadata: {
          ...extra,
          postId: latest.current.postId,
          swipe,
          inShortsMs: scroll.openedAt ? startedAt - scroll.openedAt : null,
          stuckThisScroll: scroll.stuck,
          players: postMediaStats(),
          heapMB: heapMB(),
          memoryMB: memoryFootprintMB(),
          status: read(() => player.status, 'released'),
          playing: read(() => player.playing, false),
          clock: Math.round(read(() => player.currentTime, 0) * 100) / 100,
          bankedAhead: Number.isFinite(ahead) ? Math.round(ahead * 100) / 100 : null,
          firstFrame: latest.current.firstFrame(),
          kind: /\.m3u8(\?|$)/i.test(source) ? 'hls' : 'mp4',
          ...read(() => latest.current.detail?.() ?? {}, {}),
        },
      });
    };
    const timer = setInterval(() => {
      const now = Date.now();
      // A suspended JS thread cannot tell us how long playback was stuck.
      const step = Math.min(TICK_MS * 2, now - lastTick);
      lastTick = now;
      const clock = read(() => toldPlace(player), NaN);
      // Any move counts, a loop back to the start included.
      const moved = Number.isFinite(clock) && Number.isFinite(lastClock) && Math.abs(clock - lastClock) > 0.05;
      lastClock = clock;
      if (AppState.currentState !== 'active' || !latest.current.wanted()) {
        quietMs = 0;
        frozeAt = 0;
        return;
      }
      if (moved) {
        if (read(() => player.playing, false)) latest.current.onMove?.();
        if (!started) {
          started = true;
          if (reportedAt) report('short stuck then started', { stuckMs: now - startedAt });
        } else if (frozeAt) {
          report('short froze mid-play then resumed', { frozeMs: now - frozeAt, inShortMs: now - startedAt });
          frozeAt = 0;
          frozeReports++;
        }
        quietMs = 0;
        return;
      }
      if (started) {
        // Started and then stopped moving: the freeze people describe as
        // "the sound stops a few shorts later". Logged at most twice a short.
        const before = quietMs;
        quietMs += step;
        if (!frozeAt && frozeReports < 2 && quietMs >= STUCK_MS) {
          frozeAt = now - quietMs;
          report('short froze mid-play', { inShortMs: now - startedAt });
        }
        // Recovery is independent of the telemetry budget. Nudge once, then
        // escalate only if the same stall persists for another three seconds.
        if (before < STUCK_MS && quietMs >= STUCK_MS) latest.current.onFreeze?.(false);
        if (before < 5000 && quietMs >= 5000) latest.current.onFreeze?.(true);
        return;
      }
      quietMs += step;
      if (!reportedAt && quietMs >= STUCK_MS) {
        reportedAt = now;
        scroll.stuck++;
        read(() => latest.current.onStuck?.(), undefined);
        report('short stuck', { stuckMs: now - startedAt });
      } else if (reportedAt && !gaveUp && quietMs >= GIVE_UP_MS) {
        gaveUp = true;
        report('short stuck never started', { stuckMs: now - startedAt });
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [active, player, options.source]);
}
