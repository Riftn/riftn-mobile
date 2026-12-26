import { useCallback, useState } from "react";
import { LATE_ROW_HOLD_MS, useRouteBusy } from "../../context/RouteBusyContext";

/**
 * The opening placeholder already shows the person's photo. It stays over the
 * finished header until the header has drawn its own copy: swapped at once, the
 * photo went blank for a moment on the way. Give the result to the photo's `onLoad`.
 */
export function useFaceHold(hasFace: boolean): () => void {
  const [drawn, setDrawn] = useState(false);
  useRouteBusy(hasFace && !drawn, LATE_ROW_HOLD_MS);
  return useCallback(() => setDrawn(true), []);
}
