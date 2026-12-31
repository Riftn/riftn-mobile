import { createContext, useContext, useEffect } from 'react';

/**
 * Lets a page tell its route that it is still showing its own first loading
 * state. The route keeps its loading shell over the page until then (for a
 * short, capped time), so the shell is followed by the page itself and not by
 * a second placeholder.
 *
 * Only a page's main placeholder holds the route (a page loader, a list or
 * profile skeleton). Small ones inside a ready page (comments, link cards, a
 * shelf further down) never do: the page shows as soon as it has its content.
 */
export interface RouteBusy {
  /** Call while a page-sized loader is mounted; returns the release. */
  hold(): () => void;
  /** The route's shell is over the page right now. */
  covers(): boolean;
}

export const RouteBusyContext = createContext<RouteBusy | null>(null);

/**
 * How long a row that arrives after the page (pinned community, badges) may
 * keep the shell up. It pushes what is under it down, so it is worth a moment,
 * but not a wait for the whole page.
 */
export const LATE_ROW_HOLD_MS = 700;

/** Mark the surrounding route busy while the caller is mounted, at most `maxMs`. */
export function useRouteBusy(active = true, maxMs?: number): void {
  const busy = useContext(RouteBusyContext);
  useEffect(() => {
    if (!active || !busy) return;
    const release = busy.hold();
    if (maxMs == null) return release;
    const timer = setTimeout(release, maxMs);
    return () => { clearTimeout(timer); release(); };
  }, [active, busy, maxMs]);
}

/** Drop inside a page's own main placeholder: holds the route while it is mounted. */
export function RouteBusyMark(): null {
  useRouteBusy();
  return null;
}
