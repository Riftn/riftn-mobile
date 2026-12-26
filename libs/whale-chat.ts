/** Riftn Whales: every holder of 10M+ is added automatically (web migration 20261129210000_community_auto_add_holders.sql). */
export const WHALES_COMMUNITY_ID = "4b90ed80-e073-4a0b-9789-61200b1bdb32";

export type WhaleTab = "public" | "whales";

/** Swipe on the chat: left opens Whales, right goes back to Public Chat. Null = not a sideways flick. */
export function whaleSwipe(dx: number, dy: number): WhaleTab | null {
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx < 0 ? "whales" : "public";
}
