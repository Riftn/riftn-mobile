/** Subtitles over a live, as the server sends them (same rules as web's lib/live/live-captions). */
export const LIVE_CAPTIONS = {
  join: "stream.captions.join",
  leave: "stream.captions.leave",
  line: "stream.captions.line",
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
