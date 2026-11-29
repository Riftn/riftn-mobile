/**
 * Chat background maths, shared with the website (riftn-web
 * src/components/app/chat/ChatBackground.tsx). The photo covers the chat at
 * zoom 1; x/y move it in percent of the chat and never far enough to show an
 * edge.
 */
import type { ChatBackground } from "../services/dm/dm.api";

export const MAX_BACKGROUND_SCALE = 4;

/** How far the photo may move each way at this zoom, in percent of the chat. */
export function backgroundRoom(scale: number): number {
  return ((Math.max(1, scale) - 1) / (2 * Math.max(1, scale))) * 100;
}

export function clampBackground(bg: ChatBackground): ChatBackground {
  const scale = Math.min(MAX_BACKGROUND_SCALE, Math.max(1, bg.scale || 1));
  const room = backgroundRoom(scale);
  const clamp = (v: number) => Math.min(room, Math.max(-room, Number.isFinite(v) ? v : 0)) || 0;
  return { url: bg.url, scale, x: clamp(bg.x), y: clamp(bg.y) };
}
