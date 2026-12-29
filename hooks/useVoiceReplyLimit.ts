import { useEffect, useState } from "react";
import { getPostQuota } from "../services/post-quota.service";
import { BASE_DM_VOICE_SECONDS, BASE_VOICE_REPLY_SECONDS, dmVoiceSeconds, voiceReplySeconds } from "../libs/voice-reply-limit";

const FRESH_MS = 5 * 60_000;
let known: { wallet: string; seconds: number; dmSeconds: number; at: number } | null = null;

/** The signed-in account's limits, or null until they arrive or if they cannot be read. */
function useVoiceLimits(active: boolean, wallet: string | null | undefined) {
  const key = wallet?.toLowerCase() ?? "";
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!active || !key) return;
    if (known?.wallet === key && Date.now() - known.at < FRESH_MS) return;
    let cancelled = false;
    void getPostQuota().then((quota) => {
      if (!quota) return;
      known = { wallet: key, seconds: voiceReplySeconds(quota), dmSeconds: dmVoiceSeconds(quota), at: Date.now() };
      if (!cancelled) setVersion((v) => v + 1);
    });
    return () => { cancelled = true; };
  }, [active, key]);

  return key && known?.wallet === key ? known : null;
}

/**
 * The voice reply limit in milliseconds, read once the composer is in use
 * (`active`) rather than with every thread that opens.
 */
export function useVoiceReplyLimit(active: boolean, wallet: string | null | undefined): number {
  return (useVoiceLimits(active, wallet)?.seconds ?? BASE_VOICE_REPLY_SECONDS) * 1000;
}

/** The limit for a voice note in a private message, in milliseconds. */
export function useDmVoiceLimit(active: boolean, wallet: string | null | undefined): number {
  return (useVoiceLimits(active, wallet)?.dmSeconds ?? BASE_DM_VOICE_SECONDS) * 1000;
}
