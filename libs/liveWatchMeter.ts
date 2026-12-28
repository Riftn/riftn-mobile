/**
 * How much of a live a viewer watched, and how much of it was frozen
 * ==================================================================
 * The first picture is only half of how a live feels: a stream that starts
 * in a second and then stops to buffer every minute is still a bad one. One
 * meter per live player adds up the time the picture was moving and the time
 * it sat buffering, and `live_watch` reports both when the player is let go
 * or the app leaves the screen. Stall time over watch time is the rebuffer
 * ratio the industry quotes.
 *
 * Paused and in the background are neither: the meter sits idle through them.
 */

import { AppState, Platform } from "react-native";
import type { VideoPlayer } from "expo-video";
import { track } from "./analytics";

export interface WatchTotals {
  watch_ms: number;
  stall_ms: number;
  stalls: number;
}

/** A visit shorter than this says nothing about how the stream held up. */
export const MIN_WATCH_MS = 10_000;
/** A freeze longer than this is a broadcast that stopped, not buffering. */
export const MAX_STALL_MS = 30_000;
/**
 * The player says "not playing" and "loading" as two events, in either
 * order. A loading this soon after a stop is the same stall.
 */
export const STALL_JOIN_MS = 1_000;

type State = "idle" | "playing" | "stalled";

export function liveWatchMeter() {
  let state: State = "idle";
  let since = 0;
  let stoppedAt = -Infinity;
  let played = false;
  let watch = 0;
  let stall = 0;
  let stalls = 0;

  const close = (now: number) => {
    const span = Math.max(0, now - since);
    if (state === "playing") watch += span;
    else if (state === "stalled") stall += Math.min(span, MAX_STALL_MS);
    since = now;
  };
  const toStalled = (now: number) => {
    close(now);
    state = "stalled";
    stalls += 1;
  };

  return {
    /** The picture is moving. */
    playing(now: number) {
      close(now);
      state = "playing";
      played = true;
    },
    /** The picture stopped: to buffer, or because the viewer paused it. */
    stopped(now: number, buffering: boolean) {
      if (state !== "playing") return;
      if (buffering) {
        toStalled(now);
        return;
      }
      close(now);
      state = "idle";
      stoppedAt = now;
    },
    /** The player went to loading. Only a stall once the picture has moved. */
    buffering(now: number) {
      if (state === "playing") toStalled(now);
      else if (state === "idle" && played && now - stoppedAt <= STALL_JOIN_MS) toStalled(now);
    },
    /** Paused or off screen: neither watching nor stalling. */
    idle(now: number) {
      close(now);
      state = "idle";
      stoppedAt = -Infinity;
    },
    /** The totals so far, or null when the visit was too short to report. */
    totals(now: number): WatchTotals | null {
      close(now);
      if (watch + stall < MIN_WATCH_MS) return null;
      return { watch_ms: Math.round(watch), stall_ms: Math.round(stall), stalls };
    },
  };
}

const isLightCopy = (url: string) => /\/[^/]+-lo\/[^/]+\.m3u8/.test(url);

/**
 * Meters one live player until the returned function is called. The app going
 * to the background sends what was watched so far, since a phone often never
 * brings the app back.
 */
export function measureLiveWatch(player: VideoPlayer, url: string): () => void {
  let meter = liveWatchMeter();
  const report = () => {
    const totals = meter.totals(Date.now());
    meter = liveWatchMeter();
    if (!totals) return;
    track("live_watch", {
      ...totals,
      transport: "hls",
      platform: Platform.OS,
      ...(isLightCopy(url) ? { light: true } : {}),
    });
  };
  const loading = () => {
    try { return player.status === "loading"; } catch { return false; }
  };
  const subs = [
    player.addListener("playingChange", (event) => {
      if (event?.isPlaying) meter.playing(Date.now());
      else meter.stopped(Date.now(), loading());
    }),
    player.addListener("statusChange", (event) => {
      if (event?.status === "loading") meter.buffering(Date.now());
    }),
  ];
  // Optional: the player must work wherever the app's state cannot be read.
  const app = AppState?.addEventListener?.("change", (next) => {
    if (next === "active") return;
    meter.idle(Date.now());
    report();
  });
  return () => {
    subs.forEach((sub) => sub?.remove?.());
    app?.remove?.();
    report();
  };
}
