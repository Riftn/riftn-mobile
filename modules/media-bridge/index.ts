/**
 * Native bits that shipped together in one store build: hardware volume key
 * presses ("volume up unmutes the video") and live screen share support.
 *
 * Optional throughout: a binary built before this module never reports a
 * press and says screen share is unavailable, so an over-the-air update stays
 * safe on older installs.
 */
import { Platform } from "react-native";

export type VolumeKeyDirection = "up" | "down";
type SharedPhoto = { kind: "photo"; id: string; uri: string; mimeType?: string } | { kind: "error" };
type SharedVideo = { kind: "video"; id: string; uri: string; fileName: string; mimeType?: string } | { kind: "error" };
type NativeSubscription = { remove: () => void };
type SharedItems = {
  id: string;
  text?: string;
  subject?: string;
  files?: { uri: string; name?: string; mimeType?: string; size?: number }[];
  /** Id of the chat tapped in the phone's share menu (see ShareTarget). */
  target?: string;
  error?: boolean;
};
/** A chat the phone may offer in its share menu. */
export type ShareTarget = { id: string; title: string; avatar?: string; group?: boolean; /** Opens the chat from the app icon (Android). */ url?: string };

type Bridge = {
  liveScreenShare?: boolean;
  liveBroadcastPublish?: boolean;
  liveBroadcastUpright?: boolean;
  showBroadcastPicker?: (microphone?: boolean) => Promise<boolean>;
  prepareLiveBroadcast?: (url: string) => string | null;
  callScreenShare?: boolean;
  prepareCallScreenShare?: () => boolean;
  clearCallScreenShare?: () => void;
  liveSoundModes?: boolean;
  setLiveSound?: (levels: Record<string, number>) => boolean;
  liveBroadcastStatus?: (id: string) => Record<string, unknown> | null;
  stopLiveBroadcast?: (id: string) => void;
  memoryFootprintMB?: () => number | null;
  isThermallyConstrained?: () => boolean;
  muteCameraVideo?: (uri: string) => Promise<string>;
  shrinkVideo?: (uri: string, shortSide: number) => Promise<string>;
  sharePicture?: (uri: string) => boolean;
  takeSharedPhoto?: () => SharedPhoto | null;
  takeSharedVideo?: () => SharedVideo | null;
  discardSharedVideo?: (id: string) => void;
  discardShared?: (id: string) => void;
  takeShared?: () => SharedItems | null;
  publishShareTargets?: (targets: ShareTarget[]) => void;
  shareTargetUsed?: (target: ShareTarget) => void;
  clearShareTargets?: () => void;
  addListener(event: "onVolumeKey", fn: (e: { direction?: string; hardwareKey?: boolean }) => void): NativeSubscription;
  addListener(event: "onSharedVideo" | "onSharedPhoto" | "onShared", fn: () => void): NativeSubscription;
};

let cached: Bridge | null | undefined;
function bridge(): Bridge | null {
  if (cached !== undefined) return cached;
  try {
    const { requireOptionalNativeModule } = require("expo-modules-core") as {
      requireOptionalNativeModule: (name: string) => Bridge | null;
    };
    cached = requireOptionalNativeModule("RiftnMediaBridge");
  } catch {
    cached = null;
  }
  return cached;
}

export function canMuteCameraVideo(): boolean {
  return typeof bridge()?.muteCameraVideo === "function";
}

/** Whether this Android build can hand a picture to the phone's share screen. */
export function canSharePicture(): boolean {
  return Platform.OS === "android" && typeof bridge()?.sharePicture === "function";
}

/** Opens Android's share screen with a PNG. Takes a content:// address; false when it did not open. */
export function sharePicture(uri: string): boolean {
  return bridge()?.sharePicture?.(uri) ?? false;
}

/** Never fall back to the recording when a silent export was requested. */
export async function muteCameraVideo(uri: string): Promise<string> {
  const copy = await bridge()?.muteCameraVideo?.(uri);
  if (!copy || copy === uri) throw new Error("Silent video export unavailable");
  return copy;
}

export function takeSharedPhoto(): SharedPhoto | null {
  return bridge()?.takeSharedPhoto?.() ?? null;
}

