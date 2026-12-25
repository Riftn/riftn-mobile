import { useEffect, useState } from "react";
import { getPostQuota } from "../services/post-quota.service";
import { BASE_VOICE_REPLY_SECONDS, voiceReplySeconds } from "../libs/voice-reply-limit";

const FRESH_MS = 5 * 60_000;
let known: { wallet: string; seconds: number; at: number } | null = null;

/**
 * The signed-in account's voice reply limit in milliseconds, read once the
 * composer is in use (`active`) rather than with every thread that opens.
 * Until it arrives, or if it cannot be read, the short limit applies.
 */
export function useVoiceReplyLimit(active: boolean, wallet: string | null | undefined): number {
  const key = wallet?.toLowerCase() ?? "";
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!active || !key) return;
    if (known?.wallet === key && Date.now() - known.at < FRESH_MS) return;
    let cancelled = false;
    void getPostQuota().then((quota) => {
      if (!quota) return;
      known = { wallet: key, seconds: voiceReplySeconds(quota), at: Date.now() };
      if (!cancelled) setVersion((v) => v + 1);
    });
    return () => { cancelled = true; };
  }, [active, key]);

  return (key && known?.wallet === key ? known.seconds : BASE_VOICE_REPLY_SECONDS) * 1000;
}
