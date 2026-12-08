/**
 * How long a viewer waited for a live's first picture
 * ===================================================
 * From the live viewer opening to the first frame on screen, reported once
 * per opened room with the transport that got there. It is the number that
 * says whether lives start quickly on real phones and real networks, which a
 * test bench near the server cannot.
 */

import { Platform } from "react-native";
import { track } from "./analytics";

/** Longer than this and the viewer left the app open on a dead stream. */
const MAX_MS = 120_000;

let opened: { at: number; handedOver: boolean } | null = null;

/** The live viewer was opened on a room. */
export function liveViewerOpened(): void {
  opened = { at: Date.now(), handedOver: false };
}

/** The room took over a player that was already showing this live in the feed. */
export function liveViewerHandedOver(): void {
  if (opened) opened.handedOver = true;
}

/** The viewer left before, or after, the picture arrived. */
export function liveViewerClosed(): void {
  opened = null;
}

/** The first frame of the open room is on screen. */
export function liveFirstPicture(transport: "webrtc" | "hls"): void {
  if (!opened) return;
  const { at, handedOver } = opened;
  opened = null;
  const ms = Date.now() - at;
  if (ms < 0 || ms > MAX_MS) return;
  track("live_start", { ms, transport, platform: Platform.OS, handed_over: handedOver });
}
