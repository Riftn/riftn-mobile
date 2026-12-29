/**
 * How long a recorded comment or reply may be. It climbs with the badge, from
 * 30 seconds with none to 5 minutes for Megalodon. The API is the authority
 * (`voiceReplySeconds` on the post-quota status) and checks it on upload; an
 * older API sends nothing, which means the short limit every voice note had.
 *
 * Kept in step with web's `lib/voice-reply-limit.ts`.
 */
import type { PostQuotaStatus } from "../services/post-quota.service";

/** A second under the server's 30, so rounding never gets a note refused. */
export const BASE_VOICE_REPLY_SECONDS = 29;

/** A private message takes a minute even from an older API, which sends no number. */
export const BASE_DM_VOICE_SECONDS = 59;

export function dmVoiceSeconds(quota: Pick<PostQuotaStatus, "dmVoiceSeconds"> | null | undefined): number {
  return Math.max(BASE_DM_VOICE_SECONDS, quota?.dmVoiceSeconds ?? 0);
}

export function voiceReplySeconds(quota: Pick<PostQuotaStatus, "voiceReplySeconds"> | null | undefined): number {
  const n = quota?.voiceReplySeconds;
  return typeof n === "number" && n > BASE_VOICE_REPLY_SECONDS ? n : BASE_VOICE_REPLY_SECONDS;
}
