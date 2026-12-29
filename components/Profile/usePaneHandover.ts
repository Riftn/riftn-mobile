import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

/** The two pictures at the top of a profile. */
export type ProfileTopArt = "avatar" | "cover";

/** How long a tap may wait for the new tab's own pictures before it is shown anyway. */
export const PANE_ART_WAIT_MS = 400;

/** A profile header reports its pictures here once they are drawn. Null outside a profile tab. */
export const ProfilePaneArtContext = createContext<((art: ProfileTopArt) => void) | null>(null);

export const useProfilePaneArt = () => useContext(ProfilePaneArtContext);

/**
 * Which profile tab is on screen, apart from which one is selected.
 *
 * Every tab draws its own copy of the profile's top. The first time a tab is
 * opened that copy starts without its photo and cover, so the whole top of the
 * profile went blank on the tap and filled in again. The tab line still moves
 * at once; the tab before it stays on screen until the new copy has both
 * pictures, or the wait is up. A tab that was shown before changes at once.
 */
export function usePaneHandover(address: string | undefined, active: string, panes: readonly string[], enabled = true) {
  const [seen, setSeen] = useState({ address, shown: active });
  const drawn = useRef({ address, keys: new Set([active]), art: new Map<string, Set<ProfileTopArt>>() });
  if (drawn.current.address !== address) drawn.current = { address, keys: new Set([active]), art: new Map() };

  const waiting = enabled
    && seen.address === address
    && seen.shown !== active
    && panes.includes(seen.shown)
    && !drawn.current.keys.has(active);
  const shown = waiting ? seen.shown : active;

  const show = useCallback((key: string) => {
    setSeen((now) => (now.address === address && now.shown === key ? now : { address, shown: key }));
  }, [address]);

  useLayoutEffect(() => {
    if (waiting) return;
    const known = drawn.current;
    known.keys.add(active);
    // A tab dropped from the kept ones draws its top again next time.
    for (const key of known.keys) {
      if (panes.includes(key)) continue;
      known.keys.delete(key);
      known.art.delete(key);
    }
    show(active);
  }, [waiting, active, panes, show]);

  const target = useRef<string | null>(null);
  target.current = waiting ? active : null;
  const frame = useRef(0);
  const settle = useCallback((key: string) => {
    if (target.current !== key || (drawn.current.art.get(key)?.size ?? 0) < 2) return;
    // Loaded is not painted yet: give the pictures two frames.
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => { if (target.current === key) show(key); });
    });
  }, [show]);

  useEffect(() => {
    if (!waiting) return;
    settle(active);
    const late = setTimeout(() => show(active), PANE_ART_WAIT_MS);
    return () => {
      clearTimeout(late);
      cancelAnimationFrame(frame.current);
    };
  }, [waiting, active, settle, show]);

  const onArt = useCallback((key: string, art: ProfileTopArt) => {
    const parts = drawn.current.art.get(key) ?? new Set<ProfileTopArt>();
    parts.add(art);
    drawn.current.art.set(key, parts);
    settle(key);
  }, [settle]);

  return { shown, onArt };
}
