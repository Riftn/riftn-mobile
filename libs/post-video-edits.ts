/**
 * Post video edits: mirror, quarter turns, a crop, and the photo studio's look +
 * adjust dials. The app previews them; the server bakes them into the video
 * (user_mint `videoEdits`). Same as dehubweb `features/post/lib/video-edits.ts`.
 */
import { DEFAULT_ADJUST, studioColorMatrix, type StudioAdjust } from "./imageFilters";
import { cropPayload, type CropRatioId, type VideoCropRect } from "./video-crop";
import type { VideoPiece } from "./video-pieces";
import { cleanVideoTexts, type VideoTextItem } from "./video-text";
import { spanText } from "./short-span";

export interface PostVideoEdits {
  mirror?: boolean;
  rotate?: 0 | 90 | 180 | 270;
  look?: string;
  /** Look strength, 0..100. */
  strength?: number;
  adjust?: StudioAdjust;
  /** The part of the turned, mirrored frame to keep. */
  crop?: VideoCropRect;
  /** The shape picked for the crop box. */
  cropRatio?: CropRatioId;
  /** Playback speed baked into the posted file (1 = as filmed). */
  speed?: number;
  /** Split / Delete: where it was split, a time inside each piece taken out, and what is left. */
  splits?: number[];
  dropped?: number[];
  keep?: VideoPiece[];
  /** Words over the whole video, the finished frame's shape, and their baked PNG. */
  texts?: VideoTextItem[];
  textAspect?: number;
  overlayUri?: string;
}

/** The speeds the video editor offers. Same list as the backend (job/video-edits). */
export const VIDEO_SPEEDS = [0.5, 0.75, 1, 1.5, 2] as const;

export interface VideoEditsPayload {
  mirror?: boolean;
  rotate?: 90 | 180 | 270;
  matrix?: number[];
  vignette?: number;
  crop?: VideoCropRect;
  speed?: number;
  /** Source seconds to keep, in order; the gaps are cut out. */
  keep?: VideoPiece[];
}

export function videoEditsMatrix(e?: PostVideoEdits | null): number[] | null {
  if (!e) return null;
  return studioColorMatrix(e.look, e.strength ?? 100, e.adjust ?? DEFAULT_ADJUST);
}

/** What user_mint takes, or null when nothing changes the picture. */
export function videoEditsPayload(e?: PostVideoEdits | null): VideoEditsPayload | null {
  if (!e) return null;
  const out: VideoEditsPayload = {};
  if (e.mirror) out.mirror = true;
  if (e.rotate) out.rotate = e.rotate;
  const matrix = videoEditsMatrix(e);
  if (matrix) out.matrix = matrix.map((v) => Math.round(v * 10000) / 10000);
  const vignette = e.adjust?.vignette ?? 0;
  if (vignette > 0) out.vignette = vignette;
  const crop = cropPayload(e.crop);
  if (crop) out.crop = crop;
  if (e.speed && e.speed !== 1 && (VIDEO_SPEEDS as readonly number[]).includes(e.speed)) out.speed = e.speed;
  if (e.keep && e.keep.length >= 2) out.keep = e.keep;
  return Object.keys(out).length ? out : null;
}

/** Anything to keep on the post: picture edits, pieces or words. */
export function hasVideoEdits(e?: PostVideoEdits | null): boolean {
  return videoEditsPayload(e) != null || !!e?.splits?.length || !!cleanVideoTexts(e?.texts);
}

/** Self-destructing posts: how long the post stays up. Same list as the backend. */
export const POST_DESTRUCT_CHOICES = [3600, 43200, 86400, 604800, 2592000] as const;

export function postDestructLabel(s: number): string {
  switch (s) {
    case 3600: return "1 hour";
    case 43200: return "12 hours";
    case 86400: return "1 day";
    case 604800: return "7 days";
    case 2592000: return "30 days";
    default: return `${Math.round(s / 3600)} hours`;
  }
}

export function postDestructShort(s: number): string {
  return s % 86400 === 0 ? spanText({ day: s / 86400 }) : spanText({ hour: Math.round(s / 3600) });
}
