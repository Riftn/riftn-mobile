/** Subtitles over a live, as the server sends them (same rules as web's lib/live/live-captions). */
export const LIVE_CAPTIONS = {
  join: "stream.captions.join",
  leave: "stream.captions.leave",
  line: "stream.captions.line",
  over: "stream.captions.over",
} as const;

/** How long a finished line stays, and an unfinished one nobody adds to. */
export const FINAL_MS = 7000;
export const INTERIM_MS = 4000;
/** Further back than this the words are gone, so none are shown. */
export const LONGEST_DELAY_SEC = 90;

export interface LiveCaptionLine {
  id: string;
  text: string;
  final: boolean;
}

/** A line from the wire, or null when it is not one of this live in this language. */
export function readLiveCaption(raw: any, streamId: string, language: string): LiveCaptionLine | null {
  if (!raw || raw.streamId !== streamId || raw.language !== language || typeof raw.id !== "string") return null;
  const text = typeof raw.text === "string" ? raw.text.trim() : "";
  return text ? { id: raw.id, text: text.slice(0, 500), final: raw.final === true } : null;
}

/** What the server says about subtitles on one live, for this viewer. */
export interface LiveCaptionsOffer {
  /** Paid seconds left when it was asked. */
  leftSec: number;
  price: { tokens: number; minutes: number };
  /** Words are coming in. */
  on: boolean;
  /** Every place is taken right now. */
  busy: boolean;
}

/** The answer, or null for a live without subtitles or a server that cannot sell them yet. */
export function readOffer(answer: any): LiveCaptionsOffer | null {
  const tokens = Number(answer?.price?.tokens);
  const minutes = Number(answer?.price?.minutes);
  if (answer?.ok !== true || !(tokens > 0) || !(minutes > 0)) return null;
  return { leftSec: Math.max(0, Number(answer.leftSec) || 0), price: { tokens, minutes }, on: answer.on === true, busy: answer.busy === true };
}
