import { startTransition, useCallback, useOptimistic } from "react";

/**
 * A tab bar's lit tab. A tap lights the new tab in the very next frame and
 * lets the page behind it draw in its own time. Without this the bar waits for
 * the whole new page, so on a slower phone a tap looks ignored.
 */
export function useTabPick<T extends string>(value: T, onChange: (id: T) => void): readonly [T, (id: T) => void] {
  const [lit, light] = useOptimistic(value);
  const pick = useCallback((id: T) => {
    startTransition(() => {
      light(id);
      onChange(id);
    });
  }, [light, onChange]);
  return [lit, pick];
}
