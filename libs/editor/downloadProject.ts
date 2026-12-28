import type { ProjectSnapshot } from "./types";

export interface VideoDownloadRequest { url: string; title?: string; username?: string | null; avatarUrl?: string }
export function downloadProject(mediaId: string, info: { duration?: number; width?: number; height?: number }, title = "video", contentDuration = info.duration): ProjectSnapshot {
  const { width = 0, height = 0, duration = 0 } = info;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(contentDuration) || !contentDuration || contentDuration <= 0 || contentDuration > duration
    || !Number.isFinite(width) || !Number.isFinite(height) || width < 2 || height < 2) throw new Error("This video can't be read");
  // A video track has a single frame size. Fit smaller sources into Full HD,
  // preserving larger originals and the tiny metadata probe used on mobile.
  const short = Math.min(width, height);
  const scale = short <= 2 ? 1 : Math.max(1, Math.min(1080 / short, 1920 / Math.max(width, height)));
  const even = (value: number) => Math.max(2, 2 * Math.round(value * scale / 2));
  return {
    id: "download-" + mediaId, title, updatedAt: Date.now(),
    settings: { width: even(width), height: even(height), fps: 30, background: "#000000", aspectPreset: "custom" },
    tracks: [{ id: "download-video", name: "Video", kind: "video", muted: false, hidden: false }],
    clips: [{ id: "download-clip", trackId: "download-video", kind: "video", mediaId, start: 0, trimIn: 0, duration: contentDuration, sourceDuration: duration, speed: 1, fit: "contain" }],
  };
}