export function addSharedPhotoListener(listener: () => void): NativeSubscription | undefined {
  if (Platform.OS !== "android") return undefined;
  const native = bridge();
  if (typeof native?.takeSharedPhoto !== "function") return undefined;
  return native.addListener("onSharedPhoto", listener);
}

export function takeSharedVideo(): SharedVideo | null {
  return bridge()?.takeSharedVideo?.() ?? null;
}

/** The person closed the picker: the copies made for this share can go. */
export function discardShared(id: string): void {
  const native = bridge();
  try {
    native?.discardShared?.(id);
    native?.discardSharedVideo?.(id);
  } catch {}
}

export function addSharedVideoListener(listener: () => void): NativeSubscription | undefined {
  const native = bridge();
  if (typeof native?.takeSharedVideo !== "function") return undefined;
  return native.addListener("onSharedVideo", listener);
}

/**
 * Photos, videos, files, text and links from the phone's share menu. Builds
 * before 1.22.0 only have takeSharedPhoto (Android, one photo) and
 * takeSharedVideo (iPhone, a video opened from Files).
 */
export function takeShared(): SharedItems | null {
  try { return bridge()?.takeShared?.() ?? null; } catch { return null; }
}

export function addSharedListener(listener: () => void): NativeSubscription | undefined {
  const native = bridge();
  if (typeof native?.takeShared !== "function") return undefined;
  return native.addListener("onShared", listener);
}

/** True when this build can put your chats in the phone's share menu. */
export function shareTargetsSupported(): boolean {
  return typeof bridge()?.clearShareTargets === "function";
}

/** Android: the recent chats, most recent first. iPhone learns them from shareTargetUsed. */
export function publishShareTargets(targets: ShareTarget[]): void {
  try { bridge()?.publishShareTargets?.(targets); } catch {}
}

/** You wrote in this chat, so the phone can rank it higher. */
export function shareTargetUsed(target: ShareTarget): void {
  try { bridge()?.shareTargetUsed?.(target); } catch {}
}

/** Signed out or switched account: the phone must forget the old account's chats. */
export function clearShareTargets(): void {
  try { bridge()?.clearShareTargets?.(); } catch {}
}

export function addVolumeKeyListener(fn: (direction: VolumeKeyDirection, hardwareKey?: boolean) => void): () => void {
  const native = bridge();
  if (!native || typeof native.addListener !== "function") return () => {};
  try {
    const sub = native.addListener("onVolumeKey", (e) => {
      if (e?.direction === "up" || e?.direction === "down") fn(e.direction, e.hardwareKey === true);
    });
    return () => { try { sub.remove(); } catch {} };
  } catch {
    return () => {};
  }
}

/** True when this binary can share its screen into a live stream. */
export function gameScreenShareSupported(): boolean {
  return liveScreenShareSupported() && (Platform.OS === "android" ||
    (Platform.OS === "ios" && liveBroadcastPublishSupported()));
}

export function liveScreenShareSupported(): boolean {
  return bridge()?.liveScreenShare === true;
}

/**
 * iOS: opens the system "Start Broadcast" sheet on the app's extension.
 * `microphone` shows the sheet's Microphone switch (only when the extension
 * publishes the share itself and so carries the voice).
 */
export async function showBroadcastPicker(microphone = false): Promise<boolean> {
  try {
    const native = bridge();
    if (!native?.showBroadcastPicker) return false;
    return (await (microphone ? native.showBroadcastPicker(true) : native.showBroadcastPicker())) === true;
  } catch {
    return false;
  }
}

/**
 * iPhone builds whose broadcast extension publishes a live screen share
 * itself, straight to the stream's ingest, instead of handing frames to the
 * app (where iOS stops the video encoder as soon as the creator leaves Riftn).
 */
export function liveBroadcastPublishSupported(): boolean {
  const native = bridge();
  return native?.liveBroadcastPublish === true
    && typeof native.prepareLiveBroadcast === "function"
    && typeof native.liveBroadcastStatus === "function"
    && typeof native.stopLiveBroadcast === "function";
}

/**
 * iPhone 1.20.1's extension sends landscape frames upside down. Its shares get
 * a `flip=landscape` mark on the ingest URL and the server turns them upright.
 * Builds that fix it natively say so with `liveBroadcastUpright`.
 */
