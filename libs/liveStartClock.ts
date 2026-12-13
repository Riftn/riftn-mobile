/**
 * How long a viewer waited for a live's first picture
 * ===================================================
 * From the live viewer opening to the first frame on screen, reported once
 * per opened room with the transport that got there. It is the number that
 * says whether lives start quickly on real phones and real networks, which a
 * test bench near the server cannot.
 *
 * Three events, so the ones that never start are counted too:
 *   live_open   the viewer opened a room
 *   live_start  its first picture, with the wait
 *   live_quit   the viewer left before any picture, with how long they waited
 */

import { Platform } from "react-native";
import { track } from "./analytics";

/** Longer than this and the viewer left the app open on a dead stream. */
const MAX_MS = 120_000;
/** A room swiped past in under this was never really opened. */
const MIN_QUIT_MS = 1000;

let opened: { at: number; handedOver: boolean; fellBack?: string; keyframeSec?: number } | null = null;

/** The live viewer was opened on a room. */
export function liveViewerOpened(): void {
  liveViewerClosed();
  opened = { at: Date.now(), handedOver: false };
  track("live_open", { platform: Platform.OS });
}

/** The room took over a player that was already showing this live in the feed. */
export function liveViewerHandedOver(): void {
  if (opened) opened.handedOver = true;
}

/** WebRTC was given up on, or skipped, for this reason before HLS took over. */
export function liveViewerFellBack(reason: string, keyframeSec?: number | null): void {
  if (!opened) return;
  if (!opened.fellBack) opened.fellBack = reason;
  if (typeof keyframeSec === "number") opened.keyframeSec = keyframeSec;
}

/** The viewer left before, or after, the picture arrived. */
export function liveViewerClosed(): void {
  if (!opened) return;
  const { at, fellBack } = opened;
  opened = null;
  const ms = Date.now() - at;
  if (ms < MIN_QUIT_MS || ms > MAX_MS) return;
  track("live_quit", { ms, platform: Platform.OS, ...(fellBack ? { fell_back: fellBack } : {}) });
}

/** The first frame of the open room is on screen. */
export function liveFirstPicture(transport: "webrtc" | "hls"): void {
  if (!opened) return;
  const { at, handedOver, fellBack, keyframeSec } = opened;
  opened = null;
  const ms = Date.now() - at;
  if (ms < 0 || ms > MAX_MS) return;
  track("live_start", {
    ms,
    transport,
    platform: Platform.OS,
    handed_over: handedOver,
    ...(fellBack && transport === "hls" ? { fell_back: fellBack } : {}),
    ...(keyframeSec != null ? { keyframe_sec: keyframeSec } : {}),
  });
}
