import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

export type AutoSaveStatus = "idle" | "saving" | "saved" | "error";

/** Typing waits this long after the last key before saving. */
export const AUTO_SAVE_TYPING_MS = 5000;

/**
 * Saves a form on its own. Same as web's use-auto-save. `pendingKey` describes
 * what would be saved right now (null when nothing is waiting); whenever it
 * changes a save is queued after `delay` ms, so typing keeps pushing it back
 * and a pick (delay 0) goes at once. The same key is never sent twice in a
 * row, so a value the server keeps as it was cannot loop. Anything still
 * waiting is sent when the screen closes or the app goes to the background.
 */
export function useAutoSave({
  pendingKey,
  delay,
  save,
}: {
  pendingKey: string | null;
  delay: number;
  save: () => Promise<boolean>;
}) {
  const [status, setStatus] = useState<AutoSaveStatus>("idle");
  const mounted = useRef(true);
  const saveRef = useRef(save);
  saveRef.current = save;
  const keyRef = useRef(pendingKey);
  keyRef.current = pendingKey;
  const delayRef = useRef(delay);
  delayRef.current = delay;
  const lastSentRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const againRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };
  const show = (next: AutoSaveStatus) => {
    if (mounted.current) setStatus(next);
  };

  const run = useCallback(async () => {
    clearTimer();
    const key = keyRef.current;
    if (key == null || key === lastSentRef.current) return;
    if (inFlightRef.current) {
      againRef.current = true;
      return;
    }
    inFlightRef.current = true;
    lastSentRef.current = key;
    show("saving");
    let ok = false;
    try {
      ok = await saveRef.current();
    } catch {
      ok = false;
    }
    inFlightRef.current = false;
    if (!ok) {
      // Let the same values go again on the next change or a Retry.
      lastSentRef.current = null;
      show("error");
      return;
    }
    show("saved");
    if (againRef.current && mounted.current) {
      againRef.current = false;
      timerRef.current = setTimeout(() => void run(), AUTO_SAVE_TYPING_MS);
    }
  }, []);

  useEffect(() => {
    if (pendingKey == null || pendingKey === lastSentRef.current) {
      clearTimer();
      return;
    }
    if (inFlightRef.current) {
      againRef.current = true;
      return;
    }
    clearTimer();
    timerRef.current = setTimeout(() => void run(), delayRef.current);
  }, [pendingKey, run]);

  const flush = useCallback(() => {
    if (keyRef.current != null && keyRef.current !== lastSentRef.current) void run();
  }, [run]);

  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") flush();
    });
    return () => {
      sub.remove();
      mounted.current = false;
      flush();
      clearTimer();
    };
  }, [flush]);

  return { status, flush, retry: flush };
}
