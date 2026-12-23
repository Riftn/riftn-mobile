/**
 * The tips this phone sent, by the key each was paid with, and the gifts it
 * plays for them away from the live's own player.
 *
 * The room hears a tip the moment it is paid, which can be before the sender's
 * own request has answered. The receipt ends with the key (a tip paid on
 * chain is noted by its transaction), so the room's copy is told apart from a tip the same person sent on another device, which has
 * played nothing here yet and must.
 */
const keys: string[] = [];
const MAX_KEYS = 64;

export function noteSentGift(key: string): void {
  const k = key.toLowerCase();
  if (keys.includes(k)) return;
  keys.push(k);
  if (keys.length > MAX_KEYS) keys.shift();
}

export function sentFromHere(receipt: string | undefined): boolean {
  const r = receipt?.toLowerCase();
  return !!r && keys.some((k) => r === k || r.endsWith(`:${k}`));
}

export type SentGift = { amount: number; message?: string };
const stages: ((gift: SentGift) => void)[] = [];

/**
 * Plays a paid gift over the whole screen, for a tip sent from the feed or
 * Stories. The stage opened last is the one in front, so it alone plays.
 */
export function playSentGift(gift: SentGift): void {
  stages[stages.length - 1]?.(gift);
}

export function onSentGift(play: (gift: SentGift) => void): () => void {
  stages.push(play);
  return () => {
    const at = stages.indexOf(play);
    if (at >= 0) stages.splice(at, 1);
  };
}

const warmers: (() => void)[] = [];

/**
 * A gift is about to be sent from the feed or Stories: its tip sheet is open.
 * The stage in front gets itself ready, so the gift plays the moment it is paid.
 */
export function sentGiftComing(): void {
  warmers[warmers.length - 1]?.();
}

export function onSentGiftComing(warm: () => void): () => void {
  warmers.push(warm);
  return () => {
    const at = warmers.indexOf(warm);
    if (at >= 0) warmers.splice(at, 1);
  };
}
