import { useState } from "react";

/**
 * Runs `reset` while drawing, the moment a drawer is asked to open. From an
 * effect it comes one drawing too late: the drawer first showed "nothing here"
 * or the last visit's list, and only then the rows on their way.
 *
 * `reset` may only set state of the component that calls this.
 */
export function useOnOpen(visible: boolean, reset: () => void): void {
  const [was, setWas] = useState(false);
  if (was === visible) return;
  setWas(visible);
  if (visible) reset();
}
