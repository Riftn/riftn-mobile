import { useEffect, useRef, useState } from 'react';
import { isThermallyConstrained } from '../modules/media-bridge';
import { onWeakConnection, stallCounter } from './liveLightCopy';
import { carriesFullPicture } from './liveLineTest';

const HEAT_CHECK_MS = 15_000;

/** A slow link, or a phone hot enough that the system is already slowing it. */
async function needsLight(): Promise<boolean> {
  return isThermallyConstrained() || onWeakConnection();
}

/** No picture after this long: the link is too slow for the full stream. */
const SLOW_START_MS = 4_000;
/** The next lives opened within this long ask for the light copy right away. */
const SLOW_LINK_MS = 10 * 60_000;
let slowStartAt = -Infinity;

/** Changing the picture is a short wait of its own, not a slow line. */
const SETTLE_MS = 5_000;

/** Only count distinct interruptions. A settling seek can emit a second wait. */
export function qualitySession(now = Date.now) {
  const stalls = stallCounter(now);
  let last = -Infinity;
  let stable = 0;
  let triedSource = false;
  let slowTests = 0;
  let upgradedAt = Infinity;
  return {
    stall() {
      stable = 0;
      if (now() - last < 2000) return false;
      last = now();
      // Back on the full picture and it stopped again: that line cannot carry it.
      return stalls.note() || last - upgradedAt > SETTLE_MS;
    },
    sample(playing: boolean) {
      stable = playing ? stable + 1 : 0;
      return !triedSource && stable >= 18 && stable % 18 === 0;
    },
    upgraded() {
      triedSource = true;
      upgradedAt = now();
      stalls.reset();
    },
    /** The line was too slow for the full picture. Two looks a visit, they cost data. */
    tooSlow() {
      stable = 0;
      slowTests += 1;
      if (slowTests >= 2) triedSource = true;
    },
  };
}

/**
 * Keep the original playing during the readiness check. Allow one upgrade
 * after 90 seconds of uninterrupted playback, and only once a piece of the
 * full stream came in fast enough, to avoid quality oscillation.
 * `waiting` is true while the viewer wants this live and has no picture yet.
 */
export function useAutoLight(url: string | null | undefined, onLight: boolean, playing: () => boolean, waiting: () => boolean) {
  const [requested, setRequested] = useState<string | null>(null);
  const session = useRef(qualitySession());
  const isPlaying = useRef(playing);
  isPlaying.current = playing;
  const isWaiting = useRef(waiting);
  isWaiting.current = waiting;

  useEffect(() => {
    session.current = qualitySession();
    setRequested(null);
    if (!url) return;
    if (Date.now() - slowStartAt < SLOW_LINK_MS) setRequested(url);
    let cancelled = false;
    void needsLight().then((weak) => {
      if (weak && !cancelled) setRequested(url);
    });
    return () => { cancelled = true; };
  }, [url]);

  // A live that never gets going has no stalls to count.
  useEffect(() => {
    if (!url) return;
    let waited = 0;
    const timer = setInterval(() => {
      if (isPlaying.current()) return clearInterval(timer);
      waited = isWaiting.current() ? waited + 1000 : 0;
      if (waited < SLOW_START_MS) return;
      clearInterval(timer);
      slowStartAt = Date.now();
      setRequested(url);
    }, 1000);
    return () => clearInterval(timer);
  }, [url]);

  // A 1080p60 broadcast is most of the work a phone does while watching. Once
  // it runs hot, the lighter picture lets it cool instead of stuttering.
  useEffect(() => {
    if (!url || requested === url) return;
    const timer = setInterval(() => {
      if (isPlaying.current() && isThermallyConstrained()) setRequested(url);
    }, HEAT_CHECK_MS);
    return () => clearInterval(timer);
  }, [url, requested]);

  useEffect(() => {
    if (!url || !onLight || requested !== url) return;
    let cancelled = false;
    let checking = false;
    const timer = setInterval(async () => {
      if (checking || !session.current.sample(isPlaying.current())) return;
      checking = true;
      const visit = session.current;
      const weak = await needsLight();
      const fits = !weak && !cancelled && await carriesFullPicture(url);
      if (!cancelled && fits && isPlaying.current()) {
        visit.upgraded();
        slowStartAt = -Infinity;
        setRequested(null);
      } else if (!weak && !fits && !cancelled) visit.tooSlow();
      checking = false;
    }, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [url, onLight, requested]);

  return {
    wanted: !!url && requested === url,
    stall: () => {
      if (!url || !session.current.stall() || onLight) return;
      // Coming back to this live, or opening the next, starts on the light copy.
      slowStartAt = Date.now();
      setRequested(url);
    },
  };
}

/** How long a light copy that broke, or never came up, is left alone before the next try. */
const TRY_AGAIN_MS = [8_000, 15_000, 30_000, 60_000];

/**
 * One hiccup on the light copy used to end it for the visit, so a weak line
 * sat on the full stream and froze over and over. It now gets another try,
 * further apart each time it breaks, for as long as this live wants it.
 */
export function useLightRetry(url: string | null | undefined) {
  const [attempt, setAttempt] = useState(0);
  const state = useRef({ blocked: false, fails: 0, since: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  const [actions] = useState(() => ({
    blocked: () => state.current.blocked,
    started: () => { state.current.since = Date.now(); },
    failed: () => {
      const s = state.current;
      if (s.blocked) return;
      if (s.since && Date.now() - s.since > 60_000) s.fails = 0;
      s.since = 0;
      s.blocked = true;
      s.timer = setTimeout(() => {
        s.blocked = false;
        setAttempt((n) => n + 1);
      }, TRY_AGAIN_MS[Math.min(s.fails, TRY_AGAIN_MS.length - 1)]);
      s.fails += 1;
    },
    reset: () => {
      clearTimeout(state.current.timer);
      state.current = { blocked: false, fails: 0, since: 0, timer: undefined };
    },
  }));
  useEffect(() => actions.reset, [url, actions]);
  return { ...actions, attempt };
}
