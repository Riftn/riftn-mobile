/**
 * The tips this phone sent, by the key each was paid with, and where the gifts
 * it plays for them go away from the live's own player.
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

export type SentGift = { amount: number; selectedTier?: string; message?: string };
const stages: ((gift: SentGift) => void)[] = [];

/** A live's video in the feed that plays gifts on its picture. */
export type LiveVideoStage = {
  play: (gift: SentGift) => void;
  /** A gift is about to be sent to it: bring its layer up. */
  warm: () => void;
  /** Whether the video is on screen now. */
  shown: () => boolean;
};

const videos = new Map<string, LiveVideoStage[]>();

/** A live's video joins as the place gifts paid to its creator play. Returns the leave. */
export function openLiveVideoStage(creator: string | undefined, video: LiveVideoStage): () => void {
  const key = creator?.toLowerCase();
  if (!key) return () => undefined;
  videos.set(key, [...(videos.get(key) ?? []), video]);
  return () => {
    const left = (videos.get(key) ?? []).filter((v) => v !== video);
    if (left.length) videos.set(key, left);
    else videos.delete(key);
  };
}

/** The creator's live video on screen; the one opened last when there are two. */
function liveVideoFor(creator: string | undefined): LiveVideoStage | undefined {
  const open = videos.get(creator?.toLowerCase() ?? "") ?? [];
  for (let i = open.length - 1; i >= 0; i--) if (open[i].shown()) return open[i];
  return undefined;
}

/**
 * Plays a gift its sender just paid for. On the creator's live video when it
 * is on screen (the card in the feed the tip was sent from), so the sender
 * sees it where everyone else does. Over the whole screen only when no video
 * of that live is in view (Stories): there the stage opened last is the one
 * in front, so it alone plays.
 */
export function playSentGift(gift: SentGift, creator?: string): void {
  const video = liveVideoFor(creator);
  if (video) return video.play(gift);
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
 * The place it will play gets itself ready, so the gift plays the moment it is paid.
 */
export function sentGiftComing(creator?: string): void {
  const video = liveVideoFor(creator);
  if (video) return video.warm();
  warmers[warmers.length - 1]?.();
}

export function onSentGiftComing(warm: () => void): () => void {
  warmers.push(warm);
  return () => {
    const at = warmers.indexOf(warm);
    if (at >= 0) warmers.splice(at, 1);
  };
}
