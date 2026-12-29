import { useCallback, useEffect, useRef } from "react";
import { Platform } from "react-native";

/**
 * Run something once a sheet has really gone. iPhone refuses to open a sheet
 * while another is still closing: it never shows, and the page stays stuck
 * behind it. Give `onDismiss` to the closing sheet; the timer covers Android,
 * and an iPhone that never reports the end.
 */
export function useAfterSheet(androidDelay = 320) {
  const waiting = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onDismiss = useCallback(() => {
    clearTimeout(timer.current);
    const next = waiting.current;
    waiting.current = null;
    next?.();
  }, []);
  const run = useCallback((next: () => void) => {
    clearTimeout(timer.current);
    waiting.current = next;
    timer.current = setTimeout(onDismiss, Platform.OS === "ios" ? 1000 : androidDelay);
  }, [androidDelay, onDismiss]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { run, onDismiss };
}
