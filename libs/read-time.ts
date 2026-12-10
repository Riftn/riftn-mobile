/**
 * Read time for post stats
 * ========================
 * Text and photo posts have no player, so their "watch time" is the time spent
 * on the post screen and how far down the post the reader got. Sent to the same
 * /api/post-stats/watch-time endpoint as plays, with `kind: 'read'`: `seconds`
 * = time on the screen, `position` = furthest percent of the post seen.
 * Mirrors web's lib/read-time.
 *
 * A second only counts while the app is in front, the screen is focused and
 * the reader scrolled or touched in the last minute. Opens under two seconds
 * are never sent.
 */
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { sendWatchTime } from "../services/post-stats.service";

const REPORT_EVERY_MS = 15_000;
const IDLE_AFTER_MS = 60_000;
const MIN_SECONDS = 2;

function newSessionId(): string {
  const a = Math.random().toString(36).slice(2, 14);
  return (a + Date.now().toString(36)).slice(0, 24);
}

/** Percent (0-100) of a post `bodyEnd` tall (from the top of the list) seen at scroll `y`. */
export function seenPercent(y: number, viewport: number, bodyEnd: number): number {
  if (!(bodyEnd > 0) || !(viewport > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round(((y + viewport) / bodyEnd) * 100)));
}

export interface ReadSession {
  tokenId: number;
  sessionId: string;
  seconds: number;
  maxPct: number;
  sentSeconds: number;
  sentPct: number;
}

/** The report to send for a session now, or null when there's nothing new. */
export function readReport(s: ReadSession) {
  if (s.seconds < MIN_SECONDS) return null;
  if (s.seconds === s.sentSeconds && s.maxPct === s.sentPct) return null;
  return { tokenId: s.tokenId, sessionId: s.sessionId, seconds: s.seconds, position: s.maxPct, duration: 100, kind: "read" as const };
}

/**
 * Measure time on a text or photo post screen while `enabled`. `seen()` returns
 * the percent of the post on screen right now. Call the returned `active()`
 * from scroll and touch handlers.
 */
export function useReadTime(
  tokenId: string | number | null | undefined,
  enabled: boolean,
  seen: () => number,
): () => void {
  const lastActive = useRef(Date.now());
  const seenRef = useRef(seen);
  seenRef.current = seen;

  useEffect(() => {
    const id = Number(tokenId);
    if (!enabled || !Number.isFinite(id) || id <= 0) return;
    const s: ReadSession = { tokenId: id, sessionId: newSessionId(), seconds: 0, maxPct: 0, sentSeconds: 0, sentPct: 0 };
    let lastSent = Date.now();
    lastActive.current = Date.now();
    const measure = () => {
      const pct = seenRef.current();
      if (pct > s.maxPct) s.maxPct = pct;
    };
    const flush = () => {
      const body = readReport(s);
      if (!body) return;
      s.sentSeconds = s.seconds;
      s.sentPct = s.maxPct;
      lastSent = Date.now();
      sendWatchTime(body);
    };
    const tick = setInterval(() => {
      if (AppState.currentState !== "active") return;
      if (Date.now() - lastActive.current > IDLE_AFTER_MS) return;
      s.seconds += 1;
      measure();
      if (Date.now() - lastSent >= REPORT_EVERY_MS) flush();
    }, 1000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") lastActive.current = Date.now();
      else flush();
    });
    return () => {
      clearInterval(tick);
      sub.remove();
      flush();
    };
  }, [tokenId, enabled]);

  return useRef(() => { lastActive.current = Date.now(); }).current;
}
