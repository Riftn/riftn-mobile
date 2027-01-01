import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useWebSocket } from "../context/WebSocketContext";
import { getAuthToken } from "../libs/auth.utils";
import { tokenRefreshManager } from "../libs/token-refresh";
import { SOURCE_LANGUAGE } from "../libs/stage-caption-channel";
import { FINAL_MS, INTERIM_MS, LIVE_CAPTIONS, LONGEST_DELAY_SEC, readLiveCaption, readOffer, type LiveCaptionLine, type LiveCaptionsOffer } from "../libs/live-captions";
import { useCaptionLanguage, useShowLiveCaptions } from "./useStageCaptions";

/**
 * What is being said on a live, in this person's language. The server hears the
 * live itself, once this person has paid time left; without a language this
 * only asks whether it can and what it costs.
 */
export function useLiveCaptions(streamId: string | null | undefined, watching: boolean, behind: () => number, viewer: string | null, onOver: () => void) {
  const { on, emitAuthed, isCoreConnected, coreConnected, connectionEpoch } = useWebSocket();
  const language = useCaptionLanguage() ?? SOURCE_LANGUAGE;
  const wanted = useShowLiveCaptions();
  const [offer, setOffer] = useState<LiveCaptionsOffer | null>(null);
  const askRef = useRef<() => void>(() => {});
  /** Ask the server again: after a payment, or to see how much time is left. */
  const ask = useCallback(() => askRef.current(), []);
  const [line, setLine] = useState<LiveCaptionLine | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => sub.remove();
  }, []);
  const show = wanted && foreground;

  useEffect(() => {
    if (!streamId || !watching || !coreConnected) return;
    let over = false;
    const waiting = new Set<ReturnType<typeof setTimeout>>();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    // Catching up to live can make a newer caption due before an older one.
    let received = 0;
    let displayed = 0;
    const stopHearing = show
      ? on(LIVE_CAPTIONS.line, (raw) => {
          const next = readLiveCaption(raw, streamId, language);
          const late = behind();
          if (!next || late > LONGEST_DELAY_SEC) return;
          const order = ++received;
          // Words and picture together, also for someone watching a little behind.
          const timer = setTimeout(() => {
            waiting.delete(timer);
            if (order <= displayed) return;
            displayed = order;
            setLine(next);
            clearTimeout(expiry);
            expiry = setTimeout(() => setLine(null), next.final ? FINAL_MS : INTERIM_MS);
          }, Math.max(0, late) * 1000);
          waiting.add(timer);
        })
      : null;
    const stopOver = show
      ? on(LIVE_CAPTIONS.over, (raw) => {
          if (raw?.streamId !== streamId) return;
          setOffer((now) => (now ? { ...now, leftSec: 0, on: false } : now));
          onOver();
        })
      : null;
    const ask = async () => {
      // The connection may be older than the sign-in, which lasts minutes.
      if (viewer) await tokenRefreshManager.ensureFreshToken().catch(() => undefined);
      const token = viewer ? await getAuthToken().catch(() => null) : null;
      if (over) return;
      emitAuthed(LIVE_CAPTIONS.join, { streamId, pay: true, ...(token ? { token } : {}), ...(show ? { language } : {}) }, (answer?: any) => {
        if (!over) setOffer(readOffer(answer));
      });
    };
    askRef.current = () => { void ask(); };
    void ask();
    return () => {
      over = true;
      askRef.current = () => {};
      stopHearing?.();
      stopOver?.();
      waiting.forEach(clearTimeout);
      clearTimeout(expiry);
      setLine(null);
      if (show && isCoreConnected()) emitAuthed(LIVE_CAPTIONS.leave, { streamId });
    };
  }, [streamId, watching, show, language, coreConnected, connectionEpoch, on, emitAuthed, isCoreConnected, behind, viewer, onOver]);

  useEffect(() => { if (!watching) setOffer(null); }, [watching, streamId]);
  // Switched on once stays on, but only paid time makes words.
  return { offer: watching ? offer : null, wanted, on: wanted && !!offer?.on, line: show ? line : null, ask };
}
