import { useCallback, useState } from "react";

/**
 * A long scrolling row that holds what somebody can reach, not all there is.
 * The feed settings built 900 topic pills to show six, and the phone stood
 * still while they were made.
 *
 * Call `onNearEnd` when the scroll comes near the end. `atLeast` keeps rows
 * that have to be there whatever the scroll, such as the picked one.
 */
export function useReachedRows<T>(rows: T[], { first = 24, step = 60, atLeast = 0 } = {}) {
  const [count, setCount] = useState(first);
  const reach = Math.max(count, atLeast);
  const more = reach < rows.length;
  // Several scroll events can land before the next drawing: they all ask for the same ones.
  const onNearEnd = useCallback(() => setCount(reach + step), [reach, step]);
  return { shown: more ? rows.slice(0, reach) : rows, onNearEnd: more ? onNearEnd : undefined };
}
