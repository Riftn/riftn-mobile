import { useCallback, useEffect, useRef, useState } from 'react';

/** Rows this long without a change count as standing still. */
const QUIET_MS = 120;
const LONGEST_MS = 1500;

/**
 * A chat that opens on its newest line draws its oldest rows first, goes blank
 * while it travels, and then draws the end. Keep the list hidden until it has
 * stopped moving, so the first thing seen is where it lands.
 *
 * Call `moved` whenever the list scrolls or changes size. `arrived` can say
 * "not there yet" and give it another push.
 */
export function useListLanding(ready: boolean, arrived?: () => boolean) {
  const [landed, setLanded] = useState(false);
  const done = useRef(false);
  const waiting = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const check = useRef(arrived);
  check.current = arrived;

  const land = useCallback(() => {
    clearTimeout(timer.current);
    done.current = true;
    setLanded(true);
  }, []);
  const moved = useCallback(() => {
    if (done.current || !waiting.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (check.current && !check.current()) moved();
      else land();
    }, QUIET_MS);
  }, [land]);

  useEffect(() => {
    if (!ready || done.current) return;
    waiting.current = true;
    const longest = setTimeout(land, LONGEST_MS);
    moved();
    return () => {
      waiting.current = false;
      clearTimeout(longest);
      clearTimeout(timer.current);
    };
  }, [ready, land, moved]);

  return { landed, moved, land };
}
