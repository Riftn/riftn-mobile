/**
 * Live clips: a viewer's "Clip this moment" on a live stream.
 *
 * The same flow as web (dehubweb src/lib/api/live-clips.ts). The live-clips
 * function grabs the last minute of the stream, the worker cuts the picked
 * stretch into a vertical MP4, and the finished file is posted as a Short from
 * the clipper's account, then reported back so dehub.io/clip/<n> links to it.
 */
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "./supabase";
import { getAuthToken } from "../libs/auth.utils";
import { isNetworkFailure } from "../libs/friendly-error";
import { minNft } from "./nft.service";

export type LiveClipStatus = "capturing" | "draft" | "rendering" | "ready" | "posted" | "dismissed" | "failed";

export interface LiveClip {
  id: string;
  shortId: number;
  kind: "viewer" | "highlight";
  status: LiveClipStatus;
  streamTokenId: number;
  streamTitle: string;
  streamerAddress: string;
  streamerUsername: string | null;
  clipperAddress: string | null;
  clipperUsername: string | null;
  sourceKind: "live" | "replay";
  sourceUrl: string | null;
  windowStart: number;
  windowEnd: number;
  start: number | null;
  end: number | null;
  title: string;
  error: string | null;
  videoUrl: string | null;
  posterUrl: string | null;
  durationSeconds: number | null;
  postTokenId: number | null;
}

export const CLIP_MIN_S = 3;
export const CLIP_MAX_S = 60;
export const CLIP_LENGTH_SLACK = 1e-6;

/** No single request may hang the sheet: one that has not answered by now counts as dropped. */
export const CLIP_REQUEST_TIMEOUT_MS = 20_000;
/**
 * How long the sheet waits on the grab and on the cut before it offers Retry.
 * On a busy server a full minute has taken almost five to cut, and the clip
 * still arrives after that: giving up sooner called a finished clip failed.
 */
export const CLIP_WAIT_MS: Partial<Record<LiveClipStatus, number>> = { capturing: 45_000, rendering: 600_000 };

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Clip request timed out")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

async function call<T>(body: Record<string, unknown>, signedIn: boolean): Promise<T> {
  const headers: Record<string, string> = {};
  if (signedIn) {
    const token = await getAuthToken();
    if (!token) throw new Error("Sign in to clip this stream.");
    headers["x-dehub-token"] = token;
  }
  const { data, error } = await withTimeout(supabase.functions.invoke("live-clips", { body, headers }), CLIP_REQUEST_TIMEOUT_MS);
  if (data?.error) throw new Error(String(data.error));
  if (error) {
    // A non-2xx answer carries the reason in its body.
    const context = (error as { context?: Response }).context;
    const reason = context && typeof context.json === "function" ? await context.json().catch(() => null) : null;
    throw new Error(reason?.error || error.message || "Clip request failed");
  }
  return data as T;
}

/** Where the viewer is: seconds into a replay, or seconds behind a live they have rewound. */
export interface ClipMoment { at?: number; behind?: number }

/** Start a clip: grabs the minute of a live the viewer just saw, or opens the replay around `at`. */
export async function captureLiveClip(tokenId: string | number, moment: ClipMoment = {}): Promise<LiveClip> {
  return (await call<{ clip: LiveClip }>({ action: "capture", tokenId: String(tokenId), ...moment }, true)).clip;
}

export async function getLiveClip(id: string): Promise<LiveClip> {
  return (await call<{ clip: LiveClip }>({ action: "get", id }, false)).clip;
}

/** A dropped connection (phone network hiccup), not an answer from the server. */
function isNetworkError(e: unknown): boolean {
  const msg = String((e as Error)?.message || e);
  return isNetworkFailure(e) || /failed to send a request|network request failed|network error|timed? ?out|aborted/i.test(msg);
}

export async function renderLiveClip(id: string, start: number, end: number, title: string): Promise<LiveClip> {
  try {
    return (await call<{ clip: LiveClip }>({ action: "render", id, start, end, title }, true)).clip;
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    // The request may have reached the server before the line dropped: if the
    // clip is already cutting (or cut), carry on from there; otherwise ask once more.
    await new Promise((r) => setTimeout(r, 1500));
    const clip = await getLiveClip(id).catch(() => null);
    if (clip && clip.status !== "draft") return clip;
    return (await call<{ clip: LiveClip }>({ action: "render", id, start, end, title }, true)).clip;
  }
}

/**
 * Retry on a cut that ran out of time. One the server gave up on (its worker
 * restarted, say) starts again; one still running says so and is waited for.
 */
export async function resumeLiveClip(id: string, start: number, end: number, title: string): Promise<LiveClip> {
  try {
    return await renderLiveClip(id, start, end, title);
  } catch (e) {
    const clip = await getLiveClip(id).catch(() => null);
    if (!clip || clip.status === "draft") throw e;
    return clip;
  }
}

