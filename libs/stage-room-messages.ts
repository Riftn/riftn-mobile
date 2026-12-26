/**
 * What arrives on a room's open live channels: reactions, the radio label,
 * subtitles and spoken translations. Anyone who can hear a Stage can also send
 * on them, so a reader here takes the shape it knows and drops the rest. One
 * odd message must never reach the screen, where it would close the room, or
 * the whole app, for everybody in it. Same rules as the website
 * (src/lib/stage-room-messages.ts there).
 */
const words = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
const fields = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Heart leads: it is the base reaction everywhere else in the app. */
export const STAGE_REACTIONS = ["❤️", "🔥", "👏", "🎉", "🚀", "🥶", "👍", "👎", "💩"];
const KNOWN_REACTIONS = new Set(STAGE_REACTIONS);

/** Reactions drawn at once. Past this they cover each other, and a slow phone can't keep up. */
export const MAX_FLOATING_REACTIONS = 40;

export function readReaction(payload: unknown): { emoji: string; wallet: string } | null {
  const sent = fields(payload);
  if (typeof sent.emoji !== "string" || !KNOWN_REACTIONS.has(sent.emoji)) return null;
  return { emoji: sent.emoji, wallet: words(sent.wallet, 64) };
}

export interface RadioLabel {
  id: string;
  name: string;
  kind: "station" | "track";
  favicon?: string;
  country: string;
  tags: string;
}

export function readRadioLabel(station: unknown): RadioLabel | null {
  const sent = fields(station);
  const name = words(sent.name, 120);
  if (!name) return null;
  const logo = words(sent.favicon, 2048);
  return {
    id: words(sent.id, 120),
    name,
    kind: sent.kind === "track" ? "track" : "station",
    favicon: logo.startsWith("https://") ? logo : undefined,
    country: words(sent.country, 60),
    tags: words(sent.tags, 200),
  };
}

export interface RoomCaption {
  id: string;
  wallet: string;
  name: string;
  text: string;
  final: boolean;
  kind: "speech" | "ai";
}

export function readCaption(payload: unknown): RoomCaption | null {
  const sent = fields(payload);
  const id = words(sent.id, 80);
  const wallet = words(sent.wallet, 64).toLowerCase();
  if (!id || !wallet || typeof sent.text !== "string") return null;
  return {
    id,
    wallet,
    name: words(sent.name, 60),
    text: sent.text.slice(0, 500),
    final: sent.final === true,
    kind: sent.kind === "ai" ? "ai" : "speech",
  };
}

export function readCaptionTranslation(payload: unknown): { id: string; translations: Record<string, string> } | null {
  const sent = fields(payload);
  const id = words(sent.id, 80);
  const translations: Record<string, string> = {};
  for (const [code, line] of Object.entries(fields(sent.translations)).slice(0, 40)) {
    if (typeof line === "string" && line) translations[code] = line.slice(0, 1000);
  }
  return id && Object.keys(translations).length ? { id, translations } : null;
}

/** Someone reading in another language, and the pass they hold for hearing it. */
export function readCaptionReader(entry: unknown): { lang: string; dub: string } | null {
  const sent = fields(entry);
  if (typeof sent.lang !== "string" || !/^[a-z]{2}$/.test(sent.lang)) return null;
  return { lang: sent.lang, dub: words(sent.dub, 2048) };
}

/** 60 seconds of speech as base64 MP3 at 32 kbps, about twice the longest line. */
const MAX_CLIP_CHARS = 320_000;

export function readSpokenLine(payload: unknown): { id: string; lang: string; audio: string } | null {
  const sent = fields(payload);
  const id = words(sent.id, 80);
  const lang = words(sent.lang, 12);
  if (!id || !lang || typeof sent.audio !== "string" || !sent.audio || sent.audio.length > MAX_CLIP_CHARS) return null;
  return { id, lang, audio: sent.audio };
}
