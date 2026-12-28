/**
 * Text on a post video. The editor shows the words over the preview; when the
 * post goes, they are painted on a see-through PNG the size of the finished
 * frame and the server lays it over the whole video (user_mint
 * `videoOverlay`). Positions and sizes are fractions of the finished (turned +
 * cropped) frame, so the preview and the bake agree. Same model as dehubweb
 * `features/post/lib/video-text.ts`.
 */
import { Platform } from "react-native";

export type VideoTextStyle = "clean" | "bold" | "serif" | "mono";

export interface VideoTextItem {
  id: string;
  text: string;
  /** Centre of the words, 0..1 across and down the frame. */
  x: number;
  y: number;
  /** Letter height as a fraction of the frame's width. */
  size: number;
  color: string;
  style: VideoTextStyle;
  /** A soft box behind the words. */
  box?: boolean;
}

export const VIDEO_TEXT_STYLES: VideoTextStyle[] = ["clean", "bold", "serif", "mono"];
export const VIDEO_TEXT_COLORS = ["#FFFFFF", "#111114", "#FFD60A", "#FF453A", "#FF9F0A", "#30D158", "#64D2FF", "#BF5AF2"];
export const VIDEO_TEXT_MIN = 0.03;
export const VIDEO_TEXT_MAX = 0.22;
export const VIDEO_TEXT_DEFAULT = 0.075;
export const MAX_VIDEO_TEXTS = 8;
const MAX_CHARS = 140;

export const LINE_HEIGHT = 1.2;
/** Box padding, in ems. */
export const BOX_PAD_X = 0.35;
export const BOX_PAD_Y = 0.15;
export const BOX_RADIUS = 0.25;

/** The font each style uses, the same in the preview and the bake. */
export function videoTextFont(style: VideoTextStyle): { family: string | undefined; weight: "600" | "700" | "800"; italic?: boolean } {
  switch (style) {
    case "bold": return { family: Platform.select({ ios: "System", default: "sans-serif" }), weight: "800" };
    case "serif": return { family: Platform.select({ ios: "Georgia", default: "serif" }), weight: "700", italic: true };
    case "mono": return { family: Platform.select({ ios: "Menlo", default: "monospace" }), weight: "600" };
    default: return { family: Platform.select({ ios: "System", default: "sans-serif" }), weight: "600" };
  }
}

/** The text colour that reads on a box filled with `color`. */
export function boxInk(color: string): string {
  const hex = color.replace("#", "");
  const n = parseInt(hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111114" : "#FFFFFF";
}

export function clampTextSize(s: number): number {
  return Math.min(VIDEO_TEXT_MAX, Math.max(VIDEO_TEXT_MIN, s));
}

export function newVideoText(existing: VideoTextItem[]): VideoTextItem | null {
  if (existing.length >= MAX_VIDEO_TEXTS) return null;
  const n = existing.length;
  return {
    id: `t${Date.now().toString(36)}${n}`,
    text: "",
    x: 0.5,
    y: Math.min(0.8, 0.45 + n * 0.08),
    size: VIDEO_TEXT_DEFAULT,
    color: "#FFFFFF",
    style: "bold",
  };
}

/** Only the texts with words in them, tidied for saving. */
export function cleanVideoTexts(texts?: VideoTextItem[] | null): VideoTextItem[] | undefined {
  const out = (texts ?? [])
    .map((t) => ({ ...t, text: t.text.slice(0, MAX_CHARS).replace(/\s+$/g, "") }))
    .filter((t) => t.text.trim().length > 0)
    .slice(0, MAX_VIDEO_TEXTS);
  return out.length ? out : undefined;
}

/** The finished frame's width / height: the video's own size, turned, then the crop's share of it. */
export function finishedAspect(videoW: number, videoH: number, rotate?: number, crop?: { w: number; h: number } | null): number {
  const side = rotate === 90 || rotate === 270;
  const w = (side ? videoH : videoW) * (crop?.w ?? 1);
  const h = (side ? videoW : videoH) * (crop?.h ?? 1);
  return w > 0 && h > 0 ? w / h : 9 / 16;
}

/** Picture size for the text layer: long side 1920, same shape as the frame. */
export function overlaySize(aspect: number): { w: number; h: number } {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 9 / 16;
  return a >= 1 ? { w: 1920, h: Math.max(2, Math.round(1920 / a)) } : { w: Math.max(2, Math.round(1920 * a)), h: 1920 };
}
