import { useEffect, useRef } from "react";

/**
 * A note that plays one time. `onPlayed` runs once: when it reached the end, or
 * when the person left the chat after starting it. Pausing keeps it.
 */
export function useOneListen(enabled: boolean, onPlayed?: () => void) {
  const begun = useRef(false);
  const told = useRef(false);
  const latest = useRef({ enabled, onPlayed });
  latest.current = { enabled, onPlayed };
  const tell = useRef(() => {
    if (!latest.current.enabled || !begun.current || told.current) return;
    told.current = true;
    latest.current.onPlayed?.();
  }).current;
  useEffect(() => tell, [tell]);
  return useRef({ started: () => { begun.current = true; }, finished: tell }).current;
}
