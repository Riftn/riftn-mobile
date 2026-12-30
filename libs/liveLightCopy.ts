/**
 * The light copy of a live, for weak connections
 * ==============================================
 * A self-hosted live goes out at the broadcaster's own quality, one
 * rendition, often 1080p60 at about 10 Mbps. A phone on 4G cannot keep up
 * with that and stops to buffer every few seconds.
 *
 * The ingest can make `{playbackId}-lo`: the same broadcast at about 480p30
 * and 1 Mbps, with AAC audio so AVPlayer and ExoPlayer both take it. It is a
 * real encode on a shared box, so it only runs while a viewer asks for it
 * (POST /api/live/light, again every 20 seconds while in use) and at most a
 * couple at a time. The viewer keeps playing the full stream while it starts
 * and swaps over once its playlist answers.
 *
 * Auto requests a copy on a constrained connection, on a hot phone or after
 * two stalls.
 * Source and Data Saver override the automatic decision for this visit.
 */

import NetInfo from "@react-native-community/netinfo";
import { isLiteMode } from "../hooks/useDataSaver";

const API = "https://api.dehub.io/api/live/light";
const ASK_EVERY_MS = 20_000;
const READY_WAIT_MS = 30_000;
const READY_POLL_MS = 2_000;
export const STALL_WINDOW_MS = 3 * 60_000;
export const STALLS_TO_SWITCH = 2;

export type LightChoice = "auto" | "light" | "source";

/** The viewer's own pick for this app session. Not stored on purpose. */
let choice: LightChoice = "auto";
const choiceListeners = new Set<(c: LightChoice) => void>();

export function lightChoice(): LightChoice {
  return choice;
}

export function setLightChoice(next: LightChoice): void {
  if (next === choice) return;
  choice = next;
  choiceListeners.forEach((listener) => listener(next));
}

export function onLightChoice(listener: (c: LightChoice) => void): () => void {
  choiceListeners.add(listener);
  return () => {
    choiceListeners.delete(listener);
  };
}

export function isLightCopyUrl(url: string | null | undefined): boolean {
  return !!url && /\/[^/]+-lo\/[^/]+\.m3u8/.test(url);
}

/**
 * The light copy's playlist for a self-hosted HLS URL (the original or its
 * AAC copy), or null for anything else.
 */
export function lightCopyUrlFor(url: string | null | undefined): string | null {
  if (!url) return null;
  if (isLightCopyUrl(url)) return url;
  const match = /^(https:\/\/[^/]+)\/([^/]+)\/[^/]+\.m3u8/.exec(url);
  if (!match) return null;
  const segment = match[2];
  const id = segment.endsWith("-aac") ? segment.slice(0, -4) : segment;
  if (!/^(?:e-)?[0-9a-f]{16,48}$/.test(id)) return null;
  return `${match[1]}/${id}-lo/index.m3u8`;
}

function playbackIdOfLightUrl(url: string): string | null {
  return /\/([^/]+)-lo\/[^/]+\.m3u8/.exec(url)?.[1] ?? null;
}

/** Whether Data Saver is on or this phone has a very slow link. */
export async function onWeakConnection(): Promise<boolean> {
  if (isLiteMode()) return true;
  try {
    const state = await NetInfo.fetch();
    if (state.type === "wifi") {
      // Android reports the Wi-Fi receive rate in Mbps. This bounds the
      // download speed but cannot tell us how fast the internet connection is.
      const rx = state.details?.rxLinkSpeed;
      return state.isConnected && typeof rx === "number" && rx > 0 && rx < 3;
    }
    // Match useDataSaver. A 3g label alone cannot establish throughput.
    return state.type === "cellular" && state.details?.cellularGeneration === "2g";
  } catch {
    return false;
  }
}

/** Tell the server a viewer wants the light copy. Fire and forget. */
export function askForLightCopy(playbackId: string): void {
  fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ playbackId }),
  }).catch(() => undefined);
}

/**
 * Ask for the light copy and wait until its playlist answers. True once it
 * is ready; false when it did not come up in time (the box is at its limit,
 * or the broadcast ended) or the wait was cancelled.
 */
export async function waitForLightCopy(url: string, isCancelled: () => boolean): Promise<boolean> {
  const playbackId = playbackIdOfLightUrl(url);
  if (!playbackId) return false;
  askForLightCopy(playbackId);
  const deadline = Date.now() + READY_WAIT_MS;
  while (!isCancelled() && Date.now() < deadline) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const response = await fetch(url, { signal: controller.signal, headers: { "Cache-Control": "no-cache" } });
      if (response.ok && (await response.text()).includes("#EXTM3U")) return !isCancelled();
    } catch {
      /* Not up yet. */
    } finally {
      clearTimeout(timer);
    }
    await new Promise((resolve) => setTimeout(resolve, READY_POLL_MS));
  }
  return false;
}

/** Keep asking for the light copy while a player is on it. Returns the stop. */
export function keepLightCopy(url: string): () => void {
  const playbackId = playbackIdOfLightUrl(url);
  if (!playbackId) return () => undefined;
  askForLightCopy(playbackId);
  const timer = setInterval(() => askForLightCopy(playbackId), ASK_EVERY_MS);
  return () => clearInterval(timer);
}

/** Counts stalls and says when two came within three minutes. */
export function stallCounter(now: () => number = Date.now) {
  let stalls: number[] = [];
  return {
    note(): boolean {
      const t = now();
      stalls = stalls.filter((at) => t - at < STALL_WINDOW_MS);
      stalls.push(t);
      return stalls.length >= STALLS_TO_SWITCH;
    },
    reset() {
      stalls = [];
    },
  };
}
