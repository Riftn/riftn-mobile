/**
 * Parse [soundtrack:tokenId:title:creator:audioPath?] tag from a post description.
 * Used by feed cards to extract soundtrack info and clean the display text.
 */
export interface ParsedSoundtrack {
  tokenId: string;
  title: string;
  creator: string;
  /** CDN URL to the audio file */
  url: string;
}

import { MEDIA_BASE, ownMediaPath } from "./media-origin";
import { translateCopy as _translateCopy } from "../i18n/copy";


// Supports old format (4 fields) and new format (5 fields with audioPath)
const SOUNDTRACK_RE = /\[soundtrack:(\d+):([^:]*):([^:\]]*):?([^\]]*)\]/;

// Feeds ask for the same sound on every redraw, and taking an address apart is
// slow on a phone: each one is worked out once.
const soundUrls = new Map<string, string | null>();
function soundUrl(path: string): string | null {
  const known = soundUrls.get(path);
  if (known !== undefined) return known;
  let href: string | null = null;
  try {
    const url = new URL(path, MEDIA_BASE);
    if (url.protocol === "https:" || url.protocol === "http:") href = url.href;
  } catch { /* not an address: no sound */ }
  if (soundUrls.size >= 500) soundUrls.clear();
  soundUrls.set(path, href);
  return href;
}

export function parseSoundtrack(description?: string | null): ParsedSoundtrack | null {
  if (!description) return null;
  const match = description.match(SOUNDTRACK_RE);
  if (!match) return null;

  const tokenId = match[1];
  const decodeField = (value: string) => {
    try { return decodeURIComponent(value); } catch { return value; }
  };
  const title = decodeField(match[2]) || _translateCopy("copy.46124e023603", { defaultValue: "Sound" });
  const creator = decodeField(match[3]) || "";
  const audioPath = match[4]?.trim();
  const url = soundUrl(audioPath || `feed-audio/${tokenId}-audio.mp3`);
  if (!url) return null;

  return {
    tokenId,
    title,
    creator,
    url,
  };
}

export function stripSoundtrackTag(description?: string | null): string {
  if (!description) return "";
  // The API cuts a quoted post's description short, often inside the tag's
  // song link, so an unclosed tag at the end goes too.
  return description.replace(/\[soundtrack:[^\]]*(?:\]|$)/, "").trim();
}

/** Closes a song tag the API cut off, so the song can still be read from it. */
export function closeCutSoundtrackTag(description?: string | null): string {
  if (!description) return "";
  return /\[soundtrack:[^\]]*$/.test(description) ? `${description}]` : description;
}

export function buildSoundtrackTag(sound: {
  tokenId: string;
  title: string;
  creator: string;
  url?: string;
}): string {
  const relPath = ownMediaPath(sound.url) ?? sound.url;
  return `[soundtrack:${sound.tokenId}:${encodeURIComponent(sound.title)}:${encodeURIComponent(sound.creator)}${relPath ? `:${relPath.replace(/\]/g, "%5D")}` : ""}]`;
}

/** A post's song as the composer attaches it, for "use this sound". */
export function attachedSoundFrom(song: ParsedSoundtrack): { url: string; title: string; creator: string; tokenId: string; source: "audius" | "commons" | "riftn" } {
  const src = /#.*\bsrc=(audius|commons)\b/.exec(song.url)?.[1] as "audius" | "commons" | undefined;
  return { url: song.url, title: song.title, creator: song.creator, tokenId: src ? "0" : song.tokenId, source: src ?? "riftn" };
}
