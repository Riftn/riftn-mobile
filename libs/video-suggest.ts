import * as VideoThumbnails from "expo-video-thumbnails";
import * as ImageManipulator from "expo-image-manipulator";

/** Where the suggested covers sit: a quarter, half and three quarters into the kept part (seconds). */
export function coverSuggestionTimes(duration: number, trimStart?: number, trimEnd?: number): number[] {
  const start = Math.max(0, trimStart ?? 0);
  const end = Math.min(duration, trimEnd ?? duration);
  const span = Math.max(0, end - start);
  return [0.25, 0.5, 0.75].map((p) => Math.max(0.05, start + span * p));
}

/**
 * Frames for "Suggest title & tags": spread over the whole kept part so the
 * suggestions follow what happens in the video, not one moment. The quarter,
 * half and three-quarter points come first (a helper that only reads three
 * still sees the middle); `order` sorts them back into time order.
 */
export function suggestFrameTimes(duration: number, trimStart?: number, trimEnd?: number): number[] {
  const start = Math.max(0, trimStart ?? 0);
  const end = Math.min(duration, trimEnd ?? duration);
  const span = Math.max(0, end - start);
  return [0.25, 0.5, 0.75, 0.05, 0.15, 0.375, 0.625, 0.9].map((p) => Math.max(0.05, start + span * p));
}

/** A frame at each time (seconds), in order; one that cannot be read is null. */
export async function grabFrames(uri: string, times: number[], durationSec: number, quality = 0.9): Promise<Array<string | null>> {
  const out: Array<string | null> = [];
  for (const at of times) {
    const time = Math.max(0, Math.min(Math.floor(at * 1000), Math.ceil(durationSec * 1000) - 1));
    const shot = await VideoThumbnails.getThumbnailAsync(uri, { time, quality }).catch(() => null);
    out.push(shot?.uri ?? null);
  }
  return out;
}

/** Small JPEG data URLs of a few frames, for a quick look by the suggestion helper. */
export async function frameDataUrls(frameUris: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const uri of frameUris) {
    const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 512 } }], {
      compress: 0.6,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    }).catch(() => null);
    if (small?.base64) out.push(`data:image/jpeg;base64,${small.base64}`);
  }
  return out;
}

/** The draft with these hashtags added at the end, skipping any it already has. */
export function withHashtags(text: string, tags: string[]): string {
  const have = new Set((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.slice(1).toLowerCase()));
  const add = tags.filter((t) => !have.has(t.toLowerCase())).map((t) => `#${t}`);
  if (!add.length) return text;
  const body = text.replace(/\s+$/, "");
  if (!body) return add.join(" ");
  // Keep adding to a hashtag line the draft already ends with.
  const lastLine = body.split("\n").pop() ?? "";
  const sep = /^(\s*#[\p{L}\p{N}_]+)+\s*$/u.test(lastLine) ? " " : "\n\n";
  return `${body}${sep}${add.join(" ")}`;
}

/** True when the draft already has this hashtag. */
export function hasHashtag(text: string, tag: string): boolean {
  return (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).some((h) => h.slice(1).toLowerCase() === tag.toLowerCase());
}

/** The draft with this hashtag taken out, and the empty line it leaves tidied. */
export function withoutHashtag(text: string, tag: string): string {
  const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text
    .replace(new RegExp(`(^|\\s)#${esc}(?![\\p{L}\\p{N}_])[ \\t]?`, "giu"), "$1")
    .replace(/[ \t]+$/gm, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\s+$/, "");
}
