import type { AppThemeName } from "../theme/colors";

/**
 * One avatar shape everywhere, at every size: a rounded square whose corner is
 * a fifth of its side (web uses the same 20% via `rounded-avatar`). Placeholders
 * and rings around a face take their corner from here too, so nothing changes
 * shape while a picture loads.
 */
export const AVATAR_CORNER = 0.2;

export function avatarRadius(size: number): number {
  return Math.round(size * AVATAR_CORNER);
}

// Scroller Light shares Scroller's layout but keeps the standard avatar corners.
export function profileAvatarRadius(choice: AppThemeName, size: number): number {
  return choice === "scroller" || choice === "scroller-light" || choice === "immersive" || choice === "immersive-light" ? size / 2 : avatarRadius(size);
}