export function liveBroadcastIngestUrl(url: string): string {
  if (bridge()?.liveBroadcastUpright === true) return url;
  // Only the self-hosted ingest reads the mark; Livepeer's key has no query.
  return /-rtmp\?/.test(url) ? `${url}&flip=landscape` : url;
}

export type LiveBroadcastState = "connecting" | "live" | "ended" | "failed";

export interface LiveBroadcastStatus {
  state: LiveBroadcastState;
  /** "app" (we stopped it), "system" (Control Center / red bar), "refused:<code>", "network". */
  reason?: string;
  /** The mic is on in the share (its sound is arriving). */
  mic?: boolean;
  appAudio?: boolean;
  /** Loudest peak of each sound since the last look, 0 to 1. */
  micPeak?: number;
  appPeak?: number;
  bitrate?: number;
  frames?: number;
  /** Seconds since 1970 when the extension last wrote it. */
  at?: number;
}

/** Leaves the extension a ticket to publish to `url`; returns its id. */
export function prepareLiveBroadcast(url: string): string | null {
  try { return bridge()?.prepareLiveBroadcast?.(url) ?? null; } catch { return null; }
}

/** What the extension reports for this ticket, or null before it has claimed it. */
export function liveBroadcastStatus(id: string): LiveBroadcastStatus | null {
  try {
    const raw = bridge()?.liveBroadcastStatus?.(id);
    const state = raw?.state;
    if (state !== "connecting" && state !== "live" && state !== "ended" && state !== "failed") return null;
    return {
      state,
      reason: typeof raw?.reason === "string" ? raw.reason : undefined,
      mic: raw?.mic === true,
      appAudio: raw?.appAudio === true,
      micPeak: typeof raw?.micPeak === "number" ? raw.micPeak : undefined,
      appPeak: typeof raw?.appPeak === "number" ? raw.appPeak : undefined,
      bitrate: typeof raw?.bitrate === "number" ? raw.bitrate : undefined,
      frames: typeof raw?.frames === "number" ? raw.frames : undefined,
      at: typeof raw?.at === "number" ? raw.at : undefined,
    };
  } catch {
    return null;
  }
}

/** True when this build's screen share can mix its sound (Talking, Gaming, Music). */
export function liveSoundModesSupported(): boolean {
  return Platform.OS === "ios" && bridge()?.liveSoundModes === true && typeof bridge()?.setLiveSound === "function";
}

/** Levels for the screen share, kept for the next one too. No `appCeiling` means no limit. */
export function setLiveSound(levels: { app: number; mic: number; appCeiling?: number }): void {
  try { bridge()?.setLiveSound?.(levels); } catch {}
}

/** Asks the extension to end this share. */
export function stopLiveBroadcast(id: string): void {
  try { bridge()?.stopLiveBroadcast?.(id); } catch {}
}

/** Older binaries still use the normal limited preload window. */
export function isThermallyConstrained(): boolean {
  try { return bridge()?.isThermallyConstrained?.() ?? false; } catch { return false; }
}

/** The app's memory in MB, or null on a binary built before this was added. */
export function memoryFootprintMB(): number | null {
  try {
    const value = bridge()?.memoryFootprintMB?.();
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** True when this binary can shrink a video on the phone (Android store builds after 1.20.5). */
export function videoShrinkSupported(): boolean {
  return Platform.OS === "android" && typeof bridge()?.shrinkVideo === "function";
}

/** Shrink a video to H.264 with its short side at `shortSide` px. Rejects on failure. */
export async function shrinkVideo(uri: string, shortSide: number): Promise<string> {
  const native = bridge();
  if (!native?.shrinkVideo) throw new Error("Video shrink not in this build");
  return native.shrinkVideo(uri, shortSide);
}

/** True when this build can share the whole phone screen into a call. */
export function callScreenShareSupported(): boolean {
  return bridge()?.callScreenShare === true;
}

/** iPhone: marks the next system broadcast as this call's. Android asks by itself. */
export function prepareCallScreenShare(): boolean {
  if (Platform.OS !== "ios") return true;
  try { return bridge()?.prepareCallScreenShare?.() === true; } catch { return false; }
}

export function clearCallScreenShare(): void {
  if (Platform.OS !== "ios") return;
  try { bridge()?.clearCallScreenShare?.(); } catch {}
}
