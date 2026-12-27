/**
 * A gift's line in the sender's own voice (mobile half)
 * =====================================================
 * A gift on a live can be read out to the room. The sender may record the line
 * instead, and the room then hears their clip in place of the phone's voice.
 *
 * The clip is uploaded before the gift is paid, and the gift names it by the
 * storage key the upload answers with. Only a key of that exact shape is ever
 * turned into something to play. Mirrors src/lib/live/tip-voice.ts on web.
 */
import { apiClient } from "./api.client";

/** Longest clip, a little under the server's limit so the last packet fits. */
export const TIP_VOICE_SECONDS = 15;

const CDN_BASE = "https://dehubcdn.ams3.cdn.digitaloceanspaces.com/";
const KEY = /^tip-voice\/[0-9a-f]{24}-\d{13}-[0-9a-f]{16}\.[a-z0-9]{3,4}$/;

/** A clip as the sender holds it before it is sent. */
export interface TipVoiceClip {
  uri: string;
  seconds: number;
  mimeType: string;
}

/** Where a gift's clip plays from, or nothing when the value is not one of our clip keys. */
export function tipVoiceUrl(key: unknown): string | undefined {
  return typeof key === "string" && KEY.test(key) ? `${CDN_BASE}${key}` : undefined;
}

/** The key as a room event may carry it, or nothing. */
export function tipVoiceKey(raw: unknown): string | undefined {
  return typeof raw === "string" && KEY.test(raw) ? raw : undefined;
}

/** Store a recorded clip. Answers with the key the gift is then sent with. */
export async function uploadTipVoice(clip: TipVoiceClip): Promise<string> {
  const form = new FormData();
  form.append("file", {
    uri: clip.uri,
    name: `voice-${Date.now()}.m4a`,
    type: clip.mimeType || "audio/m4a",
  } as any);
  const res: any = await apiClient.post("/live/tip-voice", form, { isAuthRequired: true });
  const key = tipVoiceKey(res?.voice ?? res?.result?.voice);
  if (!key) throw new Error("The recording was not saved");
  return key;
}
