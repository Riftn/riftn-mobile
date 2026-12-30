import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useWebSocket } from "../context/WebSocketContext";
import { SOURCE_LANGUAGE } from "../libs/stage-caption-channel";
import { FINAL_MS, INTERIM_MS, LIVE_CAPTIONS, LONGEST_DELAY_SEC, readLiveCaption, type LiveCaptionLine } from "../libs/live-captions";
import { useCaptionLanguage, useShowLiveCaptions } from "./useStageCaptions";

/**
 * What is being said on a live, in this person's language. The server hears the
 * live itself; without a language this only asks whether it can.
 */
export function useLiveCaptions(streamId: string | null | undefined, watching: boolean, behind: () => number) {
  const { on, emitAuthed, isCoreConnected, coreConnected, connectionEpoch } = useWebSocket();
  const language = useCaptionLanguage() ?? SOURCE_LANGUAGE;
  const wanted = useShowLiveCaptions();
  const [offered, setOffered] = useState(false);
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
    const stopHearing = show
      ? on(LIVE_CAPTIONS.line, (raw) => {
          const next = readLiveCaption(raw, streamId, language);
          const late = behind();
          if (!next || late > LONGEST_DELAY_SEC) return;
          // Words and picture together, also for someone watching a little behind.
          const timer = setTimeout(() => {
            waiting.delete(timer);
            setLine(next);
            clearTimeout(expiry);
            expiry = setTimeout(() => setLine(null), next.final ? FINAL_MS : INTERIM_MS);
          }, Math.max(0, late) * 1000);
          waiting.add(timer);
        })
      : null;
    emitAuthed(LIVE_CAPTIONS.join, { streamId, ...(show ? { language } : {}) }, (answer?: { ok?: boolean }) => {
      if (!over) setOffered(answer?.ok === true);
    });
    return () => {
      over = true;
      stopHearing?.();
      waiting.forEach(clearTimeout);
      clearTimeout(expiry);
      setLine(null);
      if (show && isCoreConnected()) emitAuthed(LIVE_CAPTIONS.leave, { streamId });
    };
  }, [streamId, watching, show, language, coreConnected, connectionEpoch, on, emitAuthed, isCoreConnected, behind]);

  useEffect(() => { if (!watching) setOffered(false); }, [watching, streamId]);
  return { offered: offered && watching, on: wanted, line: show ? line : null };
}
