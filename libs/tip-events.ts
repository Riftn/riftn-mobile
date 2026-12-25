/**
 * Post-tip broadcast. The tip sheet knows a tip landed; the action bar that
 * opened it does not. One tiny pub/sub keeps the two independent.
 */
/** `amount` is in tokens, and missing for a tip paid in another unit. */
type Listener = (tokenId: string, amount?: number) => void;
const listeners = new Set<Listener>();

/**
 * `amount` (in tokens) moves the post's tip figure straight away. Leave it
 * out for a tip paid in another unit (SOL, USDC): that one only lights the gem.
 */
export function emitPostTipped(tokenId: string | number, amount?: number): void {
  const id = String(tokenId);
  if (amount && amount > 0 && !id.startsWith("comment:")) {
    const entry = sentTips.get(id) ?? { added: 0, base: null };
    entry.added += amount;
    sentTips.set(id, entry);
  }
  listeners.forEach((fn) => fn(id, amount));
}

/**
 * Tips this phone sent this session, per post. `base` is the post's own total
 * as the card knew it when the first of them went out.
 */
export type SentTips = { added: number; base: number | null };
const sentTips = new Map<string, SentTips>();

/**
 * The figure to show: the feed's total plus what was just sent, until a fresh
 * feed total already holds it (so a refetch never counts a tip twice).
 */
export function tipTotalWithSent(base: number, sent?: SentTips | null): number {
  const total = Number(base) || 0;
  if (!sent || sent.added <= 0 || sent.base == null) return total;
  return Math.max(total, sent.base + sent.added);
}

/**
 * Called by a card on screen when one of its tips goes out, with the total it
 * was showing. The first card to answer sets the starting point.
 */
export function noteSentTipBase(tokenId: string | number, base: number): void {
  const entry = sentTips.get(String(tokenId));
  if (entry && entry.base == null) entry.base = Number(base) || 0;
}

export function getSentTips(tokenId: string | number | null | undefined): SentTips | undefined {
  return tokenId == null ? undefined : sentTips.get(String(tokenId));
}

export function subscribePostTipped(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Comment tips share the channel under a prefixed key, so they never light a post's gem. */
export const commentTipKey = (commentId: string | number) => `comment:${commentId}`;

/** A tip went out with a message: the post's tip wall should fetch it and land it. */
const messageListeners = new Set<Listener>();

export function emitTipMessageSent(tokenId: string | number): void {
  const id = String(tokenId);
  messageListeners.forEach((fn) => fn(id));
}

export function subscribeTipMessageSent(fn: Listener): () => void {
  messageListeners.add(fn);
  return () => { messageListeners.delete(fn); };
}