/** Poll a clip until it leaves `waiting`, or give up after `timeoutMs`. */
export async function waitForClip(
  id: string,
  waiting: LiveClipStatus,
  { timeoutMs = 180_000, everyMs = 2_000, isCancelled }: { timeoutMs?: number; everyMs?: number; isCancelled?: () => boolean } = {},
): Promise<LiveClip | null> {
  const until = Date.now() + timeoutMs;
  let misses = 0;
  for (;;) {
    if (isCancelled?.()) return null;
    let clip: LiveClip;
    try {
      clip = await getLiveClip(id);
      misses = 0;
    } catch (e) {
      // One dropped check on a phone network shouldn't end the clip: the
      // server keeps cutting, so keep asking a few more times.
      if (!isNetworkError(e) || ++misses > 6 || Date.now() > until) throw e;
      await new Promise((r) => setTimeout(r, everyMs * misses));
      continue;
    }
    if (clip.status !== waiting) return clip;
    if (Date.now() > until) throw new Error("This is taking longer than usual. Try again in a minute.");
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

export function liveClipLink(clip: Pick<LiveClip, "shortId">): string {
  return `https://riftn.com/app/clip/${clip.shortId}`;
}

/** The Short's caption: who it came from, then the clip page. Same words as web. */
export function liveClipCaption(clip: LiveClip): string {
  const streamer = clip.streamerUsername ? `@${clip.streamerUsername}` : "this stream";
  const credit = clip.kind === "viewer" && clip.clipperUsername && clip.clipperAddress !== clip.streamerAddress
    ? `Clipped from ${streamer}'s live by @${clip.clipperUsername}`
    : `Clipped from ${streamer}'s live`;
  return `${credit}\n${liveClipLink(clip)}`;
}

/** Keep [start, end] inside the window and 3-60 s long, moving the side that was not dragged. */
export function clampRange(start: number, end: number, lo: number, hi: number, moved: "start" | "end"): [number, number] {
  let s = Math.max(lo, Math.min(start, hi));
  let e = Math.max(lo, Math.min(end, hi));
  if (moved === "start") {
    if (e - s < CLIP_MIN_S) e = Math.min(hi, s + CLIP_MIN_S);
    if (e - s > CLIP_MAX_S) e = s + CLIP_MAX_S;
    if (e - s < CLIP_MIN_S) s = Math.max(lo, e - CLIP_MIN_S);
  } else {
    if (e - s < CLIP_MIN_S) s = Math.max(lo, e - CLIP_MIN_S);
    if (e - s > CLIP_MAX_S) s = e - CLIP_MAX_S;
    if (e - s < CLIP_MIN_S) e = Math.min(hi, s + CLIP_MIN_S);
  }
  const roundedStart = Math.max(lo, Math.round(s * 10) / 10);
  const roundedEnd = Math.min(hi, Math.round(e * 10) / 10);
  const length = roundedEnd - roundedStart;
  if (length < CLIP_MIN_S - CLIP_LENGTH_SLACK || length > CLIP_MAX_S + CLIP_LENGTH_SLACK) return [s, e];
  return [roundedStart, roundedEnd];
}

async function download(url: string, name: string): Promise<string> {
  const target = `${FileSystem.cacheDirectory}${name}`;
  const res = await FileSystem.downloadAsync(url, target);
  if (res.status < 200 || res.status >= 300) throw new Error("Could not load the clip");
  return res.uri;
}

/**
 * Post the rendered clip as a Short from `wallet`, then tell the function
 * which post it became. Safe to repeat: the clip id is the idempotency key, so
 * a retry returns the post already made.
 */
export async function postLiveClip(clip: LiveClip, wallet: string, chainId = 8453): Promise<LiveClip> {
  if (clip.status === "posted") return clip;
  if (!clip.videoUrl) throw new Error("The clip is not ready yet");
  const [video, poster] = await Promise.all([
    download(clip.videoUrl, `clip-${clip.shortId}.mp4`),
    clip.posterUrl ? download(clip.posterUrl, `clip-${clip.shortId}.jpg`) : Promise.resolve(null),
  ]);
  const fd = new FormData();
  fd.append("idempotencyKey", `live-clip-${clip.id}`);
  fd.append("name", (clip.title || clip.streamTitle || "Live clip").slice(0, 100));
  fd.append("description", liveClipCaption(clip));
  fd.append("postType", "video");
  fd.append("chainId", String(chainId));
  fd.append("category", JSON.stringify(["General"]));
  fd.append("minter", wallet);
  fd.append("mintOptOut", "true");
  // @ts-ignore RN FormData file shape
  fd.append("files", { uri: video, name: `clip-${clip.shortId}.mp4`, type: "video/mp4" } as any);
  // @ts-ignore RN FormData file shape
  if (poster) fd.append("files", { uri: poster, name: "thumbnail.jpg", type: "image/jpeg" } as any);
  const res = await minNft(fd);
  if (!res?.createdTokenId) throw new Error(res?.msg || "The Short was not created");
  return (await call<{ clip: LiveClip }>({ action: "posted", id: clip.id, postTokenId: String(res.createdTokenId) }, true)).clip;
}
